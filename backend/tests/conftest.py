"""Shared pytest fixtures isolating each test with a temporary SQLite database."""

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

import backend.main as main_module
from backend.database import Base, create_db_engine, get_db


@pytest.fixture()
def test_db_session(tmp_path, monkeypatch) -> Generator[Session, None, None]:
    """Create an isolated temporary SQLite DB, initialize tables, and seed fixtures."""
    db_file = tmp_path / "test_smartbin.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=test_engine,
        expire_on_commit=False,
    )

    import backend.models  # noqa: F401
    from backend.seed import seed_database

    Base.metadata.create_all(bind=test_engine)

    # Patch main module DB hooks so FastAPI lifespan uses the isolated test DB
    monkeypatch.setattr(main_module, "init_db", lambda: Base.metadata.create_all(bind=test_engine))
    monkeypatch.setattr(main_module, "SessionLocal", TestingSessionLocal)

    # Reset vision registry state between tests if present
    try:
        from backend.services.vision_service import vision_registry

        vision_registry.reset()
    except ImportError:
        pass

    with TestingSessionLocal() as session:
        seed_database(session)

    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        test_engine.dispose()


@pytest.fixture()
def client(test_db_session: Session) -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient wired to the isolated temporary SQLite database."""
    app = main_module.create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        try:
            yield test_db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def login_as(client: TestClient, email: str, password: str = "Admin@123") -> dict[str, str]:
    """Helper to sign in as a seeded employee and return Authorization headers."""
    response = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
