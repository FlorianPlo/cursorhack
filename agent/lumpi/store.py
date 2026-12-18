"""What Lumpi remembers: calls, plans and deals per person, in SQLite (SPECS §12.2).

The api and the worker are separate processes, so every function opens its own connection.
"""

import json
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import closing, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from .config import REPO_ROOT, env
from .deals import MAX_DEALS, Deal, check_reward, parse_deal

BUSY_TIMEOUT = 5.0
MAX_OLD_PLANS = 10
STALE_AFTER = timedelta(minutes=30)  # a "running" call this old lost its worker

SCHEMA = """
CREATE TABLE IF NOT EXISTS calls (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, channel TEXT NOT NULL, reason TEXT NOT NULL,
    plan_id TEXT, started_at TEXT NOT NULL, ended_at TEXT, outcome TEXT NOT NULL,
    summary TEXT, transcript TEXT
);
CREATE INDEX IF NOT EXISTS calls_person ON calls (person, started_at);
CREATE TABLE IF NOT EXISTS plans (
    id TEXT PRIMARY KEY, person TEXT NOT NULL, call_id TEXT NOT NULL, what TEXT NOT NULL,
    check_at TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS plans_person ON plans (person, status);
CREATE TABLE IF NOT EXISTS deals (
    person TEXT NOT NULL, metric TEXT NOT NULL, day TEXT NOT NULL, deal TEXT NOT NULL,
    UNIQUE (person, metric, day)
);
"""
CALL_COLUMNS = "id, person, channel, reason, started_at, ended_at, outcome, summary, plan_id"
PLAN_COLUMNS = "id, person, call_id, what, check_at, status, created_at, attempts"


@dataclass(frozen=True)
class Plan:
    id: str
    person: str
    call_id: str
    what: str
    check_at: str
    status: Literal["open", "done", "missed"]
    created_at: str
    attempts: int  # phone calls made to ask about it

    def to_dict(self) -> dict[str, Any]:
        keys = ("id", "what", "check_at", "status", "created_at")
        return {key: getattr(self, key) for key in keys}


@dataclass(frozen=True)
class Call:
    id: str
    person: str
    channel: Literal["web", "phone"]
    reason: str
    started_at: str
    ended_at: str | None
    outcome: Literal["running", "done", "no_answer", "failed"]
    summary: str | None
    plan_id: str | None = None  # the plan a follow-up call asks about

    def outcome_at(self, now: datetime) -> str:
        """The outcome, with calls that can't still be running counted as failed."""
        stale = now - datetime.fromisoformat(self.started_at) > STALE_AFTER
        return "failed" if self.outcome == "running" and stale else self.outcome

    def to_dict(self) -> dict[str, Any]:
        keys = ("id", "channel", "reason", "started_at", "ended_at", "outcome", "summary")
        shown = {key: getattr(self, key) for key in keys}
        return shown | {"outcome": self.outcome_at(datetime.now(UTC))}


@contextmanager
def _open() -> Iterator[sqlite3.Connection]:
    path = env("LUMPI_DB", str(REPO_ROOT / "lumpi.db"))
    with closing(sqlite3.connect(path, timeout=BUSY_TIMEOUT)) as db:
        db.execute("PRAGMA secure_delete = ON")  # "forget" should leave nothing in the file
        db.executescript(SCHEMA)
        with db:
            yield db


def _stamp(when: datetime) -> str:
    """Always UTC and to the second, so that comparing the text compares the times."""
    return when.astimezone(UTC).isoformat(timespec="seconds")


def _now() -> str:
    return _stamp(datetime.now(UTC))


# --- calls -----------------------------------------------------------------------


def start_call(
    person: str,
    channel: str,
    reason: str,
    call_id: str | None = None,
    plan_id: str | None = None,
) -> str:
    """Records a running call. An id that exists already is left alone."""
    call_id = call_id or uuid.uuid4().hex
    with _open() as db:
        added = db.execute(
            "INSERT INTO calls (id, person, channel, reason, plan_id, started_at, outcome)"
            " VALUES (?, ?, ?, ?, ?, ?, 'running') ON CONFLICT (id) DO NOTHING",
            (call_id, person, channel, reason, plan_id, _now()),
        ).rowcount
        if added and plan_id:
            db.execute(
                "UPDATE plans SET attempts = attempts + 1 WHERE id = ? AND person = ?",
                (plan_id, person),
            )
    return call_id


def finish_call(
    call_id: str,
    outcome: str,
    summary: str | None = None,
    transcript: list[dict[str, str]] | None = None,
) -> None:
    said = None if transcript is None else json.dumps(transcript, ensure_ascii=False)
    with _open() as db:
        db.execute(
            "UPDATE calls SET outcome = ?, ended_at = ?, summary = coalesce(?, summary),"
            " transcript = coalesce(?, transcript) WHERE id = ?",
            (outcome, _now(), summary, said, call_id),
        )


def recent_calls(person: str, limit: int = 20) -> list[Call]:
    """Newest first."""
    with _open() as db:
        rows = db.execute(
            f"SELECT {CALL_COLUMNS} FROM calls WHERE person = ?"
            " ORDER BY started_at DESC, rowid DESC LIMIT ?",
            (person, limit),
        ).fetchall()
    return [Call(*row) for row in rows]


# --- plans -----------------------------------------------------------------------


def add_plan(person: str, call_id: str, what: str, check_at: datetime) -> Plan:
    if check_at.tzinfo is None:
        raise ValueError("check_at needs a timezone")
    plan = Plan(
        id=uuid.uuid4().hex,
        person=person,
        call_id=call_id,
        what=check_reward(what, name="plan"),
        check_at=_stamp(check_at),
        status="open",
        created_at=_now(),
        attempts=0,
    )
    with _open() as db:
        db.execute(
            f"INSERT INTO plans ({PLAN_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                plan.id,
                plan.person,
                plan.call_id,
                plan.what,
                plan.check_at,
                plan.status,
                plan.created_at,
                plan.attempts,
            ),
        )
    return plan


def settle_plan(person: str, plan_id: str, done: bool) -> Plan | None:
    with _open() as db:
        row = db.execute(
            f"UPDATE plans SET status = ? WHERE id = ? AND person = ? RETURNING {PLAN_COLUMNS}",
            ("done" if done else "missed", plan_id, person),
        ).fetchone()
    return Plan(*row) if row else None


def open_plans(person: str) -> list[Plan]:
    """The one to ask about first comes first."""
    with _open() as db:
        rows = db.execute(
            f"SELECT {PLAN_COLUMNS} FROM plans WHERE person = ? AND status = 'open'"
            " ORDER BY check_at, rowid",
            (person,),
        ).fetchall()
    return [Plan(*row) for row in rows]


def settled_plans(person: str) -> list[Plan]:
    """The last few, newest first."""
    with _open() as db:
        rows = db.execute(
            f"SELECT {PLAN_COLUMNS} FROM plans WHERE person = ? AND status != 'open'"
            " ORDER BY created_at DESC, rowid DESC LIMIT ?",
            (person, MAX_OLD_PLANS),
        ).fetchall()
    return [Plan(*row) for row in rows]


# --- deals -----------------------------------------------------------------------


def save_deal(person: str, deal: Deal) -> None:
    with _open() as db:
        # REPLACE gives the row a new, highest rowid, so rowid order is the order of sealing.
        db.execute(
            "INSERT OR REPLACE INTO deals (person, metric, day, deal) VALUES (?, ?, ?, ?)",
            (person, deal.metric, deal.day, json.dumps(deal.to_dict(), ensure_ascii=False)),
        )
        db.execute(
            "DELETE FROM deals WHERE person = ? AND rowid NOT IN"
            " (SELECT rowid FROM deals WHERE person = ? ORDER BY rowid DESC LIMIT ?)",
            (person, person, MAX_DEALS),
        )


def deals(person: str) -> list[Deal]:
    """The last ten, oldest first."""
    with _open() as db:
        rows = db.execute(
            "SELECT deal FROM deals WHERE person = ? ORDER BY rowid", (person,)
        ).fetchall()
    return [parse_deal(json.loads(text)) for (text,) in rows]


# --- forgetting ------------------------------------------------------------------


def forget(person: str) -> None:
    with _open() as db:
        for table in ("calls", "plans", "deals"):
            db.execute(f"DELETE FROM {table} WHERE person = ?", (person,))


def purge(days: int = 30) -> None:
    before = datetime.now(UTC) - timedelta(days=days)
    with _open() as db:
        db.execute("DELETE FROM calls WHERE started_at < ?", (_stamp(before),))
        db.execute("DELETE FROM plans WHERE created_at < ?", (_stamp(before),))
        db.execute("DELETE FROM deals WHERE day < ?", (before.date().isoformat(),))
