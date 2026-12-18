"""Reads the watch data and turns it into the few numbers Lumpi talks about.

The score is a port of frontend/src/score.ts; shared/parity.json keeps the two equal.
Real watch data can lack any metric, so every reader here returns None for "not measured".
"""

import json
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Literal

from .config import REPO_ROOT, env

Row = dict[str, Any]
Section = Literal["sleep", "steps", "heart", "hrv", "stress", "body-battery", "workouts", "squat"]
MetricName = Literal[
    "sleep_hours",
    "bedtime",
    "steps",
    "resting_hr",
    "max_hr",
    "hrv",
    "stress_avg",
    "body_battery",
]

NOON = 12 * 60
DAY = 24 * 60


@dataclass(frozen=True)
class Metric:
    label: str
    unit: str
    section: Section
    better: str | None


METRICS: dict[str, Metric] = {
    "sleep_hours": Metric("sleep", "hours", "sleep", "higher"),
    "bedtime": Metric("bedtime", "24-hour clock", "sleep", "earlier"),
    "steps": Metric("steps", "steps", "steps", "higher"),
    "resting_hr": Metric("resting heart rate", "bpm", "heart", "lower"),
    "max_hr": Metric("highest heart rate", "bpm", "heart", None),
    "hrv": Metric("heart rate variability", "ms", "hrv", "higher"),
    "stress_avg": Metric("average stress", "out of 100", "stress", "lower"),
    "body_battery": Metric("body battery", "out of 100", "body-battery", "higher"),
}


@dataclass(frozen=True)
class Health:
    today: Row
    days: list[Row]  # sorted by date, today included
    workouts: list[Row]
    squat_hr: list[tuple[float, float]]

    @property
    def date(self) -> date:
        return date.fromisoformat(self.today["date"])

    @property
    def history(self) -> list[Row]:
        return [d for d in self.days if d["date"] != self.today["date"]]


def load() -> Health:
    path = Path(env("HEALTH_DATA_PATH", str(REPO_ROOT / "lumpi_demo.json")))
    return from_payload(json.loads(path.read_text(encoding="utf-8")))


def from_payload(payload: Row) -> Health:
    days = sorted((d for d in _rows(payload, "days") if _is_date(d)), key=lambda d: d["date"])
    today = payload.get("today")
    if not isinstance(today, dict) or not _is_date(today):
        # Without a dated "today" the newest day is the best stand-in.
        today = days[-1] if days else {"date": date.today().isoformat()}
    elif all(d["date"] != today["date"] for d in days):
        days = sorted([*days, today], key=lambda d: d["date"])
    squat = [
        (p[0], p[1])
        for p in payload.get("squat_hr") or []
        if isinstance(p, list) and len(p) == 2 and all(_is_number(v) for v in p)
    ]
    return Health(today, days, _rows(payload, "workouts"), squat)


def _rows(payload: Row, key: str) -> list[Row]:
    return [row for row in payload.get(key) or [] if isinstance(row, dict)]


def _is_date(row: Row) -> bool:
    try:
        return date.fromisoformat(row["date"]).isoformat() == row["date"]
    except (KeyError, TypeError, ValueError):
        return False


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool) and math.isfinite(value)


def number(row: Row, key: str) -> float | None:
    value = row.get(key)
    return value if _is_number(value) else None


def clock(row: Row, key: str) -> int | None:
    """Minutes since midnight of an "HH:MM" field."""
    return parse_clock(row.get(key))


def parse_clock(value: object) -> int | None:
    if not isinstance(value, str):
        return None
    match = re.fullmatch(r"([01]?[0-9]|2[0-3]):([0-5][0-9])", value)
    return int(match[1]) * 60 + int(match[2]) if match else None


def since_noon(minutes: int) -> int:
    """A clock that starts at noon, so 23:30 comes before 00:30."""
    return (minutes - NOON) % DAY


def format_since_noon(minutes: float) -> str:
    total = (round_half_up(minutes) + NOON) % DAY
    return f"{total // 60:02d}:{total % 60:02d}"


def round_half_up(value: float) -> int:
    """JavaScript's Math.round; Python's round() sends halves to the even number."""
    return math.floor(value + 0.5)


def add_up(values: Iterable[float]) -> float:
    """Plain left-to-right addition like JavaScript; Python's sum() corrects float errors."""
    total = 0.0
    for value in values:
        total += value
    return total


def mean(values: Iterable[float | None]) -> float | None:
    known = [v for v in values if v is not None]
    return add_up(known) / len(known) if known else None


def metric_value(row: Row, metric: str) -> float | None:
    """The metric as a number; bedtimes as minutes since noon."""
    if metric == "bedtime":
        minutes = clock(row, "bedtime")
        return None if minutes is None else since_noon(minutes)
    return number(row, metric)


def display(metric: str, value: float | None) -> float | str | None:
    if value is None:
        return None
    if metric == "bedtime":
        return format_since_noon(value)
    if metric == "sleep_hours":
        return round_half_up(value * 10) / 10
    return round_half_up(value)


def usual(health: Health, metric: str) -> float | None:
    """The personal baseline: the average of the days before today."""
    return mean(metric_value(d, metric) for d in health.history)


# --- pet score -----------------------------------------------------------------

WEIGHTS = {"sleep": 0.35, "activity": 0.25, "heart": 0.2, "stress": 0.15, "other": 0.05}

PetState = Literal["asleep", "happy", "okay", "tired", "sick"]


@dataclass(frozen=True)
class Pet:
    score: int | None
    state: PetState | None
    sub_scores: dict[str, int | None]


def _clamp(value: float) -> float:
    return max(0.0, min(100.0, value))


def _sub_scores(health: Health) -> dict[str, float | None]:
    today = health.today
    scores: dict[str, float | None] = dict.fromkeys(WEIGHTS)

    if (hours := number(today, "sleep_hours")) is not None:
        scores["sleep"] = _clamp((hours - 3) / (8 - 3) * 100)
    steps, goal = number(today, "steps"), number(today, "step_goal")
    if steps is not None and goal:
        scores["activity"] = _clamp(steps / goal * 100)
    if (resting := number(today, "resting_hr")) is not None:
        baseline = usual(health, "resting_hr") or resting
        scores["heart"] = _clamp(100 - max(0, resting - baseline) * 8)
    if (stress := number(today, "stress_avg")) is not None:
        scores["stress"] = _clamp((75 - stress) / 50 * 100)
    hrv = number(today, "hrv")
    if hrv is not None and (baseline := usual(health, "hrv") or hrv):
        scores["other"] = _clamp(hrv / baseline * 100)
    return scores


def pet(health: Health) -> Pet:
    scores = _sub_scores(health)
    known = {name: value for name, value in scores.items() if value is not None}
    score = None
    if known:
        total = add_up(value * WEIGHTS[name] for name, value in known.items())
        if len(known) < len(WEIGHTS):
            total /= add_up(WEIGHTS[name] for name in known)
        score = round_half_up(total)

    state: PetState | None
    if _is_asleep(health.today):
        state = "asleep"
    elif score is None:
        state = None
    elif score >= 85:
        state = "happy"
    elif score >= 70:
        state = "okay"
    elif score >= 50:
        state = "tired"
    else:
        state = "sick"

    shown = {
        name: None if value is None else round_half_up(value)
        for name, value in scores.items()
        if name != "other"
    }
    return Pet(score, state, shown)


def _is_asleep(today: Row) -> bool:
    time = data_time(today)
    now, start, end = parse_clock(time), clock(today, "bedtime"), clock(today, "wake_time")
    if now is None or start is None or end is None:
        return False
    return start <= now < end if start <= end else now >= start or now < end


def data_time(today: Row) -> str | None:
    """Local "HH:MM" until which today's data reaches."""
    match = re.search(r"T([0-9]{2}:[0-9]{2})", str(today.get("data_until") or ""))
    return match[1] if match else None


# --- what the tools return -----------------------------------------------------


def overview(health: Health) -> dict[str, Any]:
    today = health.today
    current = pet(health)
    extras = ("step_goal", "minutes_since_moved", "body_battery_high", "body_battery_low")
    return {
        "date": today["date"],
        "weekday": health.date.strftime("%A"),
        "data_until": data_time(today),
        "pet": {"state": current.state, "score": current.score, "sub_scores": current.sub_scores},
        "most_important": headline(health),
        "today": {m: display(m, metric_value(today, m)) for m in METRICS}
        | {key: number(today, key) for key in extras}
        | {"wake_time": today.get("wake_time")},
        "usual": {m: display(m, usual(health, m)) for m in METRICS},
        "not_measured_today": [METRICS[m].label for m in METRICS if metric_value(today, m) is None],
    }


def metric_summary(health: Health, metric: MetricName) -> dict[str, Any]:
    info = METRICS[metric]
    series = [(d["date"], metric_value(d, metric)) for d in health.days]
    known = [value for _, value in series if value is not None]
    today = metric_value(health.today, metric)
    if not known and today is None:
        return {"metric": metric, "missing": f"The watch has no {info.label} data at all."}

    summary: dict[str, Any] = {
        "metric": metric,
        "unit": info.unit,
        "better": info.better,
        "today": display(metric, today),
        "usual": display(metric, usual(health, metric)),
        "trend": _trend(health, metric),
        "days": {day: display(metric, value) for day, value in series[-14:]},
    }
    if known:
        summary["lowest"] = display(metric, min(known))
        summary["highest"] = display(metric, max(known))
        if metric == "bedtime":
            summary["earliest"], summary["latest"] = summary.pop("lowest"), summary.pop("highest")
    if today is None:
        summary["missing"] = f"No {info.label} measured today."
    if metric == "steps":
        summary["goal_today"] = number(health.today, "step_goal")
        summary["note"] = f"Today is still running, data until {data_time(health.today)}."
    return summary


def _trend(health: Health, metric: str) -> str | None:
    """The last three days against the days before them."""
    # A half-finished day would always look like a drop in steps.
    rows = health.history if metric == "steps" else health.days
    values = [v for d in rows if (v := metric_value(d, metric)) is not None]
    if len(values) < 5:
        return None
    recent, earlier = mean(values[-3:]), mean(values[:-3])
    change = recent - earlier
    if abs(change) < (15 if metric == "bedtime" else 0.05 * abs(earlier)):
        return "steady"
    if metric == "bedtime":
        return "getting later" if change > 0 else "getting earlier"
    return "rising" if change > 0 else "falling"


def workouts_summary(health: Health) -> dict[str, Any]:
    keys = ("name", "type", "start", "minutes", "distance_km", "calories", "avg_hr", "max_hr")
    newest = sorted(health.workouts, key=lambda w: str(w.get("start") or ""), reverse=True)[:8]
    summary: dict[str, Any] = {
        "workouts": [{k: w[k] for k in keys if w.get(k) is not None} for w in newest]
    }
    if not newest:
        summary["missing"] = "No workouts recorded."
    if health.squat_hr:
        bpm = [b for _, b in health.squat_hr]
        summary["last_squat_set"] = {
            "seconds": health.squat_hr[-1][0] - health.squat_hr[0][0],
            "start_bpm": bpm[0],
            "peak_bpm": max(bpm),
            "end_bpm": bpm[-1],
        }
    return summary


def headline(health: Health) -> str:
    """The one fact that costs the pet most of its score."""
    scores = _sub_scores(health)
    if (data_time(health.today) or "12:00") < "12:00":
        scores["activity"] = None  # few steps in the morning mean nothing yet
    lost = {n: (100 - v) * WEIGHTS[n] for n, v in scores.items() if v is not None}
    if not lost:
        return "The watch has no usable data for today."
    worst = max(lost, key=lost.__getitem__)
    if lost[worst] < 3:
        return f"Everything looks good today, the score is {pet(health).score} out of 100."
    if worst == "activity":
        steps, goal = number(health.today, "steps"), number(health.today, "step_goal")
        return f"Only {steps:,.0f} of {goal:,.0f} steps so far today."

    metric = {"sleep": "sleep_hours", "heart": "resting_hr", "stress": "stress_avg"}.get(
        worst, "hrv"
    )
    info = METRICS[metric]
    when = "last night" if worst == "sleep" else "today"
    fact = f"{info.label} {when}: {display(metric, number(health.today, metric))} {info.unit}"
    if (baseline := usual(health, metric)) is not None:
        fact += f", usually {display(metric, baseline)}"
    return fact + "."
