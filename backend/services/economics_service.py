"""Economics engine: purity, leaderboard scoring, tier splits, rate cards, and wallet ledger."""

import math
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from backend.models.bin import Bin
from backend.models.economics import (
    AppUser,
    DisposalLog,
    Dispute,
    RateCard,
    RevenueSplitConfig,
    TierRule,
    WalletTransaction,
)
from backend.models.employee import Employee
from backend.models.enums import WasteCategory
from backend.seed import build_bbox_svg
from backend.services.audit_service import record_audit_log


def compute_purity_rate(total_items: int, non_seg_count: int) -> float:
    """Compute (total_items - non_seg_count) / total_items, returning 0.0 when total_items == 0."""
    if total_items <= 0:
        return 0.0
    clean_items = max(0, total_items - non_seg_count)
    return round(clean_items / total_items, 6)


def compute_leaderboard_score(purity_rate: float, total_items: int) -> float:
    """Compute purity_rate * ln(total_items + 1) * 100."""
    if total_items <= 0:
        return 0.0
    return round(purity_rate * math.log(total_items + 1) * 100.0, 4)


def recalculate_user_tiers(db: Session) -> list[AppUser]:
    """Recompute purity, leaderboard score, and GOLD/SILVER/STANDARD tiers across all app_users."""
    users = list(db.scalars(select(AppUser)).all())
    tier_rules = {
        rule.tier_name: rule
        for rule in db.scalars(select(TierRule)).all()
    }
    gold_rule = tier_rules.get("GOLD")
    silver_rule = tier_rules.get("SILVER")

    gold_pct = gold_rule.rank_percentile_max if gold_rule else 10.0
    silver_pct = silver_rule.rank_percentile_max if silver_rule else 30.0
    gold_min_items = gold_rule.min_items if gold_rule else 5
    silver_min_items = silver_rule.min_items if silver_rule else 5
    min_eligible_items = max(gold_min_items, silver_min_items)

    eligible: list[AppUser] = []
    for user in users:
        user.purity_rate = compute_purity_rate(user.total_items, user.non_seg_count)
        user.leaderboard_score = compute_leaderboard_score(user.purity_rate, user.total_items)
        if user.total_items < min_eligible_items:
            user.tier_name = "STANDARD"
        else:
            eligible.append(user)

    eligible.sort(key=lambda u: (-u.leaderboard_score, -u.total_items, u.id))
    eligible_count = len(eligible)
    if eligible_count > 0:
        gold_cutoff = max(1, math.ceil(eligible_count * (gold_pct / 100.0)))
        silver_cutoff = max(gold_cutoff, math.ceil(eligible_count * (silver_pct / 100.0)))
        for idx, user in enumerate(eligible):
            if idx < gold_cutoff:
                user.tier_name = "GOLD"
            elif idx < silver_cutoff:
                user.tier_name = "SILVER"
            else:
                user.tier_name = "STANDARD"

    db.flush()
    return users


def get_rate_map(db: Session) -> dict[WasteCategory, float]:
    """Return mapping of WasteCategory -> current rate_per_item_inr."""
    rows = list(db.scalars(select(RateCard)).all())
    return {row.category: row.rate_per_item_inr for row in rows}


def get_tier_split(db: Session, tier_name: str) -> tuple[float, float]:
    """Return (user_share_pct, maintenance_share_pct) for a tier name."""
    rule = db.scalar(select(TierRule).where(TierRule.tier_name == tier_name))
    if rule is None:
        rule = db.scalar(select(TierRule).where(TierRule.tier_name == "STANDARD"))
    if rule is None:
        return 50.0, 50.0
    return rule.user_share_pct, rule.maintenance_share_pct


def record_disposal_event(
    db: Session,
    *,
    bin_obj: Bin,
    category: WasteCategory,
    object_name: str,
    confidence: float,
    bbox: list[int] | None = None,
    app_user_id: int | None = None,
    session_id: int | None = None,
) -> tuple[DisposalLog, list[tuple[str, dict]]]:
    """Create an immutable disposal snapshot, credit wallet, and update user purity/tiers."""
    resolved_bbox = bbox or [200, 250, 720, 680]
    rate_card = db.scalar(select(RateCard).where(RateCard.category == category))
    applied_rate = rate_card.rate_per_item_inr if rate_card else 0.0

    app_user: AppUser | None = None
    tier_name = "STANDARD"
    if app_user_id is not None:
        app_user = db.scalar(select(AppUser).where(AppUser.id == app_user_id))
        if app_user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"App user {app_user_id} not found",
            )
        tier_name = app_user.tier_name

    user_pct, maint_pct = get_tier_split(db, tier_name)
    user_reward = round(applied_rate * (user_pct / 100.0), 4)
    maint_share = round(applied_rate * (maint_pct / 100.0), 4)
    svg = build_bbox_svg(object_name, category, resolved_bbox)

    log = DisposalLog(
        session_id=session_id,
        bin_id=bin_obj.id,
        app_user_id=app_user.id if app_user else None,
        object_name=object_name,
        category=category,
        confidence=confidence,
        bbox_json=resolved_bbox,
        snapshot_svg_or_url=svg,
        applied_rate_inr=applied_rate,
        applied_tier_name=tier_name,
        user_share_pct=user_pct,
        maintenance_share_pct=maint_pct,
        user_reward_inr=user_reward,
        maintenance_share_inr=maint_share,
    )
    db.add(log)
    db.flush()

    events: list[tuple[str, dict]] = [
        (
            "disposal.logged",
            {
                "disposal_log_id": log.id,
                "bin_code": bin_obj.bin_code,
                "category": category.value,
                "object_name": object_name,
                "applied_rate_inr": applied_rate,
                "user_reward_inr": user_reward,
                "app_user_id": app_user.id if app_user else None,
            },
        )
    ]

    if app_user is not None:
        app_user.total_items += 1
        if category == WasteCategory.NON_SEGREGATABLE:
            app_user.non_seg_count += 1
        app_user.wallet_balance_inr = round(app_user.wallet_balance_inr + user_reward, 4)

        if user_reward > 0:
            db.add(
                WalletTransaction(
                    app_user_id=app_user.id,
                    disposal_log_id=log.id,
                    tx_type="DISPOSAL_REWARD",
                    amount_inr=user_reward,
                    balance_after_inr=app_user.wallet_balance_inr,
                    description=f"Disposal reward for {object_name} ({category.value})",
                )
            )
        recalculate_user_tiers(db)
        events.append(
            (
                "economics.updated",
                {
                    "reason": "DISPOSAL_LOGGED",
                    "user_code": app_user.user_code,
                    "wallet_balance_inr": app_user.wallet_balance_inr,
                    "tier_name": app_user.tier_name,
                },
            )
        )

    return log, events


def _get_or_default_revenue_split(db: Session) -> RevenueSplitConfig:
    """Return the singleton RevenueSplitConfig row, creating the 60/15/25 default if absent."""
    split = db.scalar(select(RevenueSplitConfig).where(RevenueSplitConfig.config_key == "DEFAULT"))
    if split is None:
        split = RevenueSplitConfig(
            config_key="DEFAULT",
            user_payout_pct=60.0,
            leaderboard_bonus_pct=15.0,
            maintenance_reserve_pct=25.0,
            updated_at=datetime.now(timezone.utc),
        )
        db.add(split)
        db.flush()
    return split


def get_economics_overview(db: Session) -> dict:
    """Return rate cards, tier rules, revenue splits, aggregate KPIs, category breakdown, and disposal ledger."""
    rate_cards = list(db.scalars(select(RateCard).order_by(RateCard.id.asc())).all())
    tier_rules = list(db.scalars(select(TierRule).order_by(TierRule.rank_percentile_max.asc())).all())
    revenue_split = _get_or_default_revenue_split(db)

    total_disposals = db.scalar(select(func.count()).select_from(DisposalLog)) or 0
    total_scrap_value = db.scalar(select(func.coalesce(func.sum(DisposalLog.applied_rate_inr), 0.0))) or 0.0
    total_user_payout = db.scalar(select(func.coalesce(func.sum(DisposalLog.user_reward_inr), 0.0))) or 0.0
    total_maint_pool = (
        db.scalar(select(func.coalesce(func.sum(DisposalLog.maintenance_share_inr), 0.0))) or 0.0
    )

    scrap_val_f = round(float(total_scrap_value), 4)
    user_payout_f = round(float(total_user_payout), 4)
    maint_pool_f = round(float(total_maint_pool), 4)
    bonus_pool_f = round(min(maint_pool_f, scrap_val_f * (revenue_split.leaderboard_bonus_pct / 100.0)), 4)
    maint_reserve_f = round(max(0.0, scrap_val_f - user_payout_f - bonus_pool_f), 4)

    breakdown_rows = db.execute(
        select(
            DisposalLog.category,
            func.count(DisposalLog.id),
            func.coalesce(func.sum(DisposalLog.applied_rate_inr), 0.0),
            func.coalesce(func.sum(DisposalLog.user_reward_inr), 0.0),
        ).group_by(DisposalLog.category)
    ).all()
    breakdown_map = {
        cat: {
            "item_count": int(cnt),
            "total_scrap_inr": round(float(scrap_sum), 4),
            "total_payout_inr": round(float(payout_sum), 4),
        }
        for cat, cnt, scrap_sum, payout_sum in breakdown_rows
    }
    category_breakdown = [
        {
            "category": cat,
            "item_count": breakdown_map.get(cat, {}).get("item_count", 0),
            "total_scrap_inr": breakdown_map.get(cat, {}).get("total_scrap_inr", 0.0),
            "total_payout_inr": breakdown_map.get(cat, {}).get("total_payout_inr", 0.0),
        }
        for cat in WasteCategory
    ]

    ledger_logs = list(
        db.scalars(
            select(DisposalLog)
            .options(joinedload(DisposalLog.bin), joinedload(DisposalLog.app_user))
            .order_by(DisposalLog.id.desc())
            .limit(100)
        ).all()
    )
    log_ids = [log.id for log in ledger_logs]
    dispute_status_by_log: dict[int, str] = {}
    if log_ids:
        for log_id, d_status in db.execute(
            select(Dispute.disposal_log_id, Dispute.status).where(Dispute.disposal_log_id.in_(log_ids))
        ).all():
            dispute_status_by_log[int(log_id)] = str(d_status)

    disposal_ledger = [
        {
            "id": log.id,
            "created_at": log.created_at,
            "bin_code": log.bin.bin_code if log.bin else "BIN-01",
            "user_code": log.app_user.user_code if log.app_user else None,
            "object_name": log.object_name,
            "category": log.category,
            "confidence": log.confidence,
            "applied_rate_inr": log.applied_rate_inr,
            "user_reward_inr": log.user_reward_inr,
            "maintenance_share_inr": log.maintenance_share_inr,
            "applied_tier_name": log.applied_tier_name,
            "dispute_status": dispute_status_by_log.get(log.id),
        }
        for log in ledger_logs
    ]

    recent_txs = list(
        db.scalars(select(WalletTransaction).order_by(WalletTransaction.id.desc()).limit(20)).all()
    )
    return {
        "rate_cards": rate_cards,
        "tier_rules": tier_rules,
        "revenue_split": revenue_split,
        "total_disposals": int(total_disposals),
        "total_scrap_value_inr": scrap_val_f,
        "total_user_payout_inr": user_payout_f,
        "leaderboard_bonus_pool_inr": bonus_pool_f,
        "maintenance_reserve_inr": maint_reserve_f,
        "total_maintenance_pool_inr": maint_pool_f,
        "category_breakdown": category_breakdown,
        "disposal_ledger": disposal_ledger,
        "recent_transactions": recent_txs,
    }


def update_revenue_split(
    db: Session,
    *,
    user_payout_pct: float,
    leaderboard_bonus_pct: float,
    maintenance_reserve_pct: float,
    actor: Employee,
) -> tuple[RevenueSplitConfig, list[tuple[str, dict]]]:
    """Validate and update the 3-way revenue split percentages (must sum to 100%)."""
    if (
        user_payout_pct < 0
        or leaderboard_bonus_pct < 0
        or maintenance_reserve_pct < 0
        or abs((user_payout_pct + leaderboard_bonus_pct + maintenance_reserve_pct) - 100.0) > 1e-6
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="User payout, leaderboard bonus, and maintenance shares must total 100%",
        )

    split = _get_or_default_revenue_split(db)
    split.user_payout_pct = round(float(user_payout_pct), 2)
    split.leaderboard_bonus_pct = round(float(leaderboard_bonus_pct), 2)
    split.maintenance_reserve_pct = round(float(maintenance_reserve_pct), 2)
    split.updated_by_employee_id = actor.id

    record_audit_log(
        db,
        actor=actor,
        action="REVENUE_SPLIT_UPDATED",
        target_type="revenue_split",
        target_id="DEFAULT",
        details={
            "user_payout_pct": split.user_payout_pct,
            "leaderboard_bonus_pct": split.leaderboard_bonus_pct,
            "maintenance_reserve_pct": split.maintenance_reserve_pct,
        },
    )
    db.commit()
    db.refresh(split)
    events = [
        (
            "economics.updated",
            {
                "reason": "REVENUE_SPLIT_UPDATED",
                "user_payout_pct": split.user_payout_pct,
                "leaderboard_bonus_pct": split.leaderboard_bonus_pct,
                "maintenance_reserve_pct": split.maintenance_reserve_pct,
            },
        )
    ]
    return split, events


def update_rate_cards(
    db: Session,
    *,
    rates: list[dict],
    actor: Employee,
) -> tuple[list[RateCard], list[tuple[str, dict]]]:
    """Validate and update per-category scrap rate cards without mutating historical logs."""
    for item in rates:
        if item["rate_per_item_inr"] < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Scrap rate must be ₹0.00 or higher",
            )

    updated: list[RateCard] = []
    for item in rates:
        category = item["category"]
        rate_val = round(float(item["rate_per_item_inr"]), 4)
        card = db.scalar(select(RateCard).where(RateCard.category == category))
        if card is None:
            card = RateCard(
                category=category,
                rate_per_item_inr=rate_val,
                updated_by_employee_id=actor.id,
            )
            db.add(card)
        else:
            card.rate_per_item_inr = rate_val
            card.updated_by_employee_id = actor.id
        updated.append(card)

    record_audit_log(
        db,
        actor=actor,
        action="RATE_CARDS_UPDATED",
        target_type="rate_card",
        target_id="ALL",
        details={"rates": {item["category"].value: item["rate_per_item_inr"] for item in rates}},
    )
    db.commit()
    for card in updated:
        db.refresh(card)

    events = [
        (
            "economics.updated",
            {
                "reason": "RATE_CARDS_UPDATED",
                "rates": {card.category.value: card.rate_per_item_inr for card in updated},
            },
        )
    ]
    return updated, events


def update_tier_rules(
    db: Session,
    *,
    tiers: list[dict],
    actor: Employee,
) -> tuple[list[TierRule], list[tuple[str, dict]]]:
    """Validate 100% revenue split totals and update dynamic tier rules."""
    for item in tiers:
        user_pct = float(item["user_share_pct"])
        maint_pct = float(item["maintenance_share_pct"])
        if user_pct < 0 or maint_pct < 0 or abs((user_pct + maint_pct) - 100.0) > 1e-6:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="User and maintenance shares must total 100%",
            )

    updated: list[TierRule] = []
    for item in tiers:
        tier_name = item["tier_name"].upper()
        rule = db.scalar(select(TierRule).where(TierRule.tier_name == tier_name))
        if rule is None:
            rule = TierRule(
                tier_name=tier_name,
                rank_percentile_max=float(item["rank_percentile_max"]),
                min_items=int(item["min_items"]),
                user_share_pct=float(item["user_share_pct"]),
                maintenance_share_pct=float(item["maintenance_share_pct"]),
                updated_by_employee_id=actor.id,
            )
            db.add(rule)
        else:
            rule.rank_percentile_max = float(item["rank_percentile_max"])
            rule.min_items = int(item["min_items"])
            rule.user_share_pct = float(item["user_share_pct"])
            rule.maintenance_share_pct = float(item["maintenance_share_pct"])
            rule.updated_by_employee_id = actor.id
        updated.append(rule)

    db.flush()
    recalculate_user_tiers(db)

    record_audit_log(
        db,
        actor=actor,
        action="TIER_RULES_UPDATED",
        target_type="tier_rule",
        target_id="ALL",
        details={"tiers": [item["tier_name"] for item in tiers]},
    )
    db.commit()
    for rule in updated:
        db.refresh(rule)

    events = [("economics.updated", {"reason": "TIER_RULES_UPDATED"})]
    return updated, events


def get_leaderboard(db: Session) -> list[AppUser]:
    """Return customer app users ordered descending by leaderboard_score."""
    return list(
        db.scalars(
            select(AppUser).order_by(
                AppUser.leaderboard_score.desc(),
                AppUser.total_items.desc(),
                AppUser.id.asc(),
            )
        ).all()
    )
