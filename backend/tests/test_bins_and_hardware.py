"""Tests for hardware adapters, bin safety state machine, device auth, RBAC, and WebSocket hub."""

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.adapters.hardware import (
    MqttEsp32Adapter,
    SerialArduinoAdapter,
    SimulatorHardwareAdapter,
    get_hardware_adapter,
)
from backend.config import settings
from backend.models import WasteCategory
from backend.tests.conftest import login_as


def test_hardware_adapters_and_stepper_angles() -> None:
    """Verify SimulatorHardwareAdapter angle mappings and Serial/MQTT protocol stubs."""
    sim = get_hardware_adapter("simulator")
    assert isinstance(sim, SimulatorHardwareAdapter)
    assert sim.adapter_name == "simulator"

    expected_angles = {
        WasteCategory.BIODEGRADABLE: 0,
        WasteCategory.NON_BIODEGRADABLE: 90,
        WasteCategory.METAL: 180,
        WasteCategory.NON_SEGREGATABLE: 270,
    }
    for cat, angle in expected_angles.items():
        res = sim.rotate_chute("BIN-01", cat)
        assert res["status"] == "ACKED"
        assert res["payload"]["angle_deg"] == angle

    serial_adapter = get_hardware_adapter("serial")
    assert isinstance(serial_adapter, SerialArduinoAdapter)
    assert serial_adapter.format_frame("BIN-01", "ROTATE_CHUTE", {"angle_deg": 180}) == "BIN-01|ROTATE_CHUTE|180\n"
    with pytest.raises(RuntimeError):
        serial_adapter.send_command("BIN-01", "POWER_ON", {})

    mqtt_adapter = get_hardware_adapter("mqtt")
    assert isinstance(mqtt_adapter, MqttEsp32Adapter)
    assert mqtt_adapter.command_topic("BIN-01") == "smartbin/BIN-01/commands"
    with pytest.raises(RuntimeError):
        mqtt_adapter.send_command("BIN-01", "POWER_ON", {})


def test_bin_overflow_shutdown_unlock_reset_lock_and_manual_power(client: TestClient) -> None:
    """Verify full bin state machine transitions and 409 safety lockouts."""
    field_headers = login_as(client, "field@smartbin.io")
    device_headers = {"X-Device-Key": settings.SEED_BIN_DEVICE_KEY}

    # 1. Hardware telemetry pushes METAL to 100% -> automatic FULL_SHUTDOWN
    tel_resp = client.post(
        "/api/v1/hardware/bins/BIN-01/telemetry",
        headers=device_headers,
        json={"fills": {"METAL": 100.0}},
    )
    assert tel_resp.status_code == 200
    assert tel_resp.json()["state"] == "FULL_SHUTDOWN"
    assert tel_resp.json()["fill_metal"] == 100.0

    # 2. Power on is rejected with exact 409 message while METAL is 100%
    power_on_blocked = client.post(
        "/api/v1/bins/BIN-01/power",
        headers=field_headers,
        json={"action": "on"},
    )
    assert power_on_blocked.status_code == 409
    assert (
        power_on_blocked.json()["detail"]
        == "BIN-01 locked: METAL reached 100%. Swap bag to restore power"
    )

    # 3. Reset bags rejected before unlock
    reset_before_unlock = client.post(
        "/api/v1/bins/BIN-01/reset-bags",
        headers=field_headers,
        json={"categories": ["METAL"]},
    )
    assert reset_before_unlock.status_code == 409
    assert (
        reset_before_unlock.json()["detail"]
        == "Bin must be unlocked for service before resetting bags"
    )

    # 4. Unlock bin -> SERVICE_UNLOCKED
    unlock_resp = client.post("/api/v1/bins/BIN-01/unlock", headers=field_headers)
    assert unlock_resp.status_code == 200
    assert unlock_resp.json()["state"] == "SERVICE_UNLOCKED"

    # 5. Premature lock while METAL is still 100% -> 409
    premature_lock = client.post("/api/v1/bins/BIN-01/lock", headers=field_headers)
    assert premature_lock.status_code == 409
    assert (
        premature_lock.json()["detail"]
        == "BIN-01 locked: METAL reached 100%. Swap bag to restore power"
    )

    # 6. Reset METAL bag -> 0.0%, then lock -> ACTIVE
    reset_resp = client.post(
        "/api/v1/bins/BIN-01/reset-bags",
        headers=field_headers,
        json={"categories": ["METAL"]},
    )
    assert reset_resp.status_code == 200
    assert reset_resp.json()["fill_metal"] == 0.0

    lock_resp = client.post("/api/v1/bins/BIN-01/lock", headers=field_headers)
    assert lock_resp.status_code == 200
    assert lock_resp.json()["state"] == "ACTIVE"

    # 7. Manual power off -> MANUALLY_OFF, then power on -> ACTIVE
    off_resp = client.post(
        "/api/v1/bins/BIN-01/power",
        headers=field_headers,
        json={"action": "off"},
    )
    assert off_resp.status_code == 200
    assert off_resp.json()["state"] == "MANUALLY_OFF"

    on_resp = client.post(
        "/api/v1/bins/BIN-01/power",
        headers=field_headers,
        json={"action": "on"},
    )
    assert on_resp.status_code == 200
    assert on_resp.json()["state"] == "ACTIVE"


def test_hardware_device_key_auth_and_drop_confirm(client: TestClient) -> None:
    """Verify X-Device-Key 401 rejections and valid 200 heartbeat/drop-confirm/commands."""
    bad_headers = {"X-Device-Key": "wrong-key"}
    assert client.post("/api/v1/hardware/bins/BIN-01/heartbeat").status_code == 401
    assert (
        client.post("/api/v1/hardware/bins/BIN-01/heartbeat", headers=bad_headers).json()["detail"]
        == "Invalid device API key"
    )
    assert client.get("/api/v1/hardware/bins/BIN-01/commands", headers=bad_headers).status_code == 401

    good_headers = {"X-Device-Key": settings.SEED_BIN_DEVICE_KEY}
    hb = client.post("/api/v1/hardware/bins/BIN-01/heartbeat", headers=good_headers)
    assert hb.status_code == 200
    assert hb.json()["status"] == "ok"

    drop = client.post(
        "/api/v1/hardware/bins/BIN-01/drop-confirm",
        headers=good_headers,
        json={
            "category": "BIODEGRADABLE",
            "fill_delta": 6.0,
            "object_name": "Orange Peel",
            "confidence": 0.94,
        },
    )
    assert drop.status_code == 200
    assert drop.json()["bin"]["fill_biodegradable"] == 38.0
    assert drop.json()["disposal_log_id"] > 0

    cmds = client.get("/api/v1/hardware/bins/BIN-01/commands", headers=good_headers)
    assert cmds.status_code == 200
    assert isinstance(cmds.json(), list)


def test_bin_control_rbac_and_hash_protection(client: TestClient) -> None:
    """Verify non-field/non-admin roles get 403 and raw device key hashes are never exposed."""
    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    finance_headers = login_as(client, "finance@smartbin.io")

    for headers in (reviewer_headers, finance_headers):
        resp = client.post(
            "/api/v1/bins/BIN-01/power",
            headers=headers,
            json={"action": "off"},
        )
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FIELD_STAFF role"

    bin_detail = client.get("/api/v1/bins/BIN-01", headers=reviewer_headers)
    assert bin_detail.status_code == 200
    data = bin_detail.json()
    assert "device_key_hash" not in data
    assert data["device_key_prefix"] is None


def test_websocket_telemetry_auth_and_broadcast(client: TestClient) -> None:
    """Unauthenticated WS closes with 1008; authenticated WS receives live bin events."""
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with client.websocket_connect("/api/v1/ws/telemetry"):
            pass
    assert exc_info.value.code == 1008

    with pytest.raises(WebSocketDisconnect) as exc_bad:
        with client.websocket_connect("/api/v1/ws/telemetry?token=invalid-jwt"):
            pass
    assert exc_bad.value.code == 1008

    field_headers = login_as(client, "field@smartbin.io")
    token = field_headers["Authorization"].split(" ", 1)[1]

    with client.websocket_connect(f"/api/v1/ws/telemetry?token={token}") as ws:
        resp = client.post(
            "/api/v1/bins/BIN-01/power",
            headers=field_headers,
            json={"action": "off"},
        )
        assert resp.status_code == 200
        event_msg = ws.receive_json()
        assert event_msg["event"] == "bin.state_changed"
        assert "timestamp" in event_msg
        assert event_msg["data"]["bin_code"] == "BIN-01"
        assert event_msg["data"]["state"] == "MANUALLY_OFF"


def test_simulate_fills_drops_and_history_endpoints(client: TestClient) -> None:
    """Verify SUPER_ADMIN simulate-fills 100% shutdown, drop category filter, and bin history RBAC."""
    admin_headers = login_as(client, "admin@smartbin.io")
    field_headers = login_as(client, "field@smartbin.io")
    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    finance_headers = login_as(client, "finance@smartbin.io")

    for non_admin in (field_headers, reviewer_headers, finance_headers):
        forbidden = client.post(
            "/api/v1/bins/BIN-01/simulate-fills",
            headers=non_admin,
            json={"fill_metal": 90.0},
        )
        assert forbidden.status_code == 403
        assert forbidden.json()["detail"] == "Access denied. Requires SUPER_ADMIN role"

    bad_range = client.post(
        "/api/v1/bins/BIN-01/simulate-fills",
        headers=admin_headers,
        json={"fill_metal": 125.0},
    )
    assert bad_range.status_code == 422

    sim_resp = client.post(
        "/api/v1/bins/BIN-01/simulate-fills",
        headers=admin_headers,
        json={
            "fill_biodegradable": 45.0,
            "fill_non_biodegradable": 60.0,
            "fill_metal": 100.0,
            "fill_non_segregatable": 20.0,
        },
    )
    assert sim_resp.status_code == 200
    assert sim_resp.json()["state"] == "FULL_SHUTDOWN"
    assert sim_resp.json()["fill_metal"] == 100.0

    assert client.get("/api/v1/bins/BIN-01/drops").status_code == 401
    metal_drops = client.get(
        "/api/v1/bins/BIN-01/drops?category=METAL&limit=10",
        headers=reviewer_headers,
    )
    assert metal_drops.status_code == 200
    drops_data = metal_drops.json()
    assert len(drops_data) >= 1
    assert all(row["category"] == "METAL" for row in drops_data)

    for forbidden_hist in (reviewer_headers, finance_headers):
        hist_403 = client.get("/api/v1/bins/BIN-01/history", headers=forbidden_hist)
        assert hist_403.status_code == 403
        assert hist_403.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FIELD_STAFF role"

    hist_ok = client.get("/api/v1/bins/BIN-01/history", headers=field_headers)
    assert hist_ok.status_code == 200
    actions = [row["action"] for row in hist_ok.json()]
    assert "BIN_SIMULATED_FILLS" in actions
    assert "BIN_FULL_SHUTDOWN" in actions


def test_simulate_drop_rbac_and_lockout_guards(client: TestClient) -> None:
    """Verify simulate-drop 403 RBAC and 409 lockouts for MANUALLY_OFF and FULL_SHUTDOWN."""
    admin_headers = login_as(client, "admin@smartbin.io")
    field_headers = login_as(client, "field@smartbin.io")
    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    finance_headers = login_as(client, "finance@smartbin.io")

    for forbidden in (reviewer_headers, finance_headers):
        resp = client.post(
            "/api/v1/bins/BIN-01/simulate-drop",
            headers=forbidden,
            json={"category": "METAL", "object_name": "Soda Can"},
        )
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or FIELD_STAFF role"

    # Turn bin off manually -> simulate-drop blocked with 409
    off_resp = client.post(
        "/api/v1/bins/BIN-01/power",
        headers=admin_headers,
        json={"action": "off"},
    )
    assert off_resp.status_code == 200
    blocked_off = client.post(
        "/api/v1/bins/BIN-01/simulate-drop",
        headers=field_headers,
        json={"category": "METAL", "object_name": "Soda Can"},
    )
    assert blocked_off.status_code == 409
    assert blocked_off.json()["detail"] == "BIN-01 is MANUALLY_OFF and cannot accept disposals"

    # Restore ACTIVE then push METAL to 100% -> FULL_SHUTDOWN 409 lockout
    assert client.post("/api/v1/bins/BIN-01/power", headers=admin_headers, json={"action": "on"}).status_code == 200
    assert (
        client.post(
            "/api/v1/bins/BIN-01/simulate-fills",
            headers=admin_headers,
            json={"fill_metal": 100.0},
        ).status_code
        == 200
    )
    blocked_full = client.post(
        "/api/v1/bins/BIN-01/simulate-drop",
        headers=field_headers,
        json={"category": "METAL", "object_name": "Soda Can"},
    )
    assert blocked_full.status_code == 409
    assert blocked_full.json()["detail"] == "BIN-01 locked: METAL reached 100%. Swap bag to restore power"
