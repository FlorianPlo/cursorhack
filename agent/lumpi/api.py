"""Hands out room tokens for calls (SPECS §10.4).

python -m lumpi.api
"""

import asyncio
import datetime
import ipaddress
import json
import logging
import secrets
import time
from collections import OrderedDict, deque

import aiohttp
from aiohttp import web
from livekit import api as lk

from .config import (
    AGENT_NAME,
    ROOM_PREFIX,
    env,
    load_env,
    max_call_minutes,
    positive,
    voice_configured,
)
from .deals import Deal, DealError, parse_deals, to_metadata

logger = logging.getLogger("lumpi.api")

MAX_BODY = 32 * 1024
TOKEN_TTL = datetime.timedelta(minutes=2)  # long enough to answer the microphone prompt
LIVEKIT_TIMEOUT = 5.0
JOIN_GRACE = 30.0  # for the agent to be dispatched after a caller joined at the last second
HOUR = 60 * 60.0
CALLS_PER_IP = "12"  # per hour; everyone on one wifi shares an address
CALLS_TOTAL = 60  # per hour

ERRORS = {
    "invalid_request": (400, "That request didn't make sense. Reload the page and try again."),
    "too_large": (413, "That request is too large."),
    "rate_limited": (429, "That's a lot of calls. Give Lumpi a few minutes to rest."),
    "busy": (429, "Lumpi is talking to other people right now. Try again in a few minutes."),
    "livekit_unavailable": (502, "The voice service isn't reachable right now. Try again soon."),
    "not_configured": (503, "Voice isn't set up on this server."),
}


class RateLimiter:
    """Sliding window per key. Forgets the least recently seen keys to bound its memory."""

    def __init__(self, limit: int, window: float, max_keys: int = 10_000) -> None:
        self._limit, self._window, self._max_keys = limit, window, max_keys
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        hits = self._hits.setdefault(key, deque(maxlen=self._limit))
        self._hits.move_to_end(key)
        if len(self._hits) > self._max_keys:
            self._hits.popitem(last=False)
        if len(hits) == self._limit and now - hits[0] < self._window:
            return False
        hits.append(now)
        return True


PER_IP = web.AppKey("per_ip", RateLimiter)
TOTAL = web.AppKey("total", RateLimiter)
# Rooms with a token but nobody in them yet, and when that token expires.
PENDING = web.AppKey("pending", dict[str, float])


def error(code: str) -> web.Response:
    status, message = ERRORS[code]
    return web.json_response({"error": code, "message": message}, status=status)


async def healthz(_: web.Request) -> web.Response:
    return web.json_response({"ok": True})


async def talk_status(_: web.Request) -> web.Response:
    return web.json_response(
        {"available": voice_configured(), "max_minutes": max_call_minutes()},
        headers={"Cache-Control": "no-store"},
    )


async def talk_session(request: web.Request) -> web.Response:
    if not voice_configured():
        return error("not_configured")
    if not request.app[PER_IP].allow(client_key(request)):
        return error("rate_limited")
    try:
        deals = read_deals(await request.read())
    except web.HTTPRequestEntityTooLarge:
        return error("too_large")
    except (ValueError, RecursionError):  # also bad JSON, bad UTF-8 and DealError
        return error("invalid_request")

    try:
        rooms = await call_rooms()
    except (aiohttp.ClientError, TimeoutError, lk.ServerError, ValueError) as e:
        logger.warning("could not list the rooms: %s", type(e).__name__)
        return error("livekit_unavailable")
    pending = request.app[PENDING]
    for name in [n for n, expires in pending.items() if n in rooms or expires < time.monotonic()]:
        del pending[name]
    if len(rooms) + len(pending) >= positive("MAX_ACTIVE_CALLS", "5"):
        return error("busy")
    if not request.app[TOTAL].allow("all"):
        return error("rate_limited")

    room = ROOM_PREFIX + secrets.token_urlsafe(12)
    pending[room] = time.monotonic() + TOKEN_TTL.total_seconds()
    return web.json_response(
        {
            "server_url": env("LIVEKIT_URL", ""),
            "participant_token": mint_token(room, deals),
            "room_name": room,
            "max_minutes": max_call_minutes(),
        },
        status=201,
        headers={"Cache-Control": "no-store"},
    )


def read_deals(body: bytes) -> list[Deal]:
    if not body.strip():
        return []
    data = json.loads(body)
    if not isinstance(data, dict):
        raise DealError("the body must be an object")
    return parse_deals(data.get("deals", []))


def client_key(request: web.Request) -> str:
    """The address a limit applies to. X-Real-IP counts only when our own proxy sent it."""
    peer = parse_ip(request.remote)
    address = peer
    if peer and (peer.is_private or peer.is_loopback):
        address = parse_ip(request.headers.get("X-Real-IP")) or peer
    if address is None:
        return "unknown"
    if address.version == 6:  # one household has a whole /64
        return str(ipaddress.ip_network((address, 64), strict=False))
    return str(address)


def parse_ip(value: str | None) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        address = ipaddress.ip_address((value or "").strip())
    except ValueError:
        return None
    return getattr(address, "ipv4_mapped", None) or address


async def call_rooms() -> set[str]:
    async with asyncio.timeout(LIVEKIT_TIMEOUT), livekit_api() as livekit:
        rooms = await livekit.room.list_rooms(lk.ListRoomsRequest())
    return {room.name for room in rooms.rooms if room.name.startswith(ROOM_PREFIX)}


def livekit_api() -> lk.LiveKitAPI:
    return lk.LiveKitAPI(
        env("LIVEKIT_URL", ""), env("LIVEKIT_API_KEY", ""), env("LIVEKIT_API_SECRET", "")
    )


def mint_token(room: str, deals: list[Deal]) -> str:
    expires_at = time.time() + TOKEN_TTL.total_seconds() + JOIN_GRACE
    dispatch = lk.RoomAgentDispatch(agent_name=AGENT_NAME, metadata=to_metadata(deals, expires_at))
    return (
        lk.AccessToken(env("LIVEKIT_API_KEY", ""), env("LIVEKIT_API_SECRET", ""))
        .with_identity("caller-" + secrets.token_urlsafe(8))
        .with_ttl(TOKEN_TTL)
        .with_grants(
            lk.VideoGrants(
                room_join=True,
                room=room,
                can_publish=True,
                can_publish_sources=["microphone", "camera"],
                can_publish_data=False,
                can_subscribe=True,
            )
        )
        .with_room_config(lk.RoomConfiguration(agents=[dispatch]))
        .to_jwt()
    )


def create_app() -> web.Application:
    app = web.Application(client_max_size=MAX_BODY)
    app[PER_IP] = RateLimiter(int(positive("MAX_CALLS_PER_IP", CALLS_PER_IP)), HOUR)
    app[TOTAL] = RateLimiter(CALLS_TOTAL, HOUR)
    app[PENDING] = {}
    app.router.add_get("/healthz", healthz)
    app.router.add_get("/api/talk/status", talk_status)
    app.router.add_post("/api/talk/session", talk_session)
    return app


def main() -> None:
    load_env()
    logging.basicConfig(level=logging.INFO)
    max_call_minutes(), positive("MAX_ACTIVE_CALLS", "5")  # fail now rather than per request
    # No access log: it would store visitors' addresses.
    web.run_app(create_app(), port=int(env("PORT", "8080")), access_log=None)


if __name__ == "__main__":
    main()
