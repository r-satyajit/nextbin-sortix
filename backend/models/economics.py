"""Customer app user, disposal, wallet, dispute, and economics ORM models."""

from datetime import datetime

from sqlalchemy import DateTime, Enum as SAEnum, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database import Base
from backend.models.employee import utcnow
from backend.models.enums import WasteCategory


class AppUser(Base):
    """Customer B2C app user tracked for purity, leaderboard tier, and INR wallet."""

    __tablename__ = "app_users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    wallet_balance_inr: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    non_seg_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    purity_rate: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    leaderboard_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    tier_name: Mapped[str] = mapped_column(String(24), default="STANDARD", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    disposal_sessions: Mapped[list["DisposalSession"]] = relationship(back_populates="app_user")
    disposal_logs: Mapped[list["DisposalLog"]] = relationship(back_populates="app_user")
    wallet_transactions: Mapped[list["WalletTransaction"]] = relationship(
        back_populates="app_user",
        passive_deletes=True,
    )
    disputes: Mapped[list["Dispute"]] = relationship(
        back_populates="app_user",
        passive_deletes=True,
    )


class DisposalSession(Base):
    """Customer session at a bin (QR scan -> item disposals -> close)."""

    __tablename__ = "disposal_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_code: Mapped[str] = mapped_column(String(48), unique=True, index=True, nullable=False)
    bin_id: Mapped[int] = mapped_column(ForeignKey("bins.id", ondelete="CASCADE"), nullable=False, index=True)
    app_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("app_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(24), default="OPEN", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    bin: Mapped["Bin"] = relationship(back_populates="disposal_sessions")
    app_user: Mapped["AppUser | None"] = relationship(back_populates="disposal_sessions")
    disposal_logs: Mapped[list["DisposalLog"]] = relationship(back_populates="session")


class DisposalLog(Base):
    """Immutable per-item disposal record with financial snapshot at disposal time."""

    __tablename__ = "disposal_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int | None] = mapped_column(
        ForeignKey("disposal_sessions.id", ondelete="SET NULL"), nullable=True
    )
    bin_id: Mapped[int] = mapped_column(ForeignKey("bins.id", ondelete="CASCADE"), nullable=False, index=True)
    app_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("app_users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    object_name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[WasteCategory] = mapped_column(
        SAEnum(WasteCategory, native_enum=False, length=32),
        nullable=False,
    )
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    bbox_json: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    snapshot_svg_or_url: Mapped[str] = mapped_column(Text, nullable=False)
    applied_rate_inr: Mapped[float] = mapped_column(Float, nullable=False)
    applied_tier_name: Mapped[str] = mapped_column(String(24), nullable=False)
    user_share_pct: Mapped[float] = mapped_column(Float, nullable=False)
    maintenance_share_pct: Mapped[float] = mapped_column(Float, nullable=False)
    user_reward_inr: Mapped[float] = mapped_column(Float, nullable=False)
    maintenance_share_inr: Mapped[float] = mapped_column(Float, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    session: Mapped["DisposalSession | None"] = relationship(back_populates="disposal_logs")
    bin: Mapped["Bin"] = relationship(back_populates="disposal_logs")
    app_user: Mapped["AppUser | None"] = relationship(back_populates="disposal_logs")
    disputes: Mapped[list["Dispute"]] = relationship(back_populates="disposal_log")


class WalletTransaction(Base):
    """Append-only INR wallet transaction ledger entry for customer app users."""

    __tablename__ = "wallet_transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    app_user_id: Mapped[int] = mapped_column(
        ForeignKey("app_users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    disposal_log_id: Mapped[int | None] = mapped_column(
        ForeignKey("disposal_logs.id", ondelete="SET NULL"), nullable=True
    )
    dispute_id: Mapped[int | None] = mapped_column(
        ForeignKey("disputes.id", ondelete="SET NULL"), nullable=True
    )
    tx_type: Mapped[str] = mapped_column(String(32), nullable=False)
    amount_inr: Mapped[float] = mapped_column(Float, nullable=False)
    balance_after_inr: Mapped[float] = mapped_column(Float, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    app_user: Mapped["AppUser"] = relationship(back_populates="wallet_transactions")


class Dispute(Base):
    """AI waste classification dispute raised for human review."""

    __tablename__ = "disputes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dispute_code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    disposal_log_id: Mapped[int] = mapped_column(
        ForeignKey("disposal_logs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    app_user_id: Mapped[int] = mapped_column(
        ForeignKey("app_users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    original_category: Mapped[WasteCategory] = mapped_column(
        SAEnum(WasteCategory, native_enum=False, length=32),
        nullable=False,
    )
    claimed_category: Mapped[WasteCategory] = mapped_column(
        SAEnum(WasteCategory, native_enum=False, length=32),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(String(24), default="PENDING", nullable=False, index=True)
    snapshot_svg: Mapped[str] = mapped_column(Text, nullable=False)
    bbox_json: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    reviewer_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    review_notes: Mapped[str | None] = mapped_column(String(500), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    disposal_log: Mapped["DisposalLog"] = relationship(back_populates="disputes")
    app_user: Mapped["AppUser"] = relationship(back_populates="disputes")
    reviewer_employee: Mapped["Employee | None"] = relationship()


class RateCard(Base):
    """Per-category scrap rate card in INR."""

    __tablename__ = "rate_cards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category: Mapped[WasteCategory] = mapped_column(
        SAEnum(WasteCategory, native_enum=False, length=32),
        unique=True,
        nullable=False,
    )
    rate_per_item_inr: Mapped[float] = mapped_column(Float, nullable=False)
    updated_by_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class TierRule(Base):
    """Dynamic reward split rule by user leaderboard tier."""

    __tablename__ = "tier_rules"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tier_name: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    rank_percentile_max: Mapped[float] = mapped_column(Float, nullable=False)
    min_items: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    user_share_pct: Mapped[float] = mapped_column(Float, nullable=False)
    maintenance_share_pct: Mapped[float] = mapped_column(Float, nullable=False)
    updated_by_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )


class RevenueSplitConfig(Base):
    """Global 3-way revenue split configuration (User Payout + Leaderboard Bonus + Maintenance Reserve = 100%)."""

    __tablename__ = "revenue_split_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    config_key: Mapped[str] = mapped_column(String(32), unique=True, default="DEFAULT", nullable=False)
    user_payout_pct: Mapped[float] = mapped_column(Float, default=60.0, nullable=False)
    leaderboard_bonus_pct: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)
    maintenance_reserve_pct: Mapped[float] = mapped_column(Float, default=25.0, nullable=False)
    updated_by_employee_id: Mapped[int | None] = mapped_column(
        ForeignKey("employees.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )
