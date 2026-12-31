"""Test settings: SQLite instead of PostgreSQL + deterministic secret key."""
import os

os.environ.setdefault("BRAUKLAR_SQLITE", "1")
os.environ.setdefault("DJANGO_SECRET_KEY", "test-secret-key-not-for-production")

from .settings import *  # noqa: E402,F401,F403
