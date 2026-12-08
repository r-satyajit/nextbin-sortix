"""Pydantic schemas for economics overview, rate cards, tier rules, leaderboard, and dashboard."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.models.enums import BinState, WasteCategory


class RateCardOut(BaseModel):
    """Scrap rate card entry."""

    model_config = ConfigDict(from_attributes=True)

    category: WasteCategory
    rate_per_item_inr: float
    updated_at: datetime


class RateCardUpdateItem(BaseModel):
    """Single category rate update item."""

    category: WasteCategory
    rate_per_item_inr: float


class RateCardsUpdateRequest(BaseModel):
    """Batch rate card update payload."""

    rates: list[RateCardUpdateItem] = Field(min_length=1)


class TierRuleOut(BaseModel):
    """Tier revenue split configuration."""

    model_config = ConfigDict(from_attributes=True)

    tier_name: str
    rank_percentile_max: float
    min_items: int
    user_share_pct: float
    maintenance_share_pct: float
    updated_at: datetime


class TierRuleUpdateItem(BaseModel):
    """Single tier rule update item."""

    tier_name: str
    rank_percentile_max: float = Field(gt=0.0, le=100.0)
    min_items: int = Field(ge=0)
    user_share_pct: float
    maintenance_share_pct: float


class TierRulesUpdateRequest(BaseModel):
    """Batch tier rule update payload."""

    tiers: list[TierRuleUpdateItem] = Field(min_length=1)


class WalletTransactionOut(BaseModel):
    """Append-only wallet ledger entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    app_user_id: int
    disposal_log_id: int | None
    dispute_id: int | None
    tx_type: str
    amount_inr: float
    balance_after_inr: float
    description: str
    created_at: datetime


class EconomicsOverviewResponse(BaseModel):
    """Consolidated economics overview for Finance Manager and operations."""

    rate_cards: list[RateCardOut]
    tier_rules: list[TierRuleOut]
    total_disposals: int
    total_user_payout_inr: float
    total_maintenance_pool_inr: float
    recent_transactions: list[WalletTransactionOut]


class LeaderboardEntryOut(BaseModel):
    """Customer app user leaderboard entry."""

    model_config = ConfigDict(from_attributes=True)

    rank: int
    user_code: str
    full_name: str
    total_items: int
    non_seg_count: int
    purity_rate: float
    leaderboard_score: float
    tier_name: str
    wallet_balance_inr: float


class FleetSummaryOut(BaseModel):
    """Aggregate bin state counts."""

    total_bins: int
    active_bins: int
    full_shutdown_bins: int
    manually_off_bins: int
    service_unlocked_bins: int


class PrimaryBinQuickOut(BaseModel):
    """Quick snapshot of primary bin telemetry."""

    model_config = ConfigDict(from_attributes=True)

    bin_code: str
    location: str
    zone: str
    state: BinState
    capacity_liters: float
    fill_biodegradable: float
    fill_non_biodegradable: float
    fill_metal: float
    fill_non_segregatable: float


class AuditLogOut(BaseModel):
    """Immutable audit log entry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_code: str
    action: str
    target_type: str
    target_id: str
    details_json: dict
    created_at: datetime


class DashboardSummaryResponse(BaseModel):
    """Operations home dashboard KPI summary."""

    fleet: FleetSummaryOut
    primary_bin: PrimaryBinQuickOut | None
    total_disposals: int
    average_purity_rate: float
    pending_disputes_count: int
    total_user_payout_inr: float
    total_maintenance_pool_inr: float
    recent_audit_logs: list[AuditLogOut]
