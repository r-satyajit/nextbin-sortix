"""Tests for AI vision adapters, bounding boxes, runtime switching, and RBAC."""

import io

from fastapi.testclient import TestClient
from PIL import Image

from backend.models import WasteCategory
from backend.tests.conftest import login_as


def _sample_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(16, 185, 129))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_mock_vision_classify_returns_valid_category_and_bbox(client: TestClient) -> None:
    """MockVisionProvider returns valid WasteCategory, confidence, INR rate, and 0..1000 bbox."""
    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    resp = client.post(
        "/api/v1/vision/classify",
        headers=reviewer_headers,
        files={"file": ("aluminum_can.jpg", _sample_jpeg_bytes(), "image/jpeg")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["provider"] == "mock"
    assert body["category"] == WasteCategory.METAL.value
    assert body["chute_angle_deg"] == 180
    assert body["estimated_value_inr"] == 2.00
    assert isinstance(body["run_id"], int) and body["run_id"] > 0
    assert isinstance(body["latency_ms"], int) and body["latency_ms"] >= 0
    assert 0.0 <= body["confidence"] <= 1.0
    bbox = body["bounding_box"]
    assert len(bbox) == 4
    assert all(0 <= coord <= 1000 for coord in bbox)
    assert bbox[0] < bbox[2] and bbox[1] < bbox[3]


def test_provider_switching_gemini_503_yolo_501_and_422(client: TestClient) -> None:
    """Verify runtime switching, 503 when Gemini lacks API key, 501 for YOLO, and 422 for unknown."""
    reviewer_headers = login_as(client, "reviewer@smartbin.io")

    status_resp = client.get("/api/v1/vision/provider", headers=reviewer_headers)
    assert status_resp.status_code == 200
    assert status_resp.json()["active_provider"] == "mock"

    # Switch to gemini without GEMINI_API_KEY -> classify returns 503
    sw_gem = client.put(
        "/api/v1/vision/provider",
        headers=reviewer_headers,
        json={"provider": "gemini"},
    )
    assert sw_gem.status_code == 200
    assert sw_gem.json()["active_provider"] == "gemini"
    assert sw_gem.json()["is_configured"] is False

    gem_classify = client.post(
        "/api/v1/vision/classify",
        headers=reviewer_headers,
        files={"file": ("test.jpg", _sample_jpeg_bytes(), "image/jpeg")},
    )
    assert gem_classify.status_code == 503
    assert gem_classify.json()["detail"] == "GEMINI_API_KEY is not configured for gemini vision provider"

    # Switch to yolo -> classify returns 501
    sw_yolo = client.put(
        "/api/v1/vision/provider",
        headers=reviewer_headers,
        json={"provider": "yolo"},
    )
    assert sw_yolo.status_code == 200
    assert sw_yolo.json()["active_provider"] == "yolo"

    yolo_classify = client.post(
        "/api/v1/vision/classify",
        headers=reviewer_headers,
        files={"file": ("test.jpg", _sample_jpeg_bytes(), "image/jpeg")},
    )
    assert yolo_classify.status_code == 501
    assert (
        yolo_classify.json()["detail"]
        == "YoloVisionProvider inference requires local ONNX/Ultralytics weights (not installed)"
    )

    # Unsupported provider -> 422 listing mock, gemini, yolo
    bad_sw = client.put(
        "/api/v1/vision/provider",
        headers=reviewer_headers,
        json={"provider": "openai_vision"},
    )
    assert bad_sw.status_code == 422
    assert "mock, gemini, yolo" in bad_sw.json()["detail"]


def test_vision_provider_switch_rbac_enforced(client: TestClient) -> None:
    """FIELD_STAFF and FINANCE_MANAGER receive 403 when trying to switch vision provider."""
    for email in ("field@smartbin.io", "finance@smartbin.io"):
        headers = login_as(client, email)
        resp = client.put(
            "/api/v1/vision/provider",
            headers=headers,
            json={"provider": "gemini"},
        )
        assert resp.status_code == 403
        assert resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN or AI_REVIEWER role"


def test_vision_runs_persistence_rbac_and_linked_simulate_drop(client: TestClient) -> None:
    """Classify persists VisionRun, GET /vision/runs enforces RBAC, and simulate-drop updates outcome."""
    reviewer_headers = login_as(client, "reviewer@smartbin.io")
    field_headers = login_as(client, "field@smartbin.io")
    finance_headers = login_as(client, "finance@smartbin.io")

    # Classify banana peel -> BIODEGRADABLE (0 deg)
    classify_resp = client.post(
        "/api/v1/vision/classify",
        headers=reviewer_headers,
        files={"file": ("banana_peel.jpg", _sample_jpeg_bytes(), "image/jpeg")},
    )
    assert classify_resp.status_code == 200
    classified = classify_resp.json()
    assert classified["category"] == WasteCategory.BIODEGRADABLE.value
    assert classified["chute_angle_deg"] == 0
    run_id = classified["run_id"]

    # FINANCE_MANAGER cannot list vision runs
    runs_403 = client.get("/api/v1/vision/runs", headers=finance_headers)
    assert runs_403.status_code == 403
    assert runs_403.json()["detail"] == "Access denied. Requires SUPER_ADMIN, FIELD_STAFF, or AI_REVIEWER role"

    # FIELD_STAFF and AI_REVIEWER can list runs
    runs_resp = client.get("/api/v1/vision/runs?limit=10", headers=field_headers)
    assert runs_resp.status_code == 200
    runs = runs_resp.json()
    assert len(runs) >= 1
    assert runs[0]["id"] == run_id
    assert runs[0]["routing_outcome"] == "INSPECTED"
    assert runs[0]["actor_code"] == "EMP-0003"

    # FIELD_STAFF commits drop for USR-0001 linked to run_id
    drop_resp = client.post(
        "/api/v1/bins/BIN-01/simulate-drop",
        headers=field_headers,
        json={
            "category": classified["category"],
            "fill_delta": 5.0,
            "object_name": classified["object_name"],
            "confidence": classified["confidence"],
            "user_code": "USR-0001",
            "bbox": classified["bounding_box"],
            "vision_run_id": run_id,
        },
    )
    assert drop_resp.status_code == 200
    drop_body = drop_resp.json()
    assert drop_body["bin"]["fill_biodegradable"] == 37.0

    # Verify VisionRun updated to DROPPED with disposal_log_id
    runs_after = client.get("/api/v1/vision/runs?limit=10", headers=reviewer_headers).json()
    updated_run = next(r for r in runs_after if r["id"] == run_id)
    assert updated_run["routing_outcome"] == "DROPPED"
    assert updated_run["bin_code"] == "BIN-01"
    assert updated_run["disposal_log_id"] == drop_body["disposal_log_id"]
