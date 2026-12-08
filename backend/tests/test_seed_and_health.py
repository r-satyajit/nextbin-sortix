"""Tests for startup seeding idempotency and health check endpoint."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import (
    AppUser,
    AuditLog,
    Bin,
    DisposalLog,
    Dispute,
    Employee,
    RateCard,
    TierRule,
    WasteCategory,
)
from backend.seed import seed_database


def test_initial_seed_counts_and_fixtures(test_db_session: Session) -> None:
    """Verify initial seed creates all expected demo records accurately."""
    assert test_db_session.scalar(select(func.count()).select_from(Employee)) == 4
    assert test_db_session.scalar(select(func.count()).select_from(Bin)) == 1
    assert test_db_session.scalar(select(func.count()).select_from(RateCard)) == 4
    assert test_db_session.scalar(select(func.count()).select_from(TierRule)) == 3
    assert test_db_session.scalar(select(func.count()).select_from(AppUser)) == 6
    assert test_db_session.scalar(select(func.count()).select_from(DisposalLog)) == 12
    assert test_db_session.scalar(select(func.count()).select_from(Dispute)) == 3
    assert test_db_session.scalar(select(func.count()).select_from(AuditLog)) == 8

    bin_01 = test_db_session.scalar(select(Bin).where(Bin.bin_code == "BIN-01"))
    assert bin_01 is not None
    assert bin_01.location == "Academic Block — Main Lobby"
    assert bin_01.zone == "Zone A"
    assert bin_01.capacity_liters == 15.0
    assert bin_01.fill_biodegradable == 32.0
    assert bin_01.fill_non_biodegradable == 64.0
    assert bin_01.fill_metal == 82.0
    assert bin_01.fill_non_segregatable == 18.0
    assert len(bin_01.device_key_hash) == 64

    disputes = list(test_db_session.scalars(select(Dispute)).all())
    assert all(d.status == "PENDING" for d in disputes)
    assert all("<svg" in d.snapshot_svg and len(d.bbox_json) == 4 for d in disputes)


def test_seed_is_idempotent_and_preserves_modifications(test_db_session: Session) -> None:
    """Verify repeated seed runs do not duplicate rows or overwrite modified records."""
    bin_01 = test_db_session.scalar(select(Bin).where(Bin.bin_code == "BIN-01"))
    assert bin_01 is not None
    bin_01.fill_metal = 95.0

    metal_rate = test_db_session.scalar(select(RateCard).where(RateCard.category == WasteCategory.METAL))
    assert metal_rate is not None
    metal_rate.rate_per_item_inr = 3.50

    first_dispute = test_db_session.scalar(select(Dispute).where(Dispute.dispute_code == "DSP-0001"))
    assert first_dispute is not None
    first_dispute.status = "REJECTED"
    test_db_session.commit()

    second_counts = seed_database(test_db_session)
    assert all(v == 0 for v in second_counts.values())

    assert test_db_session.scalar(select(func.count()).select_from(Employee)) == 4
    assert test_db_session.scalar(select(func.count()).select_from(DisposalLog)) == 12
    assert test_db_session.scalar(select(func.count()).select_from(Dispute)) == 3
    assert test_db_session.scalar(select(func.count()).select_from(AuditLog)) == 8

    test_db_session.refresh(bin_01)
    test_db_session.refresh(metal_rate)
    test_db_session.refresh(first_dispute)
    assert bin_01.fill_metal == 95.0
    assert metal_rate.rate_per_item_inr == 3.50
    assert first_dispute.status == "REJECTED"


def test_health_endpoint(client) -> None:
    """Verify GET /api/v1/health returns readiness and active adapters."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["database"] == "ok"
    assert data["hardware_adapter"] == "simulator"
    assert data["vision_provider"] == "mock"
