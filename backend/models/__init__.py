"""ORM model exports ensuring all 11 tables register on Base.metadata."""

from backend.models.bin import Bin, HardwareCommand
from backend.models.economics import (
    AppUser,
    DisposalLog,
    DisposalSession,
    Dispute,
    RateCard,
    RevenueSplitConfig,
    TierRule,
    WalletTransaction,
)
from backend.models.employee import AuditLog, Employee
from backend.models.vision import VisionRun
from backend.models.enums import (
    BinState,
    EmployeeRole,
    WASTE_CATEGORY_ANGLES,
    WASTE_CATEGORY_COLORS,
    WasteCategory,
)

__all__ = [
    "AppUser",
    "AuditLog",
    "Bin",
    "BinState",
    "DisposalLog",
    "DisposalSession",
    "Dispute",
    "Employee",
    "EmployeeRole",
    "HardwareCommand",
    "RateCard",
    "RevenueSplitConfig",
    "TierRule",
    "VisionRun",
    "WASTE_CATEGORY_ANGLES",
    "WASTE_CATEGORY_COLORS",
    "WalletTransaction",
    "WasteCategory",
]
