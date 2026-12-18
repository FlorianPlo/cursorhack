import sqlite3
from datetime import UTC, datetime, timedelta, timezone

import pytest
from conftest import stored_deal

from lumpi import store
from lumpi.deals import parse_deal

ME, OTHER = "me-0123456789abcdef", "other-0123456789abcdef"
NOW = datetime.now(UTC)


def age(table, column, days, db):
    """Moves every row of a table into the past."""
    past = (NOW - timedelta(days=days)).isoformat(timespec="seconds")
    with sqlite3.connect(db) as connection:
        connection.execute(f"UPDATE {table} SET {column} = ?", (past,))


def test_a_call_from_start_to_finish():
    call_id = store.start_call(ME, "web", "user", "c1")
    assert call_id == "c1"
    [call] = store.recent_calls(ME)
    assert (call.outcome, call.ended_at, call.summary) == ("running", None, None)

    store.finish_call("c1", "done", "We nap at two.")
    assert store.start_call(OTHER, "phone", "drained", "c1") == "c1"  # exists: left alone
    store.finish_call("c1", "done")  # must not wipe the summary
    [call] = store.recent_calls(ME)
    assert (call.channel, call.outcome, call.summary) == ("web", "done", "We nap at two.")
    assert call.ended_at
    assert store.recent_calls(OTHER) == []


def test_recent_calls_newest_first_and_limited():
    ids = [store.start_call(ME, "web", "user") for _ in range(4)]
    assert [c.id for c in store.recent_calls(ME, limit=3)] == ids[:0:-1]


def test_a_lost_call_is_shown_as_failed(tmp_path):
    store.start_call(ME, "phone", "user")
    assert store.recent_calls(ME)[0].to_dict()["outcome"] == "running"
    age("calls", "started_at", 1, tmp_path / "lumpi.db")
    assert store.recent_calls(ME)[0].to_dict()["outcome"] == "failed"


def test_plans_are_sorted_and_settled_by_their_person():
    summer = timezone(timedelta(hours=2))
    late = store.add_plan(ME, "c", "Walk", NOW + timedelta(hours=1))
    soon = store.add_plan(ME, "c", " Nap ", (NOW + timedelta(minutes=5)).astimezone(summer))
    assert soon.what == "Nap"
    assert [p.id for p in store.open_plans(ME)] == [soon.id, late.id]
    assert store.settle_plan(OTHER, soon.id, True) is None
    assert store.settle_plan(ME, "nope", True) is None
    assert store.settle_plan(ME, soon.id, True).status == "done"
    assert store.settle_plan(ME, late.id, False).status == "missed"
    assert store.open_plans(ME) == []
    assert [p.id for p in store.settled_plans(ME)] == [soon.id, late.id]


@pytest.mark.parametrize("what", ["", "  ", "x" * 121, "a\nb", "a\u202eb", None])
def test_bad_plans_are_refused(what):
    with pytest.raises(ValueError, match="plan"):
        store.add_plan(ME, "c", what, NOW)


def test_plan_needs_a_timezone():
    with pytest.raises(ValueError, match="timezone"):
        store.add_plan(ME, "c", "Nap", datetime(2026, 1, 1))


def test_deals_replace_per_day_and_keep_ten():
    def deal(n, **changes):
        return parse_deal(stored_deal(id=f"d{n}", day=f"2026-12-{n:02d}", **changes))

    for n in range(1, 13):
        store.save_deal(ME, deal(n))
    store.save_deal(ME, deal(5, target=7000))
    saved = store.deals(ME)
    assert [d.id for d in saved] == [f"d{n}" for n in (3, 4, 6, 7, 8, 9, 10, 11, 12, 5)]
    assert saved[-1].target == 7000
    bedtime = deal(5, metric="bedtime", target="23:30")
    store.save_deal(OTHER, bedtime)
    assert store.deals(OTHER) == [bedtime]


def fill(person):
    call_id = store.start_call(person, "web", "user")
    store.add_plan(person, call_id, "Nap", NOW)
    store.save_deal(person, parse_deal(stored_deal(day=NOW.date().isoformat())))


def remembered(person):
    return [len(f(person)) for f in (store.recent_calls, store.open_plans, store.deals)]


def test_forget_only_this_person():
    fill(ME)
    fill(OTHER)
    store.forget(ME)
    assert (remembered(ME), remembered(OTHER)) == ([0, 0, 0], [1, 1, 1])


def test_purge_after_thirty_days(tmp_path):
    fill(ME)
    columns = {"calls": "started_at", "plans": "created_at", "deals": "day"}
    for days, left in ((29, [1, 1, 1]), (31, [0, 0, 0])):
        for table, column in columns.items():
            age(table, column, days, tmp_path / "lumpi.db")
        store.purge()
        assert remembered(ME) == left
