"""AI classification dispute listing, review, and reward/purity recalculation."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from backend.models.economics import AppUser, DisposalLog, Dispute, RateCard, WalletTransaction
from backend.models.employee import Employee
from backend.models.enums import WasteCategory
from backend.services.audit_service import record_audit_log
from backend.services.economics_service import recalculate_user_tiers


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def list_disputes(db: Session, *, status_filter: str | None = None) -> list[Dispute]:
    """Return disputes optionally filtered by status, ordered with PENDING first."""
    stmt = (
        select(Dispute)
        .options(joinedload(Dispute.app_user), joinedload(Dispute.disposal_log))
        .order_by(Dispute.id.asc())
    )
    if status_filter:
        stmt = stmt.where(Dispute.status == status_filter.strip().upper())
    return list(db.scalars(stmt).all())


def _get_dispute_or_404(db: Session, dispute_id: str) -> Dispute:
    """Resolve a dispute by integer id or dispute_code (e.g. DSP-0001)."""
    stmt = select(Dispute).options(
        joinedload(Dispute.app_user),
        joinedload(Dispute.disposal_log),
    )
    if dispute_id.isdigit():
        dispute = db.scalar(stmt.where(Dispute.id == int(dispute_id)))
    else:
        dispute = db.scalar(stmt.where(Dispute.dispute_code == dispute_id))
    if dispute is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Dispute {dispute_id} not found",
        )
    return dispute


def resolve_dispute(
    db: Session,
    *,
    dispute_id: str,
    decision: str,
    corrected_category: WasteCategory | None,
    review_notes: str | None,
    actor: Employee,
) -> tuple[Dispute, float, list[tuple[str, dict]]]:
    """Approve or reject a pending dispute and recalculate rewards/purity on approval."""
    dispute = _get_dispute_or_404(db, dispute_id)
    if dispute.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Dispute {dispute.dispute_code} is already {dispute.status}",
        )

    normalized_decision = decision.strip().upper()
    if normalized_decision not in ("APPROVED", "REJECTED"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Decision must be APPROVED or REJECTED",
        )

    delta_inr = 0.0
    events: list[tuple[str, dict]] = []

    if normalized_decision == "APPROVED":
        log: DisposalLog = dispute.disposal_log
        app_user: AppUser = dispute.app_user
        old_category = log.category
        new_category = corrected_category or dispute.claimed_category

        rate_card = db.scalar(select(RateCard).where(RateCard.category == new_category))
        new_rate = rate_card.rate_per_item_inr if rate_card else 0.0

        new_user_reward = round(new_rate * (log.user_share_pct / 100.0), 4)
        new_maint_share = round(new_rate * (log.maintenance_share_pct / 100.0), 4)
        delta_inr = round(new_user_reward - log.user_reward_inr, 4)

        log.category = new_category
        log.applied_rate_inr = new_rate
        log.user_reward_inr = new_user_reward
        log.maintenance_share_inr = new_maint_share

        if old_category == WasteCategory.NON_SEGREGATABLE and new_category != WasteCategory.NON_SEGREGATABLE:
            app_user.non_seg_count = max(0, app_user.non_seg_count - 1)
        elif old_category != WasteCategory.NON_SEGREGATABLE and new_category == WasteCategory.NON_SEGREGATABLE:
            app_user.non_seg_count += 1

        if delta_inr != 0.0:
            app_user.wallet_balance_inr = round(app_user.wallet_balance_inr + delta_inr, 4)
            db.add(
                WalletTransaction(
                    app_user_id=app_user.id,
                    disposal_log_id=log.id,
                    dispute_id=dispute.id,
                    tx_type="DISPUTE_ADJUSTMENT",
                    amount_inr=delta_inr,
                    balance_after_inr=app_user.wallet_balance_inr,
                    description=(
                        f"Dispute {dispute.dispute_code} approved: "
                        f"{old_category.value} -> {new_category.value}"
                    ),
                )
            )

        recalculate_user_tiers(db)

        dispute.status = "APPROVED"
        dispute.claimed_category = new_category
        dispute.reviewer_employee_id = actor.id
        dispute.review_notes = review_notes
        dispute.resolved_at = _utcnow()

        record_audit_log(
            db,
            actor=actor,
            action="DISPUTE_APPROVED",
            target_type="dispute",
            target_id=dispute.dispute_code,
            details={
                "old_category": old_category.value,
                "new_category": new_category.value,
                "delta_inr": delta_inr,
                "user_code": app_user.user_code,
            },
        )
        events.append(
            (
                "dispute.updated",
                {
                    "dispute_code": dispute.dispute_code,
                    "status": dispute.status,
                    "new_category": new_category.value,
                    "delta_inr": delta_inr,
                },
            )
        )
        events.append(
            (
                "economics.updated",
                {
                    "reason": "DISPUTE_APPROVED",
                    "user_code": app_user.user_code,
                    "wallet_balance_inr": app_user.wallet_balance_inr,
                    "purity_rate": app_user.purity_rate,
                },
            )
        )
    else:
        dispute.status = "REJECTED"
        dispute.reviewer_employee_id = actor.id
        dispute.review_notes = review_notes
        dispute.resolved_at = _utcnow()

        record_audit_log(
            db,
            actor=actor,
            action="DISPUTE_REJECTED",
            target_type="dispute",
            target_id=dispute.dispute_code,
            details={"review_notes": review_notes or ""},
        )
        events.append(
            (
                "dispute.updated",
                {
                    "dispute_code": dispute.dispute_code,
                    "status": dispute.status,
                },
            )
        )

    db.commit()
    db.refresh(dispute)
    return dispute, delta_inr, events
