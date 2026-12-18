import json
from pathlib import Path

import pytest

from lumpi import health

REPO = Path(__file__).resolve().parents[2]

DUMMY_ENV = {
    "MAZED_API_KEY": "mzd_dummy",
    "LIVEKIT_URL": "wss://dummy.invalid",
    "LIVEKIT_API_KEY": "APIdummy",
    "LIVEKIT_API_SECRET": "dummy-secret-that-is-at-least-32-bytes-long",
}

OWNER = "owner-0123456789abcdef"
PHONE_ENV = {
    "LUMPI_OWNER_ID": OWNER,
    "LUMPI_PHONE_NUMBER": "+431234567",
    "SIP_ADDRESS": "sip.invalid",
    "SIP_USERNAME": "dummy",
    "SIP_PASSWORD": "dummy",
    "SIP_FROM": "+437654321",
}


@pytest.fixture(autouse=True)
def clean_env(monkeypatch, tmp_path):
    """No test sees a developer's real keys, settings or memory."""
    for name in (
        *DUMMY_ENV,
        *PHONE_ENV,
        "LUMPI_TIMEZONE",
        "MAZED_VOICE",
        "MAX_CALL_MINUTES",
        "MAX_ACTIVE_CALLS",
        "MAX_CALLS_PER_IP",
        "PORT",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("LUMPI_DB", str(tmp_path / "lumpi.db"))
    monkeypatch.setenv("HEALTH_DATA_PATH", str(REPO / "lumpi_demo.json"))


@pytest.fixture
def keys(monkeypatch):
    for name, value in DUMMY_ENV.items():
        monkeypatch.setenv(name, value)
    return DUMMY_ENV


@pytest.fixture
def phone_keys(monkeypatch):
    for name, value in PHONE_ENV.items():
        monkeypatch.setenv(name, value)
    return PHONE_ENV


@pytest.fixture
def payload():
    return json.loads((REPO / "lumpi_demo.json").read_text())


@pytest.fixture
def demo(payload):
    return health.from_payload(payload)


def stored_deal(**changes):
    deal = {
        "id": "a1",
        "metric": "steps",
        "target": 6000,
        "day": "2026-12-17",
        "reward": "Sleep in on Saturday",
        "created_at": "2026-12-17T12:00:00Z",
    }
    return deal | changes
