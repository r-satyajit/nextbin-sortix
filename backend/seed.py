"""Idempotent startup seed data for Smart Waste Segregation Bin platform."""

import hashlib
import math

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config import settings
from backend.models.bin import Bin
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
from backend.models.enums import (
    WASTE_CATEGORY_COLORS,
    BinState,
    EmployeeRole,
    WasteCategory,
)
from backend.services.auth_service import hash_password


def hash_device_key(raw_key: str) -> str:
    """Return SHA-256 hex digest of a bin device API key."""
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()


def build_bbox_svg(object_name: str, category: WasteCategory, bbox: list[int]) -> str:
    """Generate an inline SVG snapshot overlaying a normalized [ymin, xmin, ymax, xmax] box."""
    ymin, xmin, ymax, xmax = bbox
    color = WASTE_CATEGORY_COLORS[category]
    x = max(0, min(1000, xmin))
    y = max(0, min(1000, ymin))
    w = max(20, min(1000 - x, xmax - xmin))
    h = max(20, min(1000 - y, ymax - ymin))
    label_y = max(28, y - 10)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" '
        f'width="320" height="320" style="background:#0f172a">'
        f'<rect x="20" y="20" width="960" height="960" fill="#1e293b" stroke="#334155" stroke-width="4"/>'
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="none" stroke="{color}" stroke-width="10"/>'
        f'<text x="{x}" y="{label_y}" fill="{color}" font-family="monospace" font-size="32">'
        f"{object_name} ({category.value})</text>"
        f"</svg>"
    )


def _compute_purity_and_score(total_items: int, non_seg_count: int) -> tuple[float, float]:
    if total_items <= 0:
        return 0.0, 0.0
    purity = round((total_items - non_seg_count) / total_items, 6)
    score = round(purity * math.log(total_items + 1) * 100.0, 4)
    return purity, score


def seed_database(db: Session) -> dict[str, int]:
    """Populate initial demo operational fixtures without duplicating or overwriting data."""
    created_counts = {
        "employees": 0,
        "bins": 0,
        "rate_cards": 0,
        "tier_rules": 0,
        "app_users": 0,
        "disposal_sessions": 0,
        "disposal_logs": 0,
        "wallet_transactions": 0,
        "disputes": 0,
        "audit_logs": 0,
    }

    # 1. Seed 4 demo employees
    demo_employees = [
        ("EMP-0001", "Aarav Mehta", "admin@smartbin.io", EmployeeRole.SUPER_ADMIN),
        ("EMP-0002", "Rohan Nair", "field@smartbin.io", EmployeeRole.FIELD_STAFF),
        ("EMP-0003", "Priya Sharma", "reviewer@smartbin.io", EmployeeRole.AI_REVIEWER),
        ("EMP-0004", "Kavita Rao", "finance@smartbin.io", EmployeeRole.FINANCE_MANAGER),
    ]
    shared_password_hash = hash_password("Admin@123")
    for code, full_name, email, role in demo_employees:
        if db.scalar(select(Employee).where(Employee.employee_code == code)) is None:
            db.add(
                Employee(
                    employee_code=code,
                    full_name=full_name,
                    email=email,
                    password_hash=shared_password_hash,
                    role=role,
                    is_active=True,
                )
            )
            created_counts["employees"] += 1
    db.flush()

    admin_emp = db.scalar(select(Employee).where(Employee.employee_code == "EMP-0001"))

    # 2. Seed BIN-01
    bin_01 = db.scalar(select(Bin).where(Bin.bin_code == "BIN-01"))
    if bin_01 is None:
        raw_device_key = settings.SEED_BIN_DEVICE_KEY
        bin_01 = Bin(
            bin_code="BIN-01",
            location="Academic Block — Main Lobby",
            zone="Zone A",
            state=BinState.ACTIVE,
            capacity_liters=15.0,
            fill_biodegradable=32.0,
            fill_non_biodegradable=64.0,
            fill_metal=82.0,
            fill_non_segregatable=18.0,
            device_key_hash=hash_device_key(raw_device_key),
            device_key_prefix=raw_device_key[:8],
        )
        db.add(bin_01)
        created_counts["bins"] += 1
    db.flush()

    # 3. Seed 4 default rate cards
    default_rates = [
        (WasteCategory.BIODEGRADABLE, 0.10),
        (WasteCategory.NON_BIODEGRADABLE, 0.50),
        (WasteCategory.METAL, 2.00),
        (WasteCategory.NON_SEGREGATABLE, 0.00),
    ]
    for category, rate in default_rates:
        if db.scalar(select(RateCard).where(RateCard.category == category)) is None:
            db.add(
                RateCard(
                    category=category,
                    rate_per_item_inr=rate,
                    updated_by_employee_id=admin_emp.id if admin_emp else None,
                )
            )
            created_counts["rate_cards"] += 1

    # 4. Seed 3 tier rules
    default_tiers = [
        ("GOLD", 10.0, 5, 70.0, 30.0),
        ("SILVER", 30.0, 5, 60.0, 40.0),
        ("STANDARD", 100.0, 0, 50.0, 50.0),
    ]
    for tier_name, pct_max, min_items, user_pct, maint_pct in default_tiers:
        if db.scalar(select(TierRule).where(TierRule.tier_name == tier_name)) is None:
            db.add(
                TierRule(
                    tier_name=tier_name,
                    rank_percentile_max=pct_max,
                    min_items=min_items,
                    user_share_pct=user_pct,
                    maintenance_share_pct=maint_pct,
                    updated_by_employee_id=admin_emp.id if admin_emp else None,
                )
            )
            created_counts["tier_rules"] += 1
    db.flush()

    # 4b. Seed default 3-way revenue split configuration (60% / 15% / 25%)
    if db.scalar(select(RevenueSplitConfig).where(RevenueSplitConfig.config_key == "DEFAULT")) is None:
        db.add(
            RevenueSplitConfig(
                config_key="DEFAULT",
                user_payout_pct=60.0,
                leaderboard_bonus_pct=15.0,
                maintenance_reserve_pct=25.0,
                updated_by_employee_id=admin_emp.id if admin_emp else None,
            )
        )
        db.flush()

    # 5. Seed 6 app users
    demo_users = [
        ("USR-0001", "Ananya Iyer", "ananya.iyer@campus.edu", 20, 0, "GOLD", 14.20),
        ("USR-0002", "Vikram Singh", "vikram.singh@campus.edu", 15, 1, "SILVER", 8.40),
        ("USR-0003", "Meera Krishnan", "meera.krishnan@campus.edu", 12, 2, "STANDARD", 5.50),
        ("USR-0004", "Kabir Verma", "kabir.verma@campus.edu", 9, 2, "STANDARD", 3.10),
        ("USR-0005", "Diya Patel", "diya.patel@campus.edu", 6, 2, "STANDARD", 1.80),
        ("USR-0006", "Arjun Das", "arjun.das@campus.edu", 3, 0, "STANDARD", 1.25),
    ]
    users_by_code: dict[str, AppUser] = {}
    for user_code, full_name, email, total_items, non_seg_count, tier_name, balance in demo_users:
        existing_user = db.scalar(select(AppUser).where(AppUser.user_code == user_code))
        if existing_user is None:
            purity, score = _compute_purity_and_score(total_items, non_seg_count)
            existing_user = AppUser(
                user_code=user_code,
                full_name=full_name,
                email=email,
                wallet_balance_inr=balance,
                total_items=total_items,
                non_seg_count=non_seg_count,
                purity_rate=purity,
                leaderboard_score=score,
                tier_name=tier_name,
            )
            db.add(existing_user)
            created_counts["app_users"] += 1
        users_by_code[user_code] = existing_user
    db.flush()

    # 6. Seed disposal sessions + 12 disposal logs + wallet transactions (only when empty)
    if db.scalar(select(DisposalLog.id).limit(1)) is None:
        sessions_data = [
            ("SES-0001", users_by_code["USR-0001"], "COMPLETED"),
            ("SES-0002", users_by_code["USR-0002"], "COMPLETED"),
            ("SES-0003", users_by_code["USR-0003"], "COMPLETED"),
        ]
        sessions: dict[str, DisposalSession] = {}
        for session_code, app_user, session_status in sessions_data:
            session = DisposalSession(
                session_code=session_code,
                bin_id=bin_01.id,
                app_user_id=app_user.id,
                status=session_status,
            )
            db.add(session)
            sessions[session_code] = session
            created_counts["disposal_sessions"] += 1
        db.flush()

        rate_lookup = {cat: rate for cat, rate in default_rates}
        tier_splits = {
            "GOLD": (70.0, 30.0),
            "SILVER": (60.0, 40.0),
            "STANDARD": (50.0, 50.0),
        }

        disposal_specs = [
            ("SES-0001", "USR-0001", "Aluminum Beverage Can", WasteCategory.METAL, 0.96, [180, 260, 690, 540]),
            ("SES-0001", "USR-0001", "PET Water Bottle", WasteCategory.NON_BIODEGRADABLE, 0.93, [140, 310, 780, 620]),
            ("SES-0002", "USR-0002", "Steel Food Tin", WasteCategory.METAL, 0.91, [220, 290, 710, 590]),
            ("SES-0002", "USR-0002", "Crushed Foil Pouch", WasteCategory.NON_SEGREGATABLE, 0.64, [240, 250, 650, 700]),
            ("SES-0003", "USR-0003", "Banana Peel", WasteCategory.BIODEGRADABLE, 0.95, [300, 200, 680, 640]),
            ("SES-0003", "USR-0003", "Greasy Paper Cup", WasteCategory.NON_SEGREGATABLE, 0.61, [210, 280, 720, 630]),
            ("SES-0001", "USR-0004", "Soiled Aluminum Tray", WasteCategory.NON_SEGREGATABLE, 0.58, [190, 230, 670, 690]),
            ("SES-0001", "USR-0004", "HDPE Milk Jug", WasteCategory.NON_BIODEGRADABLE, 0.89, [150, 300, 790, 650]),
            ("SES-0002", "USR-0005", "Apple Core", WasteCategory.BIODEGRADABLE, 0.92, [310, 340, 660, 610]),
            ("SES-0002", "USR-0005", "Soda Can", WasteCategory.METAL, 0.94, [200, 350, 700, 580]),
            ("SES-0003", "USR-0006", "Cardboard Sleeve", WasteCategory.BIODEGRADABLE, 0.87, [220, 210, 730, 760]),
            ("SES-0003", "USR-0006", "Plastic Wrapper", WasteCategory.NON_BIODEGRADABLE, 0.88, [260, 240, 620, 740]),
        ]

        seeded_logs: list[DisposalLog] = []
        for sess_code, user_code, obj_name, category, confidence, bbox in disposal_specs:
            user = users_by_code[user_code]
            applied_rate = rate_lookup[category]
            user_pct, maint_pct = tier_splits[user.tier_name]
            user_reward = round(applied_rate * (user_pct / 100.0), 4)
            maint_share = round(applied_rate * (maint_pct / 100.0), 4)
            svg = build_bbox_svg(obj_name, category, bbox)

            log = DisposalLog(
                session_id=sessions[sess_code].id,
                bin_id=bin_01.id,
                app_user_id=user.id,
                object_name=obj_name,
                category=category,
                confidence=confidence,
                bbox_json=bbox,
                snapshot_svg_or_url=svg,
                applied_rate_inr=applied_rate,
                applied_tier_name=user.tier_name,
                user_share_pct=user_pct,
                maintenance_share_pct=maint_pct,
                user_reward_inr=user_reward,
                maintenance_share_inr=maint_share,
            )
            db.add(log)
            db.flush()
            seeded_logs.append(log)
            created_counts["disposal_logs"] += 1

            if user_reward > 0:
                db.add(
                    WalletTransaction(
                        app_user_id=user.id,
                        disposal_log_id=log.id,
                        tx_type="DISPOSAL_REWARD",
                        amount_inr=user_reward,
                        balance_after_inr=user.wallet_balance_inr,
                        description=f"Disposal reward for {obj_name} ({category.value})",
                    )
                )
                created_counts["wallet_transactions"] += 1

        # 7. Seed 3 pending disputes referencing the 3 NON_SEGREGATABLE logs (indices 3, 5, 6)
        dispute_specs = [
            (
                "DSP-0001",
                seeded_logs[3],
                WasteCategory.METAL,
                "Clean aluminum snack foil rinsed prior to drop; classified as non-segregatable.",
            ),
            (
                "DSP-0002",
                seeded_logs[5],
                WasteCategory.BIODEGRADABLE,
                "Uncoated compostable paper cup with no plastic lining.",
            ),
            (
                "DSP-0003",
                seeded_logs[6],
                WasteCategory.METAL,
                "Recyclable aluminum food tray mislabeled due to dim chute lighting.",
            ),
        ]
        for dispute_code, log, claimed_cat, reason in dispute_specs:
            db.add(
                Dispute(
                    dispute_code=dispute_code,
                    disposal_log_id=log.id,
                    app_user_id=log.app_user_id,
                    original_category=log.category,
                    claimed_category=claimed_cat,
                    status="PENDING",
                    snapshot_svg=log.snapshot_svg_or_url,
                    bbox_json=log.bbox_json,
                    reason=reason,
                )
            )
            created_counts["disputes"] += 1

    # 8. Seed 8 audit logs (only when empty)
    if db.scalar(select(AuditLog.id).limit(1)) is None:
        seed_audit_events = [
            ("SYSTEM_BOOTSTRAP", "system", "platform", {"version": "1.0.0"}),
            ("EMPLOYEE_ROSTER_SEEDED", "employee", "EMP-0001..EMP-0004", {"count": 4}),
            ("BIN_PROVISIONED", "bin", "BIN-01", {"location": "Academic Block — Main Lobby", "zone": "Zone A"}),
            ("HARDWARE_HEARTBEAT", "bin", "BIN-01", {"adapter": settings.HARDWARE_ADAPTER, "state": "ACTIVE"}),
            ("VISION_PROVIDER_CONFIGURED", "vision", settings.VISION_PROVIDER, {"model": settings.GEMINI_MODEL}),
            ("RATE_CARD_INITIALIZED", "rate_card", "ALL", {"metal_inr": 2.00, "non_bio_inr": 0.50, "bio_inr": 0.10}),
            ("TIER_RULES_INITIALIZED", "tier_rule", "ALL", {"tiers": ["GOLD", "SILVER", "STANDARD"]}),
            ("DISPUTE_QUEUE_READY", "dispute", "DSP-0001..DSP-0003", {"pending": 3}),
        ]
        for action, target_type, target_id, details in seed_audit_events:
            db.add(
                AuditLog(
                    actor_employee_id=admin_emp.id if admin_emp else None,
                    actor_code=admin_emp.employee_code if admin_emp else "SYSTEM",
                    action=action,
                    target_type=target_type,
                    target_id=target_id,
                    details_json=details,
                )
            )
            created_counts["audit_logs"] += 1

    db.commit()
    return created_counts
