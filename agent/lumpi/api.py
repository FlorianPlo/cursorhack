"""Hands out room tokens, shows what Lumpi remembers, and runs the caller (SPECS §10.4, §12.3).

python -m lumpi.api
"""

import asyncio
import contextlib
import datetime
import ipaddress
import json
import logging
import secrets
import sqlite3
import time
import uuid
from collections import OrderedDict, deque
from collections.abc import AsyncIterator, Awaitable, Callable

import aiohttp
from aiohttp import web
from livekit import api as lk

from . import caller, store
from .caller import LIVEKIT_TIMEOUT, call_metadata, livekit_api
from .config import (
    AGENT_NAME,
    PERSON_PATTERN,
    ROOM_PREFIX,
    env,
    is_owner,
    load_env,
    max_call_minutes,
    owner_id,
    phone_configured,
    positive,
    timezone,
    voice_configured,
)
from .deals import Deal, parse_deals, to_metadata

logger = logging.getLogger("lumpi.api")

MAX_BODY = 32 * 1024
TOKEN_TTL = datetime.timedelta(minutes=2)  # long enough to answer the microphone prompt
JOIN_GRACE = 30.0  # for the agent to be dispatched after a caller joined at the last second
MINUTE = 60.0
HOUR = 60 * MINUTE
CALLS_PER_IP = "12"  # per hour; everyone on one wifi shares an address
CALLS_TOTAL = 60  # per hour
MEMORY_PER_IP = 120  # per minute
RINGS = 10  # per hour, in case the owner id leaks

Handler = Callable[[web.Request, str], Awaitable[web.StreamResponse]]

ERRORS = {
    "invalid_request": (400, "That request didn't make sense. Reload the page and try again."),
    "too_large": (413, "That request is too large."),
    "rate_limited": (429, "That's a lot of calls. Give Lumpi a few minutes to rest."),
    "busy": (429, "Lumpi is talking to other people right now. Try again in a few minutes."),
    "livekit_unavailable": (502, "The voice service isn't reachable right now. Try again soon."),
    "not_configured": (503, "Voice isn't set up on this server."),
    "not_found": (404, "Lumpi doesn't remember that plan."),
    "not_owner": (403, "Lumpi can only phone its owner."),
    "phone_not_configured": (503, "Phone calls aren't set up on this server."),
    "memory_unavailable": (503, "Lumpi can't reach its memory right now. Try again soon."),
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
MEMORY = web.AppKey("memory", RateLimiter)
PHONE = web.AppKey("phone", RateLimiter)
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
        deals, person = read_session(await request.read())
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
            "participant_token": mint_token(room, deals, person),
            "room_name": room,
            "max_minutes": max_call_minutes(),
        },
        status=201,
        headers={"Cache-Control": "no-store"},
    )


def read_session(body: bytes) -> tuple[list[Deal], str | None]:
    data = read_object(body) if body.strip() else {}
    person = data.get("person")
    if person is not None and not is_person(person):
        raise ValueError("invalid person")
    return parse_deals(data.get("deals", [])), person


def read_object(body: bytes) -> dict:
    data = json.loads(body)
    if not isinstance(data, dict):
        raise ValueError("the body must be an object")
    return data


def is_person(value: object) -> bool:
    return isinstance(value, str) and PERSON_PATTERN.fullmatch(value) is not None


def remembers(handler: Handler) -> Callable[[web.Request], Awaitable[web.StreamResponse]]:
    """Wraps an endpoint about one person: checks who, limits how often, survives a broken db."""

    async def handle(request: web.Request) -> web.StreamResponse:
        if not request.app[MEMORY].allow(client_key(request)):
            return error("rate_limited")
        person = request.headers.get("X-Lumpi-Person")
        if not is_person(person):
            return error("invalid_request")
        try:
            return await handler(request, person)
        except sqlite3.Error as e:
            logger.error("the memory is unavailable: %s", e)
            return error("memory_unavailable")

    return handle


@remembers
async def get_memory(_: web.Request, person: str) -> web.Response:
    plans = store.open_plans(person) + store.settled_plans(person)
    return web.json_response(
        {
            "calls": [c.to_dict() for c in store.recent_calls(person)],
            "plans": [p.to_dict() for p in plans],
            "deals": [d.to_dict() for d in store.deals(person)],
            "can_phone": is_owner(person) and caller.can_ring(),
        },
        headers={"Cache-Control": "no-store"},
    )


@remembers
async def delete_memory(_: web.Request, person: str) -> web.Response:
    store.forget(person)
    return web.Response(status=204)


@remembers
async def settle_plan(request: web.Request, person: str) -> web.Response:
    try:
        status = read_object(await request.read()).get("status")
    except web.HTTPRequestEntityTooLarge:
        return error("too_large")
    except (ValueError, RecursionError):
        return error("invalid_request")
    if status not in ("done", "missed"):
        return error("invalid_request")
    plan = store.settle_plan(person, request.match_info["id"], status == "done")
    return web.json_response(plan.to_dict()) if plan else error("not_found")


@remembers
async def phone(request: web.Request, person: str) -> web.Response:
    if not is_owner(person):
        return error("not_owner")
    if not caller.can_ring():
        return error("phone_not_configured")
    now = datetime.datetime.now(datetime.UTC)
    if any(
        c.channel == "phone" and c.outcome_at(now) == "running" for c in store.recent_calls(person)
    ):
        return error("busy")
    if not request.app[PHONE].allow("all"):
        return error("rate_limited")
    try:
        call_id = await caller.ring("user", None)
    except (aiohttp.ClientError, TimeoutError, lk.ServerError, ValueError) as e:
        logger.warning("could not start the phone call: %s", type(e).__name__)
        return error("livekit_unavailable")
    return web.json_response({"call_id": call_id}, status=202)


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


def mint_token(room: str, deals: list[Deal], person: str | None) -> str:
    expires_at = time.time() + TOKEN_TTL.total_seconds() + JOIN_GRACE
    if person:
        # Only an id: the worker records the call once it really runs.
        call_id = uuid.uuid4().hex
        metadata = call_metadata(deals, expires_at, person, call_id, "web", "user")
    else:
        metadata = to_metadata(deals, expires_at)
    dispatch = lk.RoomAgentDispatch(agent_name=AGENT_NAME, metadata=metadata)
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


async def background_calls(_: web.Application) -> AsyncIterator[None]:
    if env("LUMPI_OWNER_ID", "") and owner_id() is None:
        logger.warning("ignoring LUMPI_OWNER_ID: it must be 16 to 64 of A-Z a-z 0-9 _ -")
    elif owner_id() and not phone_configured():
        logger.warning("Lumpi can't phone its owner: the SIP settings are incomplete")
    task = asyncio.create_task(caller.run())
    yield
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task


def create_app() -> web.Application:
    app = web.Application(client_max_size=MAX_BODY)
    app[PER_IP] = RateLimiter(int(positive("MAX_CALLS_PER_IP", CALLS_PER_IP)), HOUR)
    app[TOTAL] = RateLimiter(CALLS_TOTAL, HOUR)
    app[MEMORY] = RateLimiter(MEMORY_PER_IP, MINUTE)
    app[PHONE] = RateLimiter(RINGS, HOUR)
    app[PENDING] = {}
    app.router.add_get("/healthz", healthz)
    app.router.add_get("/api/talk/status", talk_status)
    app.router.add_post("/api/talk/session", talk_session)
    app.router.add_get("/api/talk/memory", get_memory)
    app.router.add_delete("/api/talk/memory", delete_memory)
    app.router.add_post("/api/talk/plans/{id}", settle_plan)
    app.router.add_post("/api/talk/phone", phone)
    app.cleanup_ctx.append(background_calls)
    return app


def main() -> None:
    load_env()
    logging.basicConfig(level=logging.INFO)
    (
        max_call_minutes(),
        positive("MAX_ACTIVE_CALLS", "5"),
        timezone(),
    )  # fail now rather than per request
    # No access log: it would store visitors' addresses.
    web.run_app(create_app(), port=int(env("PORT", "8080")), access_log=None)


if __name__ == "__main__":
    main()
