"""Domain enums and canonical mappings for waste categories, bin states, and RBAC roles."""

from enum import Enum


class WasteCategory(str, Enum):
    """Supported waste segregation categories matching bin stepper positions."""

    BIODEGRADABLE = "BIODEGRADABLE"
    NON_BIODEGRADABLE = "NON_BIODEGRADABLE"
    METAL = "METAL"
    NON_SEGREGATABLE = "NON_SEGREGATABLE"


class BinState(str, Enum):
    """Operational and safety states of a smart bin."""

    ACTIVE = "ACTIVE"
    FULL_SHUTDOWN = "FULL_SHUTDOWN"
    MANUALLY_OFF = "MANUALLY_OFF"
    SERVICE_UNLOCKED = "SERVICE_UNLOCKED"


class EmployeeRole(str, Enum):
    """Company operations RBAC roles."""

    SUPER_ADMIN = "SUPER_ADMIN"
    FIELD_STAFF = "FIELD_STAFF"
    AI_REVIEWER = "AI_REVIEWER"
    FINANCE_MANAGER = "FINANCE_MANAGER"


WASTE_CATEGORY_ANGLES: dict[WasteCategory, int] = {
    WasteCategory.BIODEGRADABLE: 0,
    WasteCategory.NON_BIODEGRADABLE: 90,
    WasteCategory.METAL: 180,
    WasteCategory.NON_SEGREGATABLE: 270,
}

WASTE_CATEGORY_COLORS: dict[WasteCategory, str] = {
    WasteCategory.BIODEGRADABLE: "#10B981",
    WasteCategory.NON_BIODEGRADABLE: "#3B82F6",
    WasteCategory.METAL: "#F59E0B",
    WasteCategory.NON_SEGREGATABLE: "#EF4444",
}
