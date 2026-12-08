"""AI vision classification and runtime provider routes (/api/v1/vision/*)."""

from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole
from backend.schemas.vision import (
    VisionClassifyResponse,
    VisionProviderStatusResponse,
    VisionProviderSwitchRequest,
)
from backend.services import auth_service, vision_service

router = APIRouter(prefix="/vision", tags=["vision"])

_vision_admin_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.AI_REVIEWER,
)


@router.post("/classify", response_model=VisionClassifyResponse)
async def classify_image(
    file: UploadFile = File(...),
    _employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> VisionClassifyResponse:
    """Classify an uploaded waste image using the active vision provider."""
    image_bytes = await file.read()
    result = vision_service.classify_waste_image(
        db,
        image_bytes=image_bytes,
        mime_type=file.content_type or "image/jpeg",
        filename=file.filename,
    )
    return VisionClassifyResponse(**result)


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
