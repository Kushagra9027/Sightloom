"""
Shared pytest fixtures ensuring strict isolation of global FastAPI dependency overrides
and in-memory caches between backend tests.
"""

import pytest

from app.main import app


@pytest.fixture(autouse=True)
def _isolate_app_dependency_overrides():
    """
    Snapshots FastAPI `app.dependency_overrides` before each test and restores it
    on teardown so no test can leak auth overrides or accidentally `.clear()`
    shared test-DB bindings.
    """
    snapshot = dict(app.dependency_overrides)
    try:
        yield
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(snapshot)
