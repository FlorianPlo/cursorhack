"""Pull the last 7 days from Garmin Connect into lumpi_health.json.

  .venv/bin/python garmin_pull.py          one pull (asks for your login the first time)
  .venv/bin/python garmin_pull.py --watch  then refresh today every 5 minutes
  .venv/bin/python garmin_pull.py --demo   no login: writes a synthetic week to lumpi_demo.json
"""
import argparse
import getpass
import json
import os
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "lumpi_health.json"
DEMO_OUT = HERE / "lumpi_demo.json"
TOKENS = Path("~/.garminconnect").expanduser()
MOVED_STEPS = 50  # steps in a 15-minute block that count as "you got up"


def hours(seconds):
    return None if seconds is None else round(seconds / 3600, 1)


def found(d):
    """Keep only what Garmin actually returned."""
    return {k: v for k, v in d.items() if v is not None}


def valid(n):
    """Garmin uses negative numbers for 'not measured'."""
    return n if n is not None and n >= 0 else None


def local(ms):
    """Epoch ms -> local time. Garmin's own *Local fields can be shifted, so use GMT."""
    return None if ms is None else datetime.fromtimestamp(ms / 1000).astimezone()


def parse_gmt(s):
    return datetime.fromisoformat(s.rstrip("Z")).replace(tzinfo=timezone.utc)


def minutes_since_moved(blocks, until=None):
    """Return (minutes sitting still, time the data ends), as of the last sync."""
    now = until or datetime.now(timezone.utc)
    blocks = sorted((b for b in blocks or [] if b.get("startGMT") and parse_gmt(b["startGMT"]) < now),
                    key=lambda b: b["startGMT"])
    if not blocks:
        return None, None
    end = min(parse_gmt(blocks[-1]["endGMT"]), now)
    moved = [b for b in blocks if (b.get("steps") or 0) >= MOVED_STEPS]
    since = parse_gmt(moved[-1]["endGMT"]) if moved else parse_gmt(blocks[0]["startGMT"])
    return max(0, round((end - since).total_seconds() / 60)), end.astimezone().isoformat(timespec="minutes")


def build_day(day, summary, sleep, hrv):
    summary, dto = summary or {}, (sleep or {}).get("dailySleepDTO") or {}
    start, end = local(dto.get("sleepStartTimestampGMT")), local(dto.get("sleepEndTimestampGMT"))
    return found({
        "date": day,
        "source": "garmin",
        "sleep_hours": hours(dto.get("sleepTimeSeconds")),
        "bedtime": start and start.strftime("%H:%M"),
        "wake_time": end and end.strftime("%H:%M"),
        "past_midnight": None if start is None else start.date().isoformat() == day,
        "steps": summary.get("totalSteps"),
        "step_goal": summary.get("dailyStepGoal"),
        "resting_hr": summary.get("restingHeartRate"),
        "max_hr": summary.get("maxHeartRate"),
        "stress_avg": valid(summary.get("averageStressLevel")),
        "body_battery": summary.get("bodyBatteryMostRecentValue"),
        "body_battery_high": summary.get("bodyBatteryHighestValue"),
        "body_battery_low": summary.get("bodyBatteryLowestValue"),
        "hrv": ((hrv or {}).get("hrvSummary") or {}).get("lastNightAvg"),
    })


def build_workout(a):
    return found({
        "name": a.get("activityName"),
        "type": (a.get("activityType") or {}).get("typeKey"),
        "start": a.get("startTimeLocal"),
        "minutes": round((a.get("duration") or 0) / 60),
        "distance_km": round((a.get("distance") or 0) / 1000, 2),
        "calories": a.get("calories"),
        "avg_hr": a.get("averageHR"),
        "max_hr": a.get("maxHR"),
    })


def write(data, path=OUT):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False))
    os.replace(tmp, path)  # the web app never sees a half-written file


def login():
    from garminconnect import (Garmin, GarminConnectAuthenticationError,
                               GarminConnectTooManyRequestsError)
    try:
        if TOKENS.exists():
            try:
                api = Garmin()
                api.login(str(TOKENS))
                return api
            except GarminConnectAuthenticationError:
                print("Saved token no longer works, logging in again.")
        email = input("Garmin email: ").strip()
        api = Garmin(email, getpass.getpass("Garmin password (hidden): "),
                     prompt_mfa=lambda: input("Code Garmin sent you: ").strip())
        api.login(str(TOKENS))
        return api
    except GarminConnectTooManyRequestsError:
        sys.exit("Garmin is blocking logins right now (429). Don't retry in a loop: wait, or try once "
                 "from a phone hotspot. Meanwhile use lumpi_demo.json")
    except GarminConnectAuthenticationError as e:
        sys.exit(f"Login rejected: {e}")


def optional(label, fn, *args):
    """One missing metric must not lose the rest of the pull."""
    from garminconnect import (GarminConnectAuthenticationError,
                               GarminConnectTooManyRequestsError)
    try:
        return fn(*args)
    except (GarminConnectAuthenticationError, GarminConnectTooManyRequestsError):
        raise
    except Exception as e:
        print(f"  no {label}: {type(e).__name__}: {e}")
        return None


def pull_day(api, day):
    return build_day(day,
                     optional(f"summary {day}", api.get_user_summary, day),
                     optional(f"sleep {day}", api.get_sleep_data, day),
                     optional(f"HRV {day}", api.get_hrv_data, day))


def pull(api, previous=None):
    today = date.today()
    wanted = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    have = {d["date"]: d for d in (previous or {}).get("days", [])}
    days = [have[d] if d in have and d != wanted[-1] else pull_day(api, d) for d in wanted]
    still, until = minutes_since_moved(optional("step blocks", api.get_steps_data, wanted[-1]))
    activities = optional("workouts", api.get_activities_by_date, wanted[0], wanted[-1]) or []
    return {
        "source": "garmin",
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "today": found({**days[-1], "minutes_since_moved": still, "data_until": until}),
        "days": days,
        "workouts": [build_workout(a) for a in activities],
    }


def demo():
    """A synthetic week: short late nights, training days next to lazy ones, today the worst."""
    keys = ("sleep_hours", "bedtime", "wake_time", "steps", "step_goal", "resting_hr", "max_hr", "stress_avg",
            "body_battery", "body_battery_high", "body_battery_low", "hrv")
    rows = [
        (6.8, "00:40", "07:45", 9240, 8500, 53, 168, 29, 34, 78, 22, 55),
        (5.4, "02:05", "07:40", 3310, 8650, 55, 124, 33, 30, 61, 18, 51),
        (7.6, "01:15", "09:05", 15480, 8100, 50, 171, 27, 26, 88, 21, 57),
        (6.0, "01:50", "08:05", 4120, 9600, 52, 166, 32, 35, 70, 20, 50),
        (4.9, "02:45", "07:50", 2870, 9050, 55, 119, 37, 19, 52, 12, 45),
        (4.6, "03:05", "07:50", 12260, 8430, 56, 173, 40, 8, 47, 6, 41),
        (4.1, "02:50", "07:05", 1040, 8820, 59, 112, 46, 17, 31, 9, 34),
    ]
    dates = [(date.today() - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    days = [{"date": d, "source": "synthetic", **dict(zip(keys, row)), "past_midnight": True}
            for d, row in zip(dates, rows)]
    workouts = [dict(zip(("name", "type", "start", "minutes", "distance_km", "calories", "avg_hr", "max_hr"), w)) for w in [
        ("Evening run", "running", f"{dates[5]} 20:20:00", 41, 7.2, 498, 154, 173),
        ("Indoor ride", "indoor_cycling", f"{dates[3]} 19:00:00", 40, 18.3, 420, 143, 166),
        ("Long run", "running", f"{dates[2]} 10:30:00", 51, 9.1, 634, 156, 171),
        ("Easy run", "running", f"{dates[0]} 18:10:00", 36, 6.4, 447, 149, 168),
    ]]
    # One reading per second: 10 s rest, 35 s of squats (70 -> 120), 30 s recovery.
    squats = ([70, 71, 70, 69, 70, 71, 71, 70, 70, 70]
              + [round(70 + 50 * ((i + 1) / 35) ** 0.8) for i in range(35)]
              + [round(120 - 24 * ((i + 1) / 30) ** 0.9) for i in range(30)])
    now = datetime.now().astimezone().replace(hour=14, minute=30, second=0, microsecond=0).isoformat(timespec="minutes")
    return {"source": "synthetic", "generated_at": now,
            "today": {**days[-1], "minutes_since_moved": 360, "data_until": now},
            "days": days, "workouts": workouts,
            "squat_hr": [[t, bpm] for t, bpm in enumerate(squats)]}


def show(data, path=OUT):
    for d in data["days"]:
        print(f"  {d['date']}  sleep {d.get('sleep_hours', '-')}h from {d.get('bedtime', '-')}  steps {d.get('steps', '-')}"
              f"  resting HR {d.get('resting_hr', '-')}  battery {d.get('body_battery', '-')}")
    print(f"  still for {data['today'].get('minutes_since_moved', '-')} min, {len(data['workouts'])} workouts -> {path.name} ({data['source']})")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--watch", action="store_true", help="refresh today every 5 minutes")
    p.add_argument("--demo", action="store_true", help="synthetic week, no login")
    args = p.parse_args()
    if args.demo:
        data = demo()
        write(data, DEMO_OUT)
        return show(data, DEMO_OUT)

    api = login()
    device = optional("watch name", api.get_device_last_used) or {}
    print("Logged in. Watch:", device.get("lastUsedDeviceName", "unknown"))
    data = pull(api)
    if all("steps" not in d and "sleep_hours" not in d for d in data["days"]):
        sys.exit("Garmin returned no steps or sleep, so I left the existing file alone.")
    write(data)
    show(data)
    while args.watch:
        time.sleep(300)
        try:
            data = pull(api, data)
            write(data)
            print(datetime.now().strftime("%H:%M"), "steps", data["today"].get("steps"),
                  "still", data["today"].get("minutes_since_moved"), "min")
        except Exception as e:  # keep the last good file and try again in 5 minutes
            print(datetime.now().strftime("%H:%M"), "refresh failed:", e)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print()
