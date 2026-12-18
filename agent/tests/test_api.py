import asyncio
import json
import time

import jwt
import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from conftest import DUMMY_ENV, stored_deal
from livekit import api as lk

from lumpi import api
from lumpi.deals import from_metadata, parse_deals


class FakeLiveKit:
    """The one LiveKit server call the api makes, over real HTTP on localhost."""

    def __init__(self):
        self.rooms = []
        self.status = 200
        self.calls = 0

    async def list_rooms(self, request):
        self.calls += 1
        token = request.headers["Authorization"].removeprefix("Bearer ")
        claims = jwt.decode(token, DUMMY_ENV["LIVEKIT_API_SECRET"], algorithms=["HS256"])
        assert claims["video"]["roomList"] is True
        if self.status != 200:
            return web.json_response(
                {"code": "unauthenticated", "msg": "secret detail"}, status=self.status
            )
        rooms = lk.ListRoomsResponse(rooms=[lk.Room(name=name) for name in self.rooms])
        return web.Response(body=rooms.SerializeToString(), content_type="application/protobuf")


@pytest.fixture
async def livekit(keys, monkeypatch):
    fake = FakeLiveKit()
    app = web.Application()
    app.router.add_post("/twirp/livekit.RoomService/ListRooms", fake.list_rooms)
    async with TestServer(app) as server:
        monkeypatch.setenv("LIVEKIT_URL", f"ws://127.0.0.1:{server.port}")
        yield fake


@pytest.fixture
async def client():
    async with TestClient(TestServer(api.create_app())) as client:
        yield client


async def start(client, body=None, ip="198.51.100.7"):
    data = body if body is None or isinstance(body, bytes) else json.dumps(body)
    return await client.post("/api/talk/session", data=data, headers={"X-Real-IP": ip})


async def assert_error(response, status, code):
    assert response.status == status
    body = await response.json()
    assert body["error"] == code
    assert body["message"]
    assert "Access-Control-Allow-Origin" not in response.headers
    return body


async def test_token_grants_dispatch_and_lifetime(client, livekit):
    response = await start(client, {"deals": [stored_deal()]})
    assert response.status == 201
    assert response.headers["Cache-Control"] == "no-store"
    body = await response.json()
    assert set(body) == {"server_url", "participant_token", "room_name", "max_minutes"}
    assert body["max_minutes"] == 10
    assert body["room_name"].startswith("lumpi-")

    claims = jwt.decode(
        body["participant_token"], DUMMY_ENV["LIVEKIT_API_SECRET"], algorithms=["HS256"]
    )
    assert claims["exp"] - claims["nbf"] == 120
    assert claims["sub"].startswith("caller-")
    assert claims["video"] == {
        "roomJoin": True,
        "room": body["room_name"],
        "canPublish": True,
        "canPublishSources": ["microphone", "camera"],
        "canPublishData": False,
        "canSubscribe": True,
    }
    [dispatch] = claims["roomConfig"]["agents"]
    assert dispatch["agentName"] == "lumpi"
    assert from_metadata(dispatch["metadata"]) == parse_deals([stored_deal()])
    assert 120 <= json.loads(dispatch["metadata"])["expires_at"] - time.time() <= 151

    again = await (await start(client)).json()
    assert again["room_name"] != body["room_name"]


@pytest.mark.parametrize("missing", DUMMY_ENV)
async def test_not_configured(client, keys, monkeypatch, missing):
    available = await (await client.get("/api/talk/status")).json()
    assert available == {"available": True, "max_minutes": 10}
    monkeypatch.setenv(missing, "")
    available = await (await client.get("/api/talk/status")).json()
    assert available["available"] is False
    await assert_error(await start(client), 503, "not_configured")
    assert (await client.get("/healthz")).status == 200


@pytest.mark.parametrize(
    "body",
    [
        b"{",
        b"\xff\xfe",
        b"null",
        b"[]",
        b"[" * 20_000,
        {"deals": None},
        {"deals": [stored_deal()] * 11},
        {"deals": [stored_deal(reward="a\nb")]},
        {"deals": [stored_deal(target=float("nan"))]},
    ],
    ids=lambda b: repr(b)[:30],
)
async def test_invalid_bodies(client, livekit, body):
    await assert_error(await start(client, body), 400, "invalid_request")
    assert livekit.calls == 0


async def test_body_size_cap(client, livekit):
    await assert_error(await start(client, b" " * (api.MAX_BODY + 1)), 413, "too_large")


async def test_busy_counts_only_our_rooms(client, livekit, monkeypatch):
    monkeypatch.setenv("MAX_ACTIVE_CALLS", "2")
    livekit.rooms = ["lumpi-a", "other", "another"]
    assert (await start(client)).status == 201
    livekit.rooms.append("lumpi-b")
    await assert_error(await start(client), 429, "busy")


async def test_unused_tokens_count_as_calls(client, livekit, monkeypatch):
    responses = await asyncio.gather(*(start(client) for _ in range(9)))
    assert sorted(r.status for r in responses) == [201] * 5 + [429] * 4
    # Joining turns a token into a room, not into a second call. Hanging up frees the place.
    joined = [(await r.json())["room_name"] for r in responses if r.status == 201]
    livekit.rooms = joined
    await assert_error(await start(client), 429, "busy")
    livekit.rooms = joined[1:]
    assert (await start(client)).status == 201


@pytest.mark.parametrize("status", [401, 500])
async def test_livekit_errors_stay_private(client, livekit, status):
    livekit.status = status
    body = await assert_error(await start(client), 502, "livekit_unavailable")
    assert "secret detail" not in json.dumps(body)


async def test_livekit_unreachable(client, keys, monkeypatch, unused_tcp_port):
    monkeypatch.setenv("LIVEKIT_URL", f"ws://127.0.0.1:{unused_tcp_port}")
    await assert_error(await start(client), 502, "livekit_unavailable")


async def test_rate_limit_per_ip(client, livekit, monkeypatch):
    monkeypatch.setenv("MAX_ACTIVE_CALLS", "1000")
    limit = int(api.CALLS_PER_IP)
    for _ in range(limit):
        assert (await start(client)).status == 201
    await assert_error(await start(client), 429, "rate_limited")
    assert (await start(client, ip="198.51.100.8")).status == 201
    # A whole IPv6 /64 is one visitor.
    for i in range(limit):
        assert (await start(client, ip=f"2001:db8::{i + 1:x}")).status == 201
    assert (await start(client, ip="2001:db8::ffff")).status == 429


async def test_rate_limit_for_everyone_together(client, livekit, monkeypatch):
    monkeypatch.setenv("MAX_ACTIVE_CALLS", "1000")
    for i in range(api.CALLS_TOTAL):
        assert (await start(client, ip=f"203.0.113.{i}")).status == 201
    await assert_error(await start(client, ip="192.0.2.1"), 429, "rate_limited")


@pytest.mark.parametrize(
    ("peer", "header", "key"),
    [
        ("172.18.0.3", "198.51.100.7", "198.51.100.7"),
        ("127.0.0.1", None, "127.0.0.1"),
        ("172.18.0.3", "nonsense", "172.18.0.3"),
        ("8.8.8.8", "198.51.100.7", "8.8.8.8"),  # not our proxy: the header is a lie
        ("::ffff:172.18.0.3", "198.51.100.7", "198.51.100.7"),
        (None, None, "unknown"),
    ],
)
def test_client_key(peer, header, key):
    class Request:
        remote = peer
        headers = {"X-Real-IP": header} if header else {}

    assert api.client_key(Request) == key


def test_rate_limiter_window_and_memory(monkeypatch):
    now = 0.0
    monkeypatch.setattr(api.time, "monotonic", lambda: now)
    limiter = api.RateLimiter(2, 60, max_keys=3)
    assert [limiter.allow("a") for _ in range(3)] == [True, True, False]
    now = 60.0
    assert limiter.allow("a")
    for key in "bcdefg":
        limiter.allow(key)
    assert len(limiter._hits) == 3
