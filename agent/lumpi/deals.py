"""What a deal is, when it counts as kept, and how far Lumpi can be talked down (SPECS §10.2-10.3).

Pure functions: the model does the talking, this module owns the limits.
"""

import json
import math
import re
import unicodedata
import uuid
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal, get_args

from .health import (
    Health,
    data_time,
    format_since_noon,
    mean,
    metric_value,
    number,
    parse_clock,
    round_half_up,
    since_noon,
)

DealMetric = Literal["steps", "sleep_hours", "bedtime", "workout_minutes"]
When = Literal["today", "tonight", "tomorrow"]
Status = Literal["kept", "missed", "open"]

MAX_DEALS = 10
MAX_REWARD = 120
TOO_LATE = "21:00"  # for a steps deal that ends at midnight
NIGHT_METRICS = ("sleep_hours", "bedtime")

# Plausible targets for a stored deal. Wider than what Lumpi agrees to, which depends on the day.
TARGET_LIMITS = {"steps": (1, 100_000), "sleep_hours": (1, 16), "workout_minutes": (1, 600)}


class DealError(ValueError):
    """The deal is not acceptable; the message says why in words Lumpi can use."""


@dataclass(frozen=True)
class Deal:
    id: str
    metric: DealMetric
    target: float | str
    day: str
    reward: str
    created_at: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# --- deals from the browser ------------------------------------------------------


def parse_deals(raw: object) -> list[Deal]:
    if not isinstance(raw, list) or len(raw) > MAX_DEALS:
        raise DealError(f"deals must be a list of at most {MAX_DEALS}")
    return [parse_deal(item) for item in raw]


def to_metadata(deals: list[Deal], expires_at: float | None = None, **call: str | None) -> str:
    """How the api hands a call to the worker. `call` says who it is with and why (§12.5)."""
    known = {key: value for key, value in call.items() if value is not None}
    return json.dumps(
        {"deals": [d.to_dict() for d in deals], "expires_at": expires_at} | known,
        ensure_ascii=False,
        separators=(",", ":"),
    )


def from_metadata(metadata: str) -> list[Deal]:
    return parse_deals(json.loads(metadata or "{}").get("deals", []))


def parse_deal(raw: object) -> Deal:
    if not isinstance(raw, dict):
        raise DealError("a deal must be an object")
    metric = raw.get("metric")
    if not isinstance(metric, str) or metric not in get_args(DealMetric):
        raise DealError("unknown metric")
    return Deal(
        id=_matching(raw, "id", r"[A-Za-z0-9_-]{1,64}"),
        metric=metric,
        target=_stored_target(metric, raw.get("target")),
        day=_day(raw),
        reward=check_reward(raw.get("reward")),
        created_at=_timestamp(raw),
    )


def check_reward(value: object, name: str = "reward") -> str:
    if not isinstance(value, str) or not 1 <= len(reward := value.strip()) <= MAX_REWARD:
        raise DealError(f"The {name} must be 1 to {MAX_REWARD} characters long.")
    # Every "other" category: control, bidi and other invisible characters, lone surrogates.
    # The zero-width joiner is the exception, emoji are built with it.
    if any(
        c != "\u200d" and unicodedata.category(c) in ("Cc", "Cf", "Cs", "Co", "Cn", "Zl", "Zp")
        for c in reward
    ):
        raise DealError(f"The {name} must be plain text on one line.")
    return reward


def _matching(raw: dict, key: str, pattern: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise DealError(f"invalid {key}")
    return value


def _day(raw: dict) -> str:
    value = _matching(raw, "day", r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
    try:
        date.fromisoformat(value)
    except ValueError:
        raise DealError("invalid day") from None
    return value


def _timestamp(raw: dict) -> str:
    value = _matching(
        raw, "created_at", r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]{5,18}(Z|[+-][0-9:]{4,6})?"
    )
    try:
        datetime.fromisoformat(value)
    except ValueError:
        raise DealError("invalid created_at") from None
    return value


def _stored_target(metric: str, value: object) -> float | str:
    if metric == "bedtime":
        if not isinstance(value, str) or len(value) != 5 or parse_clock(value) is None:
            raise DealError("a bedtime target must be HH:MM")
        return value
    allowed = (int, float) if metric == "sleep_hours" else (int,)
    low, high = TARGET_LIMITS[metric]
    # type() instead of isinstance(), because True is an int
    if type(value) not in allowed or not low <= value <= high:
        raise DealError(f"a {metric} target must be a number from {low} to {high}")
    return value


# --- status ----------------------------------------------------------------------


def deal_status(deal: Deal, health: Health) -> Status:
    if _is_kept(deal, health):
        return "kept"
    if deal.day < health.today["date"]:
        return "missed"
    night_is_over = deal.metric in NIGHT_METRICS and any(
        d["date"] == deal.day and metric_value(d, deal.metric) is not None for d in health.days
    )
    return "missed" if night_is_over else "open"


def _is_kept(deal: Deal, health: Health) -> bool:
    if deal.metric == "workout_minutes":
        return _workout_minutes(health, deal.day) >= deal.target
    row = next((d for d in health.days if d["date"] == deal.day), None)
    value = None if row is None else metric_value(row, deal.metric)
    if value is None:
        return False
    if deal.metric == "bedtime":
        return value <= since_noon(parse_clock(deal.target))
    return value >= deal.target


def _workout_minutes(health: Health, day: str) -> float:
    return sum(
        number(w, "minutes") or 0 for w in health.workouts if str(w.get("start")).startswith(day)
    )


# --- bargaining --------------------------------------------------------------------


@dataclass(frozen=True)
class Range:
    """Opening ask, floor and cap. Bedtimes are minutes since noon, where less is more ambitious."""

    metric: DealMetric
    opening: float
    floor: float
    cap: float
    easy_effort_only: bool = False

    def to_dict(self) -> dict[str, Any]:
        shown = {
            "metric": self.metric,
            "opening": show_target(self.metric, self.opening),
            "floor": show_target(self.metric, self.floor),
            "cap": show_target(self.metric, self.cap),
        }
        if self.easy_effort_only:
            shown["note"] = "The user is run down: easy effort only."
        return shown


def deal_range(health: Health, metric: DealMetric, *, for_today: bool = False) -> Range:
    today = health.today
    battery = number(today, "body_battery")
    low_battery = battery is not None and battery < 25
    slept = number(today, "sleep_hours")
    run_down = low_battery or (slept is not None and slept < 5)

    if metric == "steps":
        goal = number(today, "step_goal")
        if not goal:
            raise DealError("The watch has no step goal, so there is no basis for a steps deal.")
        floor = _round_to(goal * (0.5 if low_battery else 0.6), 100)
        if for_today:
            now = number(today, "steps") or 0
            if now >= goal:
                raise DealError(
                    "Today's step goal is already met. Offer a steps deal for tomorrow."
                )
            if (data_time(today) or "") >= TOO_LATE:
                raise DealError("It is too late for a steps deal today. Offer tomorrow.")
            floor = max(floor, math.ceil((now + 1000) / 100) * 100)
        opening = max(_round_to(goal, 100), floor)
        cap = max(_round_to(goal * (1 if run_down else 1.5), 100), opening)
        return Range(metric, opening, floor, cap)

    if metric == "workout_minutes":
        if run_down:
            return Range(metric, 15, 10, 20, easy_effort_only=True)
        return Range(metric, 30, 10, 60)

    average = mean(metric_value(d, metric) for d in health.days)
    if average is None:
        raise DealError(f"The watch has no {metric} data, so there is no basis for this deal.")

    if metric == "sleep_hours":
        floor = min(7.0, max(6.0, round_half_up((average + 0.5) * 10) / 10))
        return Range(metric, 8, floor, 10)

    # Earlier than noon would wrap around to the latest possible bedtime.
    floor = max(0, _round_to(average - 30, 5))
    opening = max(0, _round_to(average - 90, 5))
    return Range(metric, opening, floor, min(since_noon(21 * 60), opening))


def make_deal(
    health: Health, metric: DealMetric, target: float | str, when: When, reward: str
) -> Deal:
    """Seal a deal, or raise DealError with a counter-offer."""
    is_night = metric in NIGHT_METRICS
    if is_night and when == "tomorrow":
        raise DealError("Sleep and bedtime deals are always for tonight. Agree on tonight.")
    wanted = parse_target(metric, target)
    limits = deal_range(health, metric, for_today=not is_night and when != "tomorrow")

    sign = -1 if metric == "bedtime" else 1
    floor, opening, cap = (
        show_target(metric, v) for v in (limits.floor, limits.opening, limits.cap)
    )
    if sign * wanted < sign * limits.floor:
        raise DealError(
            f"Not sealed: {show_target(metric, wanted)} is too easy. "
            f"Counter with something between {opening} and {floor}, never easier than {floor}."
        )
    if sign * wanted > sign * limits.cap:
        raise DealError(
            f"Not sealed: {show_target(metric, wanted)} is too much to be healthy. "
            f"Talk the user down to {cap} at most, {opening} is plenty."
        )

    # A row holds the night that ended that morning, so tonight settles in tomorrow's row.
    settles_tomorrow = is_night or when == "tomorrow"
    return Deal(
        id=uuid.uuid4().hex,
        metric=metric,
        target=show_target(metric, wanted),
        day=(health.date + timedelta(days=settles_tomorrow)).isoformat(),
        reward=check_reward(reward),
        created_at=datetime.now(UTC).isoformat(timespec="seconds"),
    )


def parse_target(metric: DealMetric, target: float | str) -> float:
    if metric == "bedtime":
        minutes = parse_clock(target.strip()) if isinstance(target, str) else None
        if minutes is None:
            raise DealError("A bedtime must be HH:MM on the 24-hour clock, like 23:30.")
        return _round_to(since_noon(minutes), 5)
    try:
        value = float(target.replace(",", "") if isinstance(target, str) else target)
    except ValueError:
        value = math.nan
    if not abs(value) <= 1_000_000:  # also catches nan
        raise DealError(f"The {metric} target must be a plain number.")
    if metric == "steps":
        return _round_to(value, 100)
    return round_half_up(value * 10) / 10 if metric == "sleep_hours" else round_half_up(value)


def show_target(metric: DealMetric, value: float) -> float | str:
    if metric == "bedtime":
        return format_since_noon(value)
    return int(value) if float(value).is_integer() else value


def _round_to(value: float, step: int) -> int:
    return round_half_up(value / step) * step
