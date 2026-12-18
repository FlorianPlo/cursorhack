"""Decides when Lumpi calls its owner, and places the call (SPECS §12.4-12.5)."""

import asyncio
import logging
import secrets
import time
from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta

from livekit import api as lk

from . import health, store
from .config import (
    AGENT_NAME,
    ROOM_PREFIX,
    env,
    owner_id,
    phone_configured,
    timezone,
    voice_configured,
)
from .deals import Deal, to_metadata
from .health import Health
from .store import Call, Plan

logger = logging.getLogger("lumpi.caller")

LIVEKIT_TIMEOUT = 5.0
ROUND = 60.0
DISPATCH_TTL = 120.0  # a worker that comes back much later must not ring out of the blue
HISTORY = 200  # calls looked at per round, plenty for a day

OPENS, CLOSES = 9, 21  # local hours between which the phone may ring
MAX_PER_DAY = 4
MAX_TRIES = 2
AFTER_ANY_CALL = timedelta(minutes=5)
AFTER_NO_ANSWER = timedelta(minutes=20)
AFTER_TALKING = timedelta(hours=3)  # for health calls
AFTER_WAKING = timedelta(minutes=45)

UNANSWERED = ("no_answer", "failed")


def can_ring() -> bool:
    return voice_configured() and phone_configured() and owner_id() is not None


def livekit_api() -> lk.LiveKitAPI:
    return lk.LiveKitAPI(
        env("LIVEKIT_URL", ""), env("LIVEKIT_API_KEY", ""), env("LIVEKIT_API_SECRET", "")
    )


# --- when ------------------------------------------------------------------------


def due(
    data: Health | None, now: datetime, calls: Sequence[Call], plans: Sequence[Plan]
) -> tuple[str, Plan | None] | None:
    """Why Lumpi should call right now, if at all. `now` is in the owner's timezone."""
    if not OPENS <= now.hour < CLOSES:
        return None
    fresh = data is not None and data.date == now.date()
    if fresh and health.pet(data).state == "asleep":
        return None
    if any(c.outcome_at(now) == "running" for c in calls):
        return None
    if _since_last(calls, now) < AFTER_ANY_CALL:
        return None
    if _since_last([c for c in calls if _unanswered(c, now)], now) < AFTER_NO_ANSWER:
        return None
    today = [
        c
        for c in calls
        if c.channel == "phone" and c.reason != "user" and _local(c.started_at, now) == now.date()
    ]
    if len(today) >= MAX_PER_DAY:
        return None

    for plan in sorted(plans, key=lambda p: p.check_at):
        if (
            plan.status == "open"
            and datetime.fromisoformat(plan.check_at) <= now
            and plan.attempts < MAX_TRIES
            and _may_try([c for c in calls if c.plan_id == plan.id], now)
        ):
            return "follow_up", plan

    if not fresh:
        return None
    if _since_last([c for c in calls if c.outcome == "done"], now) < AFTER_TALKING:
        return None
    # One talk about a bad day is enough, however many numbers are low.
    reasons = health_reasons(data, now)
    if reasons and _may_try([c for c in today if c.reason != "follow_up"], now):
        return reasons[0], None
    return None


def health_reasons(data: Health, now: datetime) -> list[str]:
    today, reasons = data.today, []
    slept, usual = health.number(today, "sleep_hours"), health.usual(data, "sleep_hours")
    short = slept is not None and (slept < 5 or (usual is not None and slept <= usual - 1.5))
    if short and _awake_long_enough(data, now):
        reasons.append("short_sleep")
    battery = health.number(today, "body_battery")
    if battery is not None and battery < 25:
        reasons.append("drained")
    score = health.pet(data).score
    if score is not None and score < 50:
        reasons.append("bad_day")
    return reasons


def _awake_long_enough(data: Health, now: datetime) -> bool:
    woke = health.clock(data.today, "wake_time")
    if woke is None:
        return True
    woke_at = now.replace(hour=woke // 60, minute=woke % 60, second=0, microsecond=0)
    # In UTC, because subtracting two local times ignores a clock change between them.
    return now.astimezone(UTC) - woke_at.astimezone(UTC) >= AFTER_WAKING


def _unanswered(call: Call, now: datetime) -> bool:
    return call.channel == "phone" and call.outcome_at(now) in UNANSWERED


def _may_try(earlier: Sequence[Call], now: datetime) -> bool:
    """One more try if nobody picked up; never again once somebody did."""
    return len(earlier) < MAX_TRIES and all(_unanswered(c, now) for c in earlier)


def _since_last(calls: Sequence[Call], now: datetime) -> timedelta:
    ends = [datetime.fromisoformat(c.ended_at or c.started_at) for c in calls]
    return now - max(ends) if ends else timedelta.max


def _local(stamp: str, now: datetime) -> date:
    return datetime.fromisoformat(stamp).astimezone(now.tzinfo).date()


# --- ringing ---------------------------------------------------------------------


def call_metadata(
    deals: list[Deal],
    expires_at: float,
    person: str,
    call_id: str,
    channel: str,
    reason: str,
    plan_id: str | None = None,
) -> str:
    """What the worker needs to know about a call (§12.5)."""
    return to_metadata(
        deals,
        expires_at,
        person=person,
        call_id=call_id,
        channel=channel,
        reason=reason,
        plan_id=plan_id,
    )


async def ring(reason: str, plan: Plan | None = None) -> str:
    """Has the agent phone the owner. Raises when LiveKit can't be reached."""
    person = owner_id()
    if person is None:
        raise RuntimeError("there is no owner to call")
    plan_id = plan.id if plan else None
    # Recorded before the first await, so a second ring can't slip in between.
    deals = store.deals(person)
    call_id = store.start_call(person, "phone", reason, plan_id=plan_id)
    metadata = call_metadata(
        deals, time.time() + DISPATCH_TTL, person, call_id, "phone", reason, plan_id
    )
    try:
        async with asyncio.timeout(LIVEKIT_TIMEOUT), livekit_api() as livekit:
            await livekit.agent_dispatch.create_dispatch(
                lk.CreateAgentDispatchRequest(
                    agent_name=AGENT_NAME,
                    room=ROOM_PREFIX + secrets.token_urlsafe(12),
                    metadata=metadata,
                )
            )
    except Exception:
        store.finish_call(call_id, "failed")
        raise
    return call_id


async def check() -> None:
    """One round: drop old memories, then call if there is a reason to."""
    store.purge()
    person = owner_id()
    if person is None or not can_ring():
        return
    try:
        data = health.load()
    except Exception as e:  # whatever is wrong with the file, plans can still be followed up
        logger.warning("can't read the health data: %s", type(e).__name__)
        data = None
    now = datetime.now(timezone())
    found = due(data, now, store.recent_calls(person, HISTORY), store.open_plans(person))
    if found:
        reason, plan = found
        logger.info("calling the owner: %s", reason)
        await ring(reason, plan)


async def run() -> None:
    while True:
        try:
            await check()
        except Exception:
            logger.exception("this round of checks failed")
        await asyncio.sleep(ROUND)
