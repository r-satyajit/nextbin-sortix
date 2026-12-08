"""Tests for economics formulas, tier splits, immutable disposal snapshots, disputes, and dashboard."""

import math

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from backend.models import AppUser, Bin, DisposalLog, Dispute, WalletTransaction, WasteCategory
from backend.services.economics_service import (
    compute_leaderboard_score,
    compute_purity_rate,
    recalculate_user_tiers,
)
from backend.tests.conftest import login_as


def test_purity_leaderboard_and_five_item_tier_threshold(test_db_session: Session) -> None:
    """Verify purity, ln(n+1) leaderboard math, 5-item threshold, and 10%/20%/70% tier splits."""
    assert compute_purity_rate(0, 0) == 0.0
    assert compute_purity_rate(10, 2) == pytest.approx(0.8)
    expected_score = round(0.8 * math.log(11) * 100.0, 4)
    assert compute_leaderboard_score(0.8, 10) == pytest.approx(expected_score)

    # Clear existing users and add 10 eligible + 1 below-threshold user to verify exact 10% / 20% / rest
    test_db_session.execute(delete(Dispute))
    test_db_session.execute(delete(WalletTransaction))
    test_db_session.execute(delete(DisposalLog))
    test_db_session.execute(delete(AppUser))
    test_db_session.flush()

    for idx in range(1, 11):
        test_db_session.add(
            AppUser(
                user_code=f"T-{idx:02d}",
                full_name=f"Eligible {idx}",
                email=f"t{idx}@campus.edu",
                total_items=20 - idx,
                non_seg_count=0,
            )
        )
    below_threshold = AppUser(
        user_code="T-LOW",
        full_name="Below Threshold",
        email="low@campus.edu",
        total_items=4,
        non_seg_count=0,
    )
    test_db_session.add(below_threshold)
    test_db_session.flush()

    recalculate_user_tiers(test_db_session)
    by_code = {u.user_code: u for u in test_db_session.scalars(select(AppUser)).all()}

    assert by_code["T-LOW"].purity_rate == 1.0
    assert by_code["T-LOW"].tier_name == "STANDARD"
    assert by_code["T-01"].tier_name == "GOLD"
    assert by_code["T-02"].tier_name == "SILVER"
    assert by_code["T-03"].tier_name == "SILVER"
    for idx in range(4, 11):
        assert by_code[f"T-{idx:02d}"].tier_name == "STANDARD"


def test_rate_card_and_tier_validations_and_rbac(client: TestClient) -> None:
    """Verify 422 validation messages and 403 RBAC guards on rates and tier rules."""
    finance_headers = login_as(client, "finance@smartbin.io")

    neg_rate = client.put(
        "/api/v1/economics/rates",
        headers=finance_headers,
        json={"rates": [{"category": "METAL", "rate_per_item_inr": -0.50}]},
    )
    assert neg_rate.status_code == 422
    assert neg_rate.json()["detail"] == "Scrap rate must be ₹0.00 or higher"

    bad_tier = client.put(
        "/api/v1/economics/tiers",
        headers=finance_headers,
        json={
            "tiers": [
                {
                    "tier_name": "GOLD",
                    "rank_percentile_max": 10.0,
                    "min_items": 5,
                    "user_share_pct": 70.0,
                    "maintenance_share_pct": 20.0,
                }
            ]
        },
    )
    assert bad_tier.status_code == 422
    assert bad_tier.json()["detail"] == "User and maintenance shares must total 100%"

    for email in ("field@smartbin.io", "reviewer@smartbin.io"):
        bad_headers = login_as(client, email)
        r1 = client.put(
            "/api/v1/economics/rates",
            headers=bad_headers,
            json={"rates": [{"category": "METAL", "rate_per_item_inr": 2.50}]},
        )
        assert r1.status_code == 403
        assert r1.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role"

        r2 = client.put(
            "/api/v1/economics/tiers",
            headers=bad_headers,
            json={
                "tiers": [
                    {
                        "tier_name": "GOLD",
                        "rank_percentile_max": 10.0,
                        "min_items": 5,
                        "user_share_pct": 70.0,
                        "maintenance_share_pct": 30.0,
                    }
                ]
            },
        )
        assert r2.status_code == 403
        assert r2.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role"


def test_immutable_disposal_snapshot_after_rate_card_change(
    client: TestClient,
    test_db_session: Session,
) -> None:
    """Rate edits apply only to future disposals and never rewrite historical disposal snapshots."""
    admin_headers = login_as(client, "admin@smartbin.io")
    finance_headers = login_as(client, "finance@smartbin.io")

    gold_user = test_db_session.scalar(select(AppUser).where(AppUser.user_code == "USR-0001"))
    assert gold_user is not None
    assert gold_user.tier_name == "GOLD"
    initial_wallet = gold_user.wallet_balance_inr

    drop_resp = client.post(
        "/api/v1/bins/BIN-01/simulate-drop",
        headers=admin_headers,
        json={
            "category": "METAL",
            "fill_delta": 2.0,
            "object_name": "Copper Bracket",
            "confidence": 0.97,
            "app_user_id": gold_user.id,
        },
    )
    assert drop_resp.status_code == 200
    log_id = drop_resp.json()["disposal_log_id"]

    log_before = test_db_session.scalar(select(DisposalLog).where(DisposalLog.id == log_id))
    assert log_before is not None
    assert log_before.applied_rate_inr == pytest.approx(2.00)
    assert log_before.user_share_pct == pytest.approx(70.0)
    assert log_before.user_reward_inr == pytest.approx(1.40)
    assert log_before.maintenance_share_inr == pytest.approx(0.60)

    test_db_session.refresh(gold_user)
    assert gold_user.wallet_balance_inr == pytest.approx(initial_wallet + 1.40)

    # Now update METAL rate from 2.00 to 5.00
    rate_upd = client.put(
        "/api/v1/economics/rates",
        headers=finance_headers,
        json={"rates": [{"category": "METAL", "rate_per_item_inr": 5.00}]},
    )
    assert rate_upd.status_code == 200

    test_db_session.refresh(log_before)
    assert log_before.applied_rate_inr == pytest.approx(2.00)
    assert log_before.user_reward_inr == pytest.approx(1.40)


def test_dispute_approve_reject_and_rbac(
    client: TestClient,
    test_db_session: Session,
) -> None:
    """Approving a dispute recalculates purity/wallet delta; rejecting preserves original values."""
    field_headers = login_as(client, "field@smartbin.io")
    blocked = client.post(
        "/api/v1/disputes/DSP-0001/resolve",
        headers=field_headers,
        json={"decision": "APPROVED"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == "Access denied. Requires SUPER_ADMIN or AI_REVIEWER role"

    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    list_resp = client.get("/api/v1/disputes", headers=reviewer_headers)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 3

    # DSP-0001 is on USR-0002 (SILVER 60/40): NON_SEGREGATABLE (0.00) -> METAL (2.00) => +1.20 INR
    usr2 = test_db_session.scalar(select(AppUser).where(AppUser.user_code == "USR-0002"))
    assert usr2 is not None
    prev_wallet = usr2.wallet_balance_inr
    prev_non_seg = usr2.non_seg_count

    approve_resp = client.post(
        "/api/v1/disputes/DSP-0001/resolve",
        headers=reviewer_headers,
        json={
            "decision": "APPROVED",
            "corrected_category": "METAL",
            "review_notes": "Confirmed clean aluminum foil in snapshot",
        },
    )
    assert approve_resp.status_code == 200
    res_body = approve_resp.json()
    assert res_body["dispute"]["status"] == "APPROVED"
    assert res_body["reward_delta_inr"] == pytest.approx(1.20)

    test_db_session.refresh(usr2)
    assert usr2.non_seg_count == prev_non_seg - 1
    assert usr2.wallet_balance_inr == pytest.approx(prev_wallet + 1.20)
    assert usr2.purity_rate == pytest.approx(1.0)

    adj_tx = test_db_session.scalar(
        select(WalletTransaction).where(
            WalletTransaction.app_user_id == usr2.id,
            WalletTransaction.tx_type == "DISPUTE_ADJUSTMENT",
        )
    )
    assert adj_tx is not None
    assert adj_tx.amount_inr == pytest.approx(1.20)

    # Reject DSP-0002 on USR-0003 -> wallet & log unchanged
    usr3 = test_db_session.scalar(select(AppUser).where(AppUser.user_code == "USR-0003"))
    assert usr3 is not None
    usr3_prev_wallet = usr3.wallet_balance_inr
    reject_resp = client.post(
        "/api/v1/disputes/DSP-0002/resolve",
        headers=reviewer_headers,
        json={"decision": "REJECTED", "review_notes": "Grease residue visible on liner"},
    )
    assert reject_resp.status_code == 200
    assert reject_resp.json()["dispute"]["status"] == "REJECTED"
    assert reject_resp.json()["reward_delta_inr"] == 0.0

    test_db_session.refresh(usr3)
    assert usr3.wallet_balance_inr == pytest.approx(usr3_prev_wallet)


def test_dashboard_summary_and_economics_endpoints(client: TestClient) -> None:
    """Verify dashboard summary, economics overview, and leaderboard endpoints."""
    headers = login_as(client, "finance@smartbin.io")

    dash = client.get("/api/v1/dashboard/summary", headers=headers)
    assert dash.status_code == 200
    d_body = dash.json()
    assert d_body["fleet"]["total_bins"] == 1
    assert d_body["fleet"]["active_bins"] == 1
    assert d_body["primary_bin"]["bin_code"] == "BIN-01"
    assert d_body["total_disposals"] == 12
    assert d_body["pending_disputes_count"] == 3
    assert len(d_body["recent_audit_logs"]) >= 8

    overview = client.get("/api/v1/economics/overview", headers=headers)
    assert overview.status_code == 200
    o_body = overview.json()
    assert len(o_body["rate_cards"]) == 4
    assert len(o_body["tier_rules"]) == 3
    assert o_body["total_disposals"] == 12

    lb = client.get("/api/v1/economics/leaderboard", headers=headers)
    assert lb.status_code == 200
    entries = lb.json()
    assert len(entries) == 6
    assert entries[0]["rank"] == 1
    assert entries[0]["leaderboard_score"] >= entries[1]["leaderboard_score"]


def test_dispute_list_rbac_and_enriched_fields(client: TestClient) -> None:
    """GET /api/v1/disputes enforces SUPER_ADMIN/AI_REVIEWER RBAC and returns inspector metadata."""
    for email in ("field@smartbin.io", "finance@smartbin.io"):
        bad_headers = login_as(client, email)
        resp = client.get("/api/v1/disputes", headers=bad_headers)
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or AI_REVIEWER role"

    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    ok_resp = client.get("/api/v1/disputes", headers=reviewer_headers)
    assert ok_resp.status_code == 200
    rows = ok_resp.json()
    assert len(rows) == 3
    first = rows[0]
    assert first["bin_code"] == "BIN-01"
    assert isinstance(first["confidence"], float)
    assert first["adapter_mode"] is not None
    assert first["user_purity_rate"] is not None

    # Resolve one and confirm status=REVIEWED filter works
    res = client.post(
        "/api/v1/disputes/DSP-0001/resolve",
        headers=reviewer_headers,
        json={"decision": "REJECTED", "review_notes": "Valid AI match"},
    )
    assert res.status_code == 200
    reviewed = client.get("/api/v1/disputes?status=REVIEWED", headers=reviewer_headers)
    assert reviewed.status_code == 200
    assert len(reviewed.json()) == 1
    assert reviewed.json()[0]["reviewer_code"] == "EMP-0003"


def test_economics_overview_rbac_splits_and_ledger_aggregates(client: TestClient) -> None:
    """Economics overview & revenue splits enforce RBAC, 100% sum validation, and KPI identity."""
    for email in ("field@smartbin.io", "reviewer@smartbin.io"):
        bad_headers = login_as(client, email)
        ov_resp = client.get("/api/v1/economics/overview", headers=bad_headers)
        assert ov_resp.status_code == 403
        assert ov_resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role"

        split_resp = client.put(
            "/api/v1/economics/splits",
            headers=bad_headers,
            json={
                "user_payout_pct": 60.0,
                "leaderboard_bonus_pct": 15.0,
                "maintenance_reserve_pct": 25.0,
            },
        )
        assert split_resp.status_code == 403
        assert split_resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role"

    finance_headers = login_as(client, "finance@smartbin.io")
    bad_split = client.put(
        "/api/v1/economics/splits",
        headers=finance_headers,
        json={
            "user_payout_pct": 60.0,
            "leaderboard_bonus_pct": 20.0,
            "maintenance_reserve_pct": 10.0,
        },
    )
    assert bad_split.status_code == 422
    assert bad_split.json()["detail"] == "User payout, leaderboard bonus, and maintenance shares must total 100%"

    ok_split = client.put(
        "/api/v1/economics/splits",
        headers=finance_headers,
        json={
            "user_payout_pct": 65.0,
            "leaderboard_bonus_pct": 10.0,
            "maintenance_reserve_pct": 25.0,
        },
    )
    assert ok_split.status_code == 200
    assert ok_split.json()["leaderboard_bonus_pct"] == pytest.approx(10.0)

    ov_ok = client.get("/api/v1/economics/overview", headers=finance_headers)
    assert ov_ok.status_code == 200
    body = ov_ok.json()
    assert body["revenue_split"]["user_payout_pct"] == pytest.approx(65.0)
    assert len(body["category_breakdown"]) == 4
    assert len(body["disposal_ledger"]) == 12
    assert body["total_scrap_value_inr"] == pytest.approx(
        body["total_user_payout_inr"]
        + body["leaderboard_bonus_pool_inr"]
        + body["maintenance_reserve_inr"]
    )
