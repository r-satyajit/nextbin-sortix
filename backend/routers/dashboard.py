"""Operations dashboard KPI summary route (/api/v1/dashboard/summary)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.schemas.economics import DashboardSummaryResponse
from backend.services import auth_service, dashboard_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_summary(
    _employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    """Return consolidated KPIs across fleet status, disposals, payouts, disputes, and audits."""
    summary = dashboard_service.get_dashboard_summary(db)
    return DashboardSummaryResponse(**summary)
