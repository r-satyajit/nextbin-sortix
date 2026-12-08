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


def _serialize_dispute(dispute: Dispute, adapter_modes: dict[int, str] | None = None) -> DisputeOut:
    out = DisputeOut.model_validate(dispute)
    out.user_code = dispute.app_user.user_code if dispute.app_user else None
    out.user_purity_rate = dispute.app_user.purity_rate if dispute.app_user else None
    if dispute.disposal_log:
        out.object_name = dispute.disposal_log.object_name
        out.confidence = dispute.disposal_log.confidence
        out.applied_rate_inr = dispute.disposal_log.applied_rate_inr
        out.user_reward_inr = dispute.disposal_log.user_reward_inr
        out.bin_code = dispute.disposal_log.bin.bin_code if dispute.disposal_log.bin else None
    if adapter_modes is not None:
        out.adapter_mode = adapter_modes.get(dispute.disposal_log_id)
    out.reviewer_code = (
        dispute.reviewer_employee.employee_code if dispute.reviewer_employee else None
    )
    return out


@router.get("", response_model=list[DisputeOut])
def list_disputes(
    status: str | None = Query(default=None),
    _employee: Employee = Depends(_dispute_guard),
    db: Session = Depends(get_db),
) -> list[DisputeOut]:
    """List pending and resolved AI classification disputes (SUPER_ADMIN or AI_REVIEWER)."""
    disputes = dispute_service.list_disputes(db, status_filter=status)
    adapter_modes = dispute_service.get_adapter_modes_for_disputes(db, disputes)
    return [_serialize_dispute(d, adapter_modes) for d in disputes]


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
    adapter_modes = dispute_service.get_adapter_modes_for_disputes(db, [dispute])
    return DisputeResolveResponse(
        dispute=_serialize_dispute(dispute, adapter_modes),
        reward_delta_inr=delta_inr,
    )
