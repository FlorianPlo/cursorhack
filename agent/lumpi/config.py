"""Names shared by the api and the worker, and settings read from the environment."""

import os
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]

AGENT_NAME = "lumpi"
ROOM_PREFIX = "lumpi-"
REQUIRED_KEYS = ("MAZED_API_KEY", "LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET")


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
    minutes = positive("MAX_CALL_MINUTES", "10")
    return int(minutes) if minutes.is_integer() else minutes


def missing_keys() -> list[str]:
    return [key for key in REQUIRED_KEYS if not env(key, "")]


def voice_configured() -> bool:
    return not missing_keys()
