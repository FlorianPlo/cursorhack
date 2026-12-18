"""Names shared by the api and the worker, and settings read from the environment."""

import hmac
import os
import re
from pathlib import Path
from zoneinfo import ZoneInfo

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]

AGENT_NAME = "lumpi"
ROOM_PREFIX = "lumpi-"
REQUIRED_KEYS = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")
PHONE_KEYS = ("SIP_ADDRESS", "SIP_USERNAME", "SIP_PASSWORD")
PHONE_NUMBERS = ("SIP_FROM", "LUMPI_PHONE_NUMBER")
PERSON_PATTERN = re.compile(r"[A-Za-z0-9_-]{16,64}")
E164 = re.compile(r"\+[1-9][0-9]{6,14}")


def load_env() -> None:
    """Local development only: in a container the variables are already set."""
    load_dotenv(REPO_ROOT / ".env", override=False)


def env(name: str, default: str) -> str:
    """Compose passes `NAME=` through as an empty string; treat it as unset."""
    return os.environ.get(name, "").strip() or default


def positive(name: str, default: str) -> float:
    value = float(env(name, default))
    if not 0 < value < float("inf"):
        raise ValueError(f"{name} must be a positive number")
    return value


def max_call_minutes() -> float:
    minutes = positive("MAX_CALL_MINUTES", "5")
    return int(minutes) if minutes.is_integer() else minutes


def missing_keys() -> list[str]:
    return [key for key in REQUIRED_KEYS if not env(key, "")]


def voice_configured() -> bool:
    return not missing_keys()


def owner_id() -> str | None:
    """The one person Lumpi may phone. An id too short to be secret counts as not set."""
    owner = env("LUMPI_OWNER_ID", "")
    return owner if PERSON_PATTERN.fullmatch(owner) else None


def is_owner(person: str | None) -> bool:
    owner = owner_id()
    if owner is None or person is None:
        return False
    return hmac.compare_digest(person.encode(), owner.encode())


def phone_configured() -> bool:
    return all(env(key, "") for key in PHONE_KEYS) and all(
        E164.fullmatch(env(key, "")) for key in PHONE_NUMBERS
    )


def timezone() -> ZoneInfo:
    return ZoneInfo(env("LUMPI_TIMEZONE", "Europe/Vienna"))
