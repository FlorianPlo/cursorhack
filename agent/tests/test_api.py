import asyncio
import json
import time
from datetime import UTC, datetime

import jwt
import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from conftest import DUMMY_ENV, OWNER, stored_deal
from livekit import api as lk

from lumpi import api, caller, store
from lumpi.deals import from_metadata, parse_deals


class FakeLiveKit:
    """The LiveKit server calls the api makes, over real HTTP on localhost."""

    def __init__(self):
        self.rooms = []
        self.status = 200
        self.calls = 0
        self.dispatches = []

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

    async def create_dispatch(self, request):
        if self.status != 200:
            return web.json_response({"code": "internal", "msg": "x"}, status=self.status)
        self.dispatches.append(lk.CreateAgentDispatchRequest.FromString(await request.read()))
        return web.Response(
            body=lk.AgentDispatch(id="d1").SerializeToString(), content_type="application/protobuf"
        )


@pytest.fixture
async def livekit(keys, monkeypatch):
    fake = FakeLiveKit()
    app = web.Application()
    app.router.add_post("/twirp/livekit.RoomService/ListRooms", fake.list_rooms)
    app.router.add_post("/twirp/livekit.AgentDispatchService/CreateDispatch", fake.create_dispatch)
    async with TestServer(app) as server:
        monkeypatch.setenv("LIVEKIT_URL", f"ws://127.0.0.1:{server.port}")
        yield fake


@pytest.fixture
async def client(monkeypatch):
    async def idle():
        pass

    monkeypatch.setattr(caller, "run", idle)  # test_caller covers the rounds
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
    assert body["max_minutes"] == 5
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
    assert available == {"available": True, "max_minutes": 5}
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
        {"person": "too-short"},
        {"person": "x" * 65},
        {"person": "spaces are not allowed"},
        {"person": 1234567890123456},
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


# --- memory and phone (SPECS §12.3) ----------------------------------------------

ALICE = "alice-0123456789abcdef"


def as_person(person):
    return {"headers": {"X-Lumpi-Person": person}}


async def test_session_with_a_person_hands_the_worker_a_call_id(client, livekit):
    ids = set()
    for _ in range(2):
        body = await (await start(client, {"deals": [stored_deal()], "person": ALICE})).json()
        claims = jwt.decode(body["participant_token"], options={"verify_signature": False})
        metadata = json.loads(claims["roomConfig"]["agents"][0]["metadata"])
        assert set(metadata) == {"deals", "expires_at", "person", "call_id", "channel", "reason"}
        assert (metadata["person"], metadata["channel"], metadata["reason"]) == (
            ALICE,
            "web",
            "user",
        )
        ids.add(metadata["call_id"])
    assert len(ids) == 2
    assert store.recent_calls(ALICE) == []  # nobody has joined yet


async def test_memory_belongs_to_one_person(client):
    call_id = store.start_call(ALICE, "web", "user")
    store.finish_call(call_id, "done", "We nap at two.", [{"role": "user", "text": "secret"}])
    plan = store.add_plan(ALICE, call_id, "Nap", datetime.now(UTC))
    [deal] = parse_deals([stored_deal()])
    store.save_deal(ALICE, deal)

    response = await client.get("/api/talk/memory", **as_person(ALICE))
    assert response.headers["Cache-Control"] == "no-store"
    text = await response.text()
    assert ALICE not in text and "secret" not in text
    body = json.loads(text)
    assert set(body["calls"][0]) == {
        "id", "channel", "reason", "started_at", "ended_at", "outcome", "summary",
    }  # fmt: skip
    assert body["plans"] == [plan.to_dict()]
    assert set(body["plans"][0]) == {"id", "what", "check_at", "status", "created_at"}
    assert body["deals"] == [stored_deal()]
    assert body["can_phone"] is False

    other = as_person("mallory-0123456789abc")
    empty = await (await client.get("/api/talk/memory", **other)).json()
    assert empty == {"calls": [], "plans": [], "deals": [], "can_phone": False}
    url = f"/api/talk/plans/{plan.id}"
    await assert_error(await client.post(url, json={"status": "done"}, **other), 404, "not_found")
    assert (await client.delete("/api/talk/memory", **other)).status == 204
    assert store.open_plans(ALICE) == [plan]

    settled = await client.post(url, json={"status": "done"}, **as_person(ALICE))
    assert settled.status == 200
    assert await settled.json() == plan.to_dict() | {"status": "done"}
    assert (await client.delete("/api/talk/memory", **as_person(ALICE))).status == 204
    assert (await (await client.get("/api/talk/memory", **as_person(ALICE))).json()) == empty


@pytest.mark.parametrize("body", [b"", b"[]", b'{"status": "open"}', b'{"status": []}'])
async def test_settling_needs_a_valid_status(client, body):
    response = await client.post("/api/talk/plans/x", data=body, **as_person(ALICE))
    await assert_error(response, 400, "invalid_request")


@pytest.mark.parametrize("headers", [{}, {"X-Lumpi-Person": "short"}])
async def test_memory_needs_a_person(client, headers):
    for method, path in [
        ("GET", "memory"), ("DELETE", "memory"), ("POST", "plans/x"), ("POST", "phone"),
    ]:  # fmt: skip
        response = await client.request(method, f"/api/talk/{path}", headers=headers)
        await assert_error(response, 400, "invalid_request")


async def test_memory_is_rate_limited(client, monkeypatch):
    client.app[api.MEMORY]._limit = 1
    assert (await client.get("/api/talk/memory", **as_person(ALICE))).status == 200
    response = await client.get("/api/talk/memory", **as_person(ALICE))
    await assert_error(response, 429, "rate_limited")


async def test_calls_work_without_a_database(client, livekit, monkeypatch, tmp_path):
    monkeypatch.setenv("LUMPI_DB", str(tmp_path / "missing" / "lumpi.db"))
    assert (await client.get("/api/talk/status")).status == 200
    assert (await start(client, {"person": ALICE})).status == 201
    response = await client.get("/api/talk/memory", **as_person(ALICE))
    await assert_error(response, 503, "memory_unavailable")


async def test_owner_is_phoned_once_at_a_time(client, livekit, phone_keys):
    memory = await (await client.get("/api/talk/memory", **as_person(OWNER))).json()
    assert memory["can_phone"] is True
    response = await client.post("/api/talk/phone", **as_person(OWNER))
    assert response.status == 202
    call_id = (await response.json())["call_id"]
    [dispatch] = livekit.dispatches
    assert phone_keys["LUMPI_PHONE_NUMBER"] not in dispatch.metadata
    assert json.loads(dispatch.metadata)["call_id"] == call_id

    response = await client.post("/api/talk/phone", **as_person(OWNER))
    await assert_error(response, 429, "busy")
    store.finish_call(call_id, "done")
    assert (await client.post("/api/talk/phone", **as_person(OWNER))).status == 202


async def test_visitors_cannot_ring_a_phone(client, livekit, phone_keys):
    response = await client.post(
        "/api/talk/phone", json={"phone": "+43999999999", "person": OWNER}, **as_person(ALICE)
    )
    await assert_error(response, 403, "not_owner")
    assert livekit.dispatches == []


@pytest.mark.parametrize(
    ("name", "value"),
    [("SIP_PASSWORD", ""), ("LUMPI_PHONE_NUMBER", "0664 123"), ("MAZED_API_KEY", "")],
)
async def test_phone_not_configured(client, livekit, phone_keys, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    response = await client.post("/api/talk/phone", **as_person(OWNER))
    await assert_error(response, 503, "phone_not_configured")


async def test_a_guessable_owner_id_counts_as_none(client, livekit, phone_keys, monkeypatch):
    monkeypatch.setenv("LUMPI_OWNER_ID", "me")
    response = await client.post("/api/talk/phone", **as_person(OWNER))
    await assert_error(response, 403, "not_owner")


async def test_failed_ring_frees_the_line(client, livekit, phone_keys):
    livekit.status = 500
    response = await client.post("/api/talk/phone", **as_person(OWNER))
    await assert_error(response, 502, "livekit_unavailable")
    assert [c.outcome for c in store.recent_calls(OWNER)] == ["failed"]
