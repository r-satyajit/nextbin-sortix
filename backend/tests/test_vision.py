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
    assert body["estimated_value_inr"] == 2.00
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
