import json

import pytest
from conftest import REPO

from lumpi import health as h
from lumpi.deals import deal_status, parse_deal

CASES = json.loads((REPO / "shared" / "parity.json").read_text())["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_parity_with_the_frontend(case):
    data = h.from_payload(case["data"])
    pet = h.pet(data)
    actual = {"score": pet.score, "state": pet.state, "sub_scores": pet.sub_scores}
    assert actual == case["expected"]
    for item in case.get("deals", []):
        assert deal_status(parse_deal(item["deal"]), data) == item["status"], item["deal"]


def test_round_half_up_like_javascript():
    assert [h.round_half_up(v) for v in (0.5, 1.5, 2.5, -0.5, 84.5)] == [1, 2, 3, 0, 85]


def test_missing_metrics_hand_their_weight_to_the_others(payload):
    payload["today"] |= {"sleep_hours": 8, "stress_avg": None}
    for key in ("hrv", "resting_hr", "steps"):
        del payload["today"][key]
    pet = h.pet(h.from_payload(payload))
    assert pet.score == 100
    assert pet.sub_scores == {"sleep": 100, "activity": None, "heart": None, "stress": None}


@pytest.mark.parametrize(
    "broken",
    [
        {},
        {"today": None, "days": None, "workouts": None},
        {"today": {"date": "2026-12-18"}, "days": [], "workouts": []},
        {
            "today": {"date": "2026-12-18", "steps": "many", "bedtime": "late", "hrv": True},
            "days": [None, {"date": "nope"}, {"date": "2026-12-17", "sleep_hours": None}],
            "workouts": [{}, {"start": None, "minutes": "x"}],
            "squat_hr": [[0], [1, None]],
        },
    ],
)
def test_thin_data_never_crashes_and_says_what_is_missing(broken):
    data = h.from_payload(broken)
    assert h.pet(data).score is None
    overview = h.overview(data)
    assert len(overview["not_measured_today"]) == len(h.METRICS)
    assert overview["most_important"] == "The watch has no usable data for today."
    for metric in h.METRICS:
        assert "no" in h.metric_summary(data, metric)["missing"]
    assert "last_squat_set" not in h.workouts_summary(data)
    json.dumps(overview, allow_nan=False)


def test_metric_summary_uses_the_personal_baseline(demo):
    sleep = h.metric_summary(demo, "sleep_hours")
    assert (sleep["today"], sleep["usual"], sleep["trend"]) == (4.1, 5.9, "falling")

    bedtime = h.metric_summary(demo, "bedtime")
    assert (bedtime["today"], bedtime["earliest"], bedtime["latest"]) == ("02:50", "00:40", "03:05")
    assert bedtime["trend"] == "getting later"


def test_bedtimes_average_across_midnight(payload):
    for day, bedtime in zip(payload["days"], ["23:00", "01:00"] * 3, strict=False):
        day["bedtime"] = bedtime
    assert h.metric_summary(h.from_payload(payload), "bedtime")["usual"] == "00:00"


def test_headline_is_the_biggest_loss_and_true(payload):
    assert h.headline(h.from_payload(payload)) == "sleep last night: 4.1 hours, usually 5.9."
    payload["today"]["sleep_hours"] = 8
    assert h.headline(h.from_payload(payload)) == "Only 1,040 of 8,820 steps so far today."
    payload["today"]["data_until"] = "2026-12-18T08:00+01:00"
    assert h.headline(h.from_payload(payload)).startswith("resting heart rate today: 59 bpm")


def test_tool_results_stay_small(demo):
    for result in (h.overview(demo), h.metric_summary(demo, "steps"), h.workouts_summary(demo)):
        assert len(json.dumps(result)) < 2500
