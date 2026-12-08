"""AI vision classification and runtime provider routes (/api/v1/vision/*)."""

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole
from backend.schemas.vision import (
    VisionClassifyResponse,
    VisionProviderStatusResponse,
    VisionProviderSwitchRequest,
    VisionRunOut,
)
from backend.services import auth_service, vision_service

router = APIRouter(prefix="/vision", tags=["vision"])

_vision_admin_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.AI_REVIEWER,
)
_vision_bench_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.FIELD_STAFF,
    EmployeeRole.AI_REVIEWER,
)


@router.post("/classify", response_model=VisionClassifyResponse)
async def classify_image(
    file: UploadFile = File(...),
    employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> VisionClassifyResponse:
    """Classify an uploaded waste image using the active vision provider."""
    image_bytes = await file.read()
    result = vision_service.classify_waste_image(
        db,
        image_bytes=image_bytes,
        mime_type=file.content_type or "image/jpeg",
        filename=file.filename,
        actor=employee,
    )
    return VisionClassifyResponse(**result)


@router.get("/runs", response_model=list[VisionRunOut])
def list_runs(
    limit: int = Query(default=20, ge=1, le=50),
    _employee: Employee = Depends(_vision_bench_guard),
    db: Session = Depends(get_db),
) -> list[VisionRunOut]:
    """List recent vision classification runs for authorized operations roles."""
    runs = vision_service.list_vision_runs(db, limit=limit)
    return [VisionRunOut.model_validate(run) for run in runs]


@router.get("/provider", response_model=VisionProviderStatusResponse)
def get_provider(
    _employee: Employee = Depends(auth_service.get_current_employee),
) -> VisionProviderStatusResponse:
    """Inspect active and supported vision providers."""
    return VisionProviderStatusResponse(**vision_service.get_provider_status())


@router.put("/provider", response_model=VisionProviderStatusResponse)
def switch_provider(
    body: VisionProviderSwitchRequest,
    actor: Employee = Depends(_vision_admin_guard),
    db: Session = Depends(get_db),
) -> VisionProviderStatusResponse:
    """Switch the active runtime vision provider (SUPER_ADMIN or AI_REVIEWER)."""
    status_data = vision_service.switch_vision_provider(
        db,
        provider_name=body.provider,
        actor=actor,
    )
    return VisionProviderStatusResponse(**status_data)
