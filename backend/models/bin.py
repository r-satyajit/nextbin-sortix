"""Smart bin and hardware command queue ORM models."""

from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, Float, ForeignKey, Integer, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base
from backend.models.employee import utcnow
from backend.models.enums import BinState


class Bin(Base):
    """Physical or simulated smart segregation bin unit."""

    __tablename__ = "bins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    bin_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    zone: Mapped[str] = mapped_column(String(64), nullable=False)
    state: Mapped[BinState] = mapped_column(
        SAEnum(BinState, native_enum=False, length=32),
        default=BinState.ACTIVE,
        nullable=False,
    )
    capacity_liters: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)
    fill_biodegradable: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fill_non_biodegradable: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fill_metal: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    fill_non_segregatable: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    device_key_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    device_key_prefix: Mapped[str] = mapped_column(String(16), nullable=False)
    last_heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    hardware_commands: Mapped[list["HardwareCommand"]] = relationship(
        back_populates="bin",
        cascade="all, delete-orphan",
    )
    disposal_sessions: Mapped[list["DisposalSession"]] = relationship(back_populates="bin")
    disposal_logs: Mapped[list["DisposalLog"]] = relationship(back_populates="bin")


class HardwareCommand(Base):
    """Queued or dispatched command targeted at physical/simulated bin hardware."""

    __tablename__ = "hardware_commands"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    bin_id: Mapped[int] = mapped_column(ForeignKey("bins.id", ondelete="CASCADE"), nullable=False, index=True)
    command_type: Mapped[str] = mapped_column(String(64), nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="PENDING", nullable=False)
    issued_by_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    acked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    bin: Mapped["Bin"] = relationship(back_populates="hardware_commands")
    issued_by_employee: Mapped["Employee | None"] = relationship(
        back_populates="issued_commands",
        foreign_keys=[issued_by_employee_id],
    )
