import asyncio
import json
import logging
import time
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from conftest import OWNER, PHONE_ENV, stored_deal

from lumpi import caller, health, store
from lumpi.deals import parse_deal
from lumpi.store import Call, Plan

VIENNA = ZoneInfo("Europe/Vienna")
DAY = "2026-12-18"


def at(clock, day=DAY):
    return datetime.fromisoformat(f"{day}T{clock}").replace(tzinfo=VIENNA)


def utc(when):
    return when.astimezone(UTC).isoformat(timespec="seconds")


def call(clock, outcome="done", reason="user", channel="phone", plan=None, day=DAY, minutes=1):
    start = at(clock, day)
    end = None if outcome == "running" else utc(start + timedelta(minutes=minutes))
    return Call("c", OWNER, channel, reason, utc(start), end, outcome, None, plan)


def plan(clock="11:00", name="nap", attempts=0, status="open", day=DAY):
    return Plan(name, OWNER, "c", "Nap", utc(at(clock, day)), status, utc(at("09:00")), attempts)


def watch(day=DAY, **today):
    """A person who is fine, apart from what the test changes."""
    fine = {
        "sleep_hours": 8, "bedtime": "23:00", "wake_time": "07:00", "steps": 8000,
        "step_goal": 8000, "resting_hr": 55, "stress_avg": 25, "body_battery": 70, "hrv": 50,
        "data_until": f"{day}T08:30+01:00",
    }  # fmt: skip
    before = [fine | {"date": f"2026-12-{n}"} for n in (13, 14, 15)]
    return health.from_payload({"today": fine | {"date": day} | today, "days": before})


FINE, SHORT, DRAINED = watch(), watch(sleep_hours=4), watch(body_battery=24)
LATE_RISER = watch(sleep_hours=4, wake_time="09:30", data_until=f"{DAY}T10:00")
BAD = watch(sleep_hours=5, bedtime="02:00", steps=0, stress_avg=80, resting_hr=70)
BAD_AND_USUAL = health.from_payload(
    {"today": BAD.today, "days": [BAD.today | {"date": "2026-12-17", "resting_hr": 55}]}
)
MISSED = [call("12:00", "no_answer", "follow_up", plan="nap")]
YESTERDAY = [call("09:00", reason="short_sleep", day="2026-12-17")]
MISSED_SLEEP = [call("12:00", "no_answer", "short_sleep")]


@pytest.mark.parametrize(
    ("data", "now", "calls", "plans", "expected"),
    [
        # reasons
        (FINE, "12:00", [], [], None),
        (SHORT, "12:00", [], [], "short_sleep"),
        (watch(sleep_hours=6.5), "12:00", [], [], "short_sleep"),
        (watch(sleep_hours=6.6), "12:00", [], [], None),
        (DRAINED, "12:00", [], [], "drained"),
        (watch(body_battery=25), "12:00", [], [], None),
        (BAD_AND_USUAL, "12:00", [], [], "bad_day"),
        (watch(sleep_hours=None, body_battery=None), "12:00", [], [], None),
        (health.from_payload({}), "12:00", [], [], None),
        # a fitting time
        (SHORT, "08:59", [], [], None),
        (SHORT, "09:00", [], [], "short_sleep"),
        (SHORT, "20:59", [], [], "short_sleep"),
        (SHORT, "21:00", [], [], None),
        (LATE_RISER, "10:14", [], [], None),
        (LATE_RISER, "10:15", [], [], "short_sleep"),
        (watch(sleep_hours=4, data_until=f"{DAY}T06:00"), "12:00", [], [plan()], None),
        # only data from today, but plans don't depend on the data
        (watch("2026-12-17", sleep_hours=4), "12:00", [], [], None),
        (watch("2026-12-19", sleep_hours=4), "12:00", [], [], None),
        (watch("2026-12-17", data_until="2026-12-17T06:00"), "12:00", [], [plan()], "nap"),
        (None, "12:00", [], [], None),
        (None, "12:00", [], [plan()], "nap"),
        # follow-ups
        (FINE, "10:59", [], [plan()], None),
        (FINE, "11:00", [], [plan()], "nap"),
        (SHORT, "12:00", [], [plan()], "nap"),
        (FINE, "09:00", [], [plan("23:00", day="2026-12-17")], "nap"),
        (FINE, "12:00", [], [plan(), plan("10:00", "walk")], "walk"),
        (FINE, "12:00", [], [plan(status="done")], None),
        (FINE, "12:05", [call("12:00", channel="web")], [plan()], None),
        (FINE, "12:06", [call("12:00", channel="web")], [plan()], "nap"),
        # nobody picks up
        (FINE, "12:20", MISSED, [plan(attempts=1)], None),
        (FINE, "12:21", MISSED, [plan(attempts=1)], "nap"),
        (FINE, "15:00", MISSED * 2, [plan(attempts=2)], None),
        (FINE, "15:00", MISSED * 2, [plan(attempts=2), plan(name="walk")], "walk"),
        (FINE, "15:00", [call("12:00", reason="follow_up", plan="nap")], [plan(attempts=1)], None),
        (SHORT, "12:20", MISSED_SLEEP, [], None),
        (SHORT, "12:21", MISSED_SLEEP, [], "short_sleep"),
        (SHORT, "15:00", MISSED_SLEEP * 2, [], None),
        # not a nuisance
        (SHORT, "15:00", [call("12:00", channel="web")], [], None),
        (SHORT, "15:01", [call("12:00", channel="web")], [], "short_sleep"),
        (SHORT, "18:00", [call("09:00", reason="short_sleep")], [], None),
        (SHORT, "12:00", YESTERDAY, [], "short_sleep"),
        (FINE, "18:00", [call("09:00", reason="drained")] * 3, [plan()], "nap"),
        (FINE, "18:00", [call("09:00", reason="drained")] * 4, [plan()], None),
        (FINE, "18:00", [call("09:00")] * 4, [plan()], "nap"),
        # another call is running, unless its worker died
        (FINE, "12:30", [call("12:00", "running", channel="web")], [plan()], None),
        (FINE, "12:31", [call("12:00", "running", channel="web")], [plan()], "nap"),
    ],
)  # fmt: skip
def test_when_lumpi_calls(data, now, calls, plans, expected):
    found = caller.due(data, at(now), calls, plans)
    if found is None:
        assert expected is None
    else:
        reason, about = found
        assert (about.id if about else reason) == expected
        assert (reason == "follow_up") == (about is not None)


def test_the_night_the_clock_changes():
    # 01:30 to 03:30 is only an hour on 29 March 2026, so count from a wake time before the jump.
    data = watch("2026-03-29", sleep_hours=4, wake_time="01:30")
    assert not caller._awake_long_enough(data, at("03:10", "2026-03-29"))
    assert caller._awake_long_enough(data, at("03:15", "2026-03-29"))
    # 09:00 is 07:00 UTC from that day on
    plans = [plan("08:00", day="2026-03-29")]
    for hour, rings in ((6, False), (7, True)):
        now = datetime(2026, 3, 29, hour, tzinfo=UTC).astimezone(VIENNA)
        assert (caller.due(None, now, [], plans) is not None) == rings


class FakeLiveKit:
    def __init__(self):
        self.requests, self.error = [], None
        self.agent_dispatch = self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        pass

    async def create_dispatch(self, request):
        if self.error:
            raise self.error
        self.requests.append(request)


@pytest.fixture
def livekit(keys, phone_keys, monkeypatch):
    fake = FakeLiveKit()
    monkeypatch.setattr(caller, "livekit_api", lambda: fake)
    return fake


@pytest.fixture
def follow_ups_only(monkeypatch, tmp_path):
    """Neither the time of day nor the date of the demo data decides these tests."""
    monkeypatch.setattr(caller, "OPENS", 0)
    monkeypatch.setattr(caller, "CLOSES", 24)
    monkeypatch.setenv("HEALTH_DATA_PATH", str(tmp_path / "nothing.json"))


async def test_ring_dispatches_the_agent(livekit, caplog):
    caplog.set_level(logging.DEBUG)
    store.save_deal(OWNER, parse_deal(stored_deal()))
    nap = store.add_plan(OWNER, "c", "Nap", datetime.now(UTC))
    call_id = await caller.ring("follow_up", nap)

    [request] = livekit.requests
    assert request.agent_name == "lumpi"
    assert request.room.startswith("lumpi-")
    metadata = json.loads(request.metadata)
    assert 0 < metadata.pop("expires_at") - time.time() <= caller.DISPATCH_TTL
    assert metadata == {
        "deals": [stored_deal()],
        "person": OWNER,
        "call_id": call_id,
        "channel": "phone",
        "reason": "follow_up",
        "plan_id": nap.id,
    }
    [running] = store.recent_calls(OWNER)
    assert (running.id, running.outcome, running.channel) == (call_id, "running", "phone")
    assert store.open_plans(OWNER)[0].attempts == 1
    assert OWNER not in caplog.text
    assert PHONE_ENV["LUMPI_PHONE_NUMBER"] not in caplog.text


async def test_ring_marks_a_failed_dispatch(livekit):
    livekit.error = TimeoutError()
    with pytest.raises(TimeoutError):
        await caller.ring("user", None)
    assert store.recent_calls(OWNER)[0].outcome == "failed"


async def test_check_rings_once_and_not_for_a_settled_plan(livekit, follow_ups_only):
    yesterday = datetime.now(UTC) - timedelta(days=1)
    settled = store.add_plan(OWNER, "c", "Walk", yesterday)
    store.settle_plan(OWNER, settled.id, True)
    store.add_plan("other-0123456789abcdef", "c", "Not the owner's", yesterday)
    await caller.check()
    assert livekit.requests == []

    store.add_plan(OWNER, "c", "Nap", yesterday)
    await caller.check()
    await caller.check()
    assert len(livekit.requests) == 1


async def test_a_bad_round_does_not_end_the_loop(monkeypatch, caplog):
    rounds = 0
    third = asyncio.Event()

    async def check():
        nonlocal rounds
        rounds += 1
        if rounds == 3:
            third.set()
        raise RuntimeError("broken")

    monkeypatch.setattr(caller, "check", check)
    monkeypatch.setattr(caller, "ROUND", 0)
    task = asyncio.create_task(caller.run())
    await asyncio.wait_for(third.wait(), 5)
    task.cancel()
    assert "this round of checks failed" in caplog.text
