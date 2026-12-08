"""Operational dashboard KPI aggregation service."""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models.bin import Bin
from backend.models.economics import AppUser, DisposalLog, Dispute
from backend.models.employee import AuditLog
from backend.models.enums import BinState


def get_dashboard_summary(db: Session) -> dict:
    """Aggregate fleet status, BIN-01 telemetry, disposals, payouts, disputes, and audit trail."""
    bins = list(db.scalars(select(Bin).order_by(Bin.bin_code.asc())).all())
    fleet_counts = {
        "total_bins": len(bins),
        "active_bins": sum(1 for b in bins if b.state == BinState.ACTIVE),
        "full_shutdown_bins": sum(1 for b in bins if b.state == BinState.FULL_SHUTDOWN),
        "manually_off_bins": sum(1 for b in bins if b.state == BinState.MANUALLY_OFF),
        "service_unlocked_bins": sum(1 for b in bins if b.state == BinState.SERVICE_UNLOCKED),
    }

    primary_bin = next((b for b in bins if b.bin_code == "BIN-01"), bins[0] if bins else None)
    total_disposals = int(db.scalar(select(func.count()).select_from(DisposalLog)) or 0)
    pending_disputes_count = int(
        db.scalar(select(func.count()).select_from(Dispute).where(Dispute.status == "PENDING")) or 0
    )
    avg_purity = db.scalar(
        select(func.coalesce(func.avg(AppUser.purity_rate), 0.0)).where(AppUser.total_items > 0)
    )
    total_user_payout = db.scalar(select(func.coalesce(func.sum(DisposalLog.user_reward_inr), 0.0))) or 0.0
    total_maint_pool = (
        db.scalar(select(func.coalesce(func.sum(DisposalLog.maintenance_share_inr), 0.0))) or 0.0
    )

    recent_audits = list(
        db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(10)).all()
    )

    return {
        "fleet": fleet_counts,
        "primary_bin": primary_bin,
        "total_disposals": total_disposals,
        "average_purity_rate": round(float(avg_purity or 0.0), 6),
        "pending_disputes_count": pending_disputes_count,
        "total_user_payout_inr": round(float(total_user_payout), 4),
        "total_maintenance_pool_inr": round(float(total_maint_pool), 4),
        "recent_audit_logs": recent_audits,
    }
