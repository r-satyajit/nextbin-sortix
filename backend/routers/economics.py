"""Economics, rate card, tier rule, and leaderboard routes (/api/v1/economics/*)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole
from backend.schemas.economics import (
    EconomicsOverviewResponse,
    LeaderboardEntryOut,
    RateCardOut,
    RateCardsUpdateRequest,
    RevenueSplitOut,
    RevenueSplitUpdateRequest,
    TierRuleOut,
    TierRulesUpdateRequest,
)
from backend.services import auth_service, economics_service
from backend.services.ws_hub import ws_hub

router = APIRouter(prefix="/economics", tags=["economics"])

_finance_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.FINANCE_MANAGER,
)


@router.get("/overview", response_model=EconomicsOverviewResponse)
def get_overview(
    _employee: Employee = Depends(_finance_guard),
    db: Session = Depends(get_db),
) -> EconomicsOverviewResponse:
    """Return current rate cards, tier rules, revenue split, aggregate payouts, and disposal ledger."""
    overview = economics_service.get_economics_overview(db)
    return EconomicsOverviewResponse(**overview)


@router.put("/splits", response_model=RevenueSplitOut)
async def update_splits(
    body: RevenueSplitUpdateRequest,
    actor: Employee = Depends(_finance_guard),
    db: Session = Depends(get_db),
) -> RevenueSplitOut:
    """Update the 3-way revenue split percentages (SUPER_ADMIN or FINANCE_MANAGER)."""
    split, events = economics_service.update_revenue_split(
        db,
        user_payout_pct=body.user_payout_pct,
        leaderboard_bonus_pct=body.leaderboard_bonus_pct,
        maintenance_reserve_pct=body.maintenance_reserve_pct,
        actor=actor,
    )
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)
    return RevenueSplitOut.model_validate(split)


@router.put("/rates", response_model=list[RateCardOut])
async def update_rates(
    body: RateCardsUpdateRequest,
    actor: Employee = Depends(_finance_guard),
    db: Session = Depends(get_db),
) -> list[RateCardOut]:
    """Update per-category scrap rates (SUPER_ADMIN or FINANCE_MANAGER)."""
    updated, events = economics_service.update_rate_cards(
        db,
        rates=[item.model_dump() for item in body.rates],
        actor=actor,
    )
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)
    return [RateCardOut.model_validate(card) for card in updated]


@router.put("/tiers", response_model=list[TierRuleOut])
async def update_tiers(
    body: TierRulesUpdateRequest,
    actor: Employee = Depends(_finance_guard),
    db: Session = Depends(get_db),
) -> list[TierRuleOut]:
    """Update dynamic tier split rules (SUPER_ADMIN or FINANCE_MANAGER)."""
    updated, events = economics_service.update_tier_rules(
        db,
        tiers=[item.model_dump() for item in body.tiers],
        actor=actor,
    )
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)
    return [TierRuleOut.model_validate(rule) for rule in updated]


@router.get("/leaderboard", response_model=list[LeaderboardEntryOut])
def get_leaderboard(
    _employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> list[LeaderboardEntryOut]:
    """Return ranked customer app user purity leaderboard."""
    users = economics_service.get_leaderboard(db)
    return [
        LeaderboardEntryOut(
            rank=idx + 1,
            user_code=user.user_code,
            full_name=user.full_name,
            total_items=user.total_items,
            non_seg_count=user.non_seg_count,
            purity_rate=user.purity_rate,
            leaderboard_score=user.leaderboard_score,
            tier_name=user.tier_name,
            wallet_balance_inr=user.wallet_balance_inr,
        )
        for idx, user in enumerate(users)
    ]
