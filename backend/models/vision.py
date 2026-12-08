"""AI vision classification test run ORM model."""

from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models.employee import utcnow
from backend.models.enums import WasteCategory


class VisionRun(Base):
    """Persisted classification run from the Live Vision Test Bench."""

    __tablename__ = "vision_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    actor_code: Mapped[str] = mapped_column(String(32), nullable=False)
    object_name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[WasteCategory] = mapped_column(
        SAEnum(WasteCategory, native_enum=False, length=32),
        nullable=False,
    )
    chute_angle_deg: Mapped[int] = mapped_column(Integer, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    bounding_box: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    estimated_value_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    raw_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    routing_outcome: Mapped[str] = mapped_column(String(32), default="INSPECTED", nullable=False)
    bin_code: Mapped[str | None] = mapped_column(String(32), nullable=True)
    disposal_log_id: Mapped[int | None] = mapped_column(
        ForeignKey("disposal_logs.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        nullable=False,
    )
