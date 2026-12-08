"""Typed AI vision adapter abstraction and Mock/Gemini/YOLO implementations."""

import hashlib
import json
from abc import ABC, abstractmethod

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, field_validator

from backend.config import settings
from backend.models.enums import WasteCategory


def clamp_bbox(coords: list[int | float]) -> list[int]:
    """Clamp and normalize [ymin, xmin, ymax, xmax] coordinates to integer 0..1000."""
    if len(coords) != 4:
        return [180, 220, 740, 760]
    ymin, xmin, ymax, xmax = [max(0, min(1000, int(round(v)))) for v in coords]
    if ymin >= ymax:
        ymin, ymax = max(0, min(980, ymin)), min(1000, max(20, ymin + 100))
    if xmin >= xmax:
        xmin, xmax = max(0, min(980, xmin)), min(1000, max(20, xmin + 100))
    return [ymin, xmin, ymax, xmax]


class VisionClassificationResult(BaseModel):
    """Structured waste classification output from any vision provider."""

    object_name: str
    category: WasteCategory
    confidence: float = Field(ge=0.0, le=1.0)
    bounding_box: list[int] = Field(min_length=4, max_length=4)
    provider: str
    raw_notes: str | None = None

    @field_validator("bounding_box")
    @classmethod
    def _validate_bbox(cls, value: list[int]) -> list[int]:
        return clamp_bbox(value)


class BaseVisionProvider(ABC):
    """Abstract base class for waste image classification providers."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Return canonical provider identifier."""

    @abstractmethod
    def is_configured(self) -> bool:
        """Return whether provider dependencies/credentials are ready."""

    @abstractmethod
    def classify_image(
        self,
        image_bytes: bytes,
        mime_type: str,
        filename: str | None = None,
    ) -> VisionClassificationResult:
        """Classify a waste item image and return normalized 0..1000 bounding box."""


class MockVisionProvider(BaseVisionProvider):
    """Deterministic offline vision provider for local dev and automated tests."""

    _PROFILES: tuple[tuple[WasteCategory, str, float, list[int]], ...] = (
        (WasteCategory.BIODEGRADABLE, "Banana Peel", 0.94, [240, 210, 690, 660]),
        (WasteCategory.NON_BIODEGRADABLE, "PET Water Bottle", 0.91, [140, 310, 780, 620]),
        (WasteCategory.METAL, "Aluminum Soda Can", 0.96, [190, 270, 710, 560]),
        (WasteCategory.NON_SEGREGATABLE, "Soiled Food Wrapper", 0.78, [220, 250, 680, 730]),
    )

    @property
    def provider_name(self) -> str:
        return "mock"

    def is_configured(self) -> bool:
        return True

    def classify_image(
        self,
        image_bytes: bytes,
        mime_type: str,
        filename: str | None = None,
    ) -> VisionClassificationResult:
        hint = (filename or "").lower()
        selected = None
        if any(k in hint for k in ("metal", "can", "tin", "aluminum", "steel")):
            selected = self._PROFILES[2]
        elif any(k in hint for k in ("bio", "banana", "apple", "peel", "food", "compost")):
            selected = self._PROFILES[0]
        elif any(k in hint for k in ("plastic", "bottle", "pet", "hdpe", "non_bio", "nonbio")):
            selected = self._PROFILES[1]
        elif any(k in hint for k in ("soiled", "dirty", "mixed", "non_seg", "nonseg")):
            selected = self._PROFILES[3]
        else:
            digest = hashlib.sha256(image_bytes).digest()
            selected = self._PROFILES[digest[0] % len(self._PROFILES)]

        category, object_name, confidence, bbox = selected
        return VisionClassificationResult(
            object_name=object_name,
            category=category,
            confidence=confidence,
            bounding_box=clamp_bbox(bbox),
            provider=self.provider_name,
            raw_notes=f"Deterministic mock classification ({mime_type})",
        )


class GeminiVisionProvider(BaseVisionProvider):
    """Google Gemini structured JSON vision classifier using google-genai."""

    @property
    def provider_name(self) -> str:
        return "gemini"

    def is_configured(self) -> bool:
        return bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())

    def classify_image(
        self,
        image_bytes: bytes,
        mime_type: str,
        filename: str | None = None,
    ) -> VisionClassificationResult:
        if not self.is_configured():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="GEMINI_API_KEY is not configured for gemini vision provider",
            )

        from google import genai
        from google.genai import types

        class _GeminiSchema(BaseModel):
            object_name: str
            category: WasteCategory
            confidence: float
            bounding_box: list[int]
            raw_notes: str | None = None

        prompt = (
            "Identify the primary waste item in this image and classify it into exactly one of: "
            "BIODEGRADABLE, NON_BIODEGRADABLE, METAL, NON_SEGREGATABLE. "
            "Return bounding_box as normalized integer [ymin, xmin, ymax, xmax] in range 0..1000."
        )
        client = genai.Client(api_key=settings.GEMINI_API_KEY.strip())
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                prompt,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=_GeminiSchema,
            ),
        )
        parsed = json.loads(response.text)
        return VisionClassificationResult(
            object_name=parsed["object_name"],
            category=WasteCategory(parsed["category"]),
            confidence=max(0.0, min(1.0, float(parsed["confidence"]))),
            bounding_box=clamp_bbox(parsed["bounding_box"]),
            provider=self.provider_name,
            raw_notes=parsed.get("raw_notes"),
        )


class YoloVisionProvider(BaseVisionProvider):
    """Typed stub for future local ONNX/Ultralytics YOLO inference."""

    @property
    def provider_name(self) -> str:
        return "yolo"

    def is_configured(self) -> bool:
        return False

    def classify_image(
        self,
        image_bytes: bytes,
        mime_type: str,
        filename: str | None = None,
    ) -> VisionClassificationResult:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="YoloVisionProvider inference requires local ONNX/Ultralytics weights (not installed)",
        )
