"""AI classification dispute queue and resolution routes (/api/v1/disputes/*)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.economics import Dispute
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole
from backend.schemas.disputes import DisputeOut, DisputeResolveRequest, DisputeResolveResponse
from backend.services import auth_service, dispute_service
from backend.services.ws_hub import ws_hub

router = APIRouter(prefix="/disputes", tags=["disputes"])

_dispute_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.AI_REVIEWER,
)


def _serialize_dispute(dispute: Dispute) -> DisputeOut:
    out = DisputeOut.model_validate(dispute)
    out.user_code = dispute.app_user.user_code if dispute.app_user else None
    out.object_name = dispute.disposal_log.object_name if dispute.disposal_log else None
    return out


@router.get("", response_model=list[DisputeOut])
def list_disputes(
    status: str | None = Query(default=None),
    _employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> list[DisputeOut]:
    """List pending and resolved AI classification disputes."""
    return [_serialize_dispute(d) for d in dispute_service.list_disputes(db, status_filter=status)]


@router.post("/{dispute_id}/resolve", response_model=DisputeResolveResponse)
async def resolve_dispute(
    dispute_id: str,
    body: DisputeResolveRequest,
    actor: Employee = Depends(_dispute_guard),
    db: Session = Depends(get_db),
) -> DisputeResolveResponse:
    """Approve or reject a pending dispute (SUPER_ADMIN or AI_REVIEWER)."""
    dispute, delta_inr, events = dispute_service.resolve_dispute(
        db,
        dispute_id=dispute_id,
        decision=body.decision,
        corrected_category=body.corrected_category,
        review_notes=body.review_notes,
        actor=actor,
    )
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)
    return DisputeResolveResponse(
        dispute=_serialize_dispute(dispute),
        reward_delta_inr=delta_inr,
    )
