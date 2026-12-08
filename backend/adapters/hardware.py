"""Typed physical hardware adapter abstraction and implementations."""

from abc import ABC, abstractmethod
from datetime import datetime, timezone

from backend.config import settings
from backend.models.enums import WASTE_CATEGORY_ANGLES, WasteCategory


class BaseHardwareAdapter(ABC):
    """Abstract base class for smart bin microcontroller and actuator adapters."""

    @property
    @abstractmethod
    def adapter_name(self) -> str:
        """Return canonical adapter identifier."""

    @abstractmethod
    def send_command(self, bin_code: str, command_type: str, payload: dict) -> dict:
        """Dispatch a control command to the bin hardware."""

    @abstractmethod
    def read_telemetry(self, bin_code: str) -> dict:
        """Read current sensor telemetry snapshot from the hardware backend."""

    def rotate_chute(self, bin_code: str, category: WasteCategory) -> dict:
        """Rotate the segregation stepper motor to the angle mapped for WasteCategory."""
        angle = WASTE_CATEGORY_ANGLES[category]
        return self.send_command(
            bin_code,
            "ROTATE_CHUTE",
            {"category": category.value, "angle_deg": angle},
        )


class SimulatorHardwareAdapter(BaseHardwareAdapter):
    """Deterministic in-process simulator adapter for local development and tests."""

    @property
    def adapter_name(self) -> str:
        return "simulator"

    def send_command(self, bin_code: str, command_type: str, payload: dict) -> dict:
        return {
            "adapter": self.adapter_name,
            "bin_code": bin_code,
            "command_type": command_type,
            "payload": payload,
            "status": "ACKED",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    def read_telemetry(self, bin_code: str) -> dict:
        return {
            "adapter": self.adapter_name,
            "bin_code": bin_code,
            "status": "ONLINE",
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }


class SerialArduinoAdapter(BaseHardwareAdapter):
    """Protocol stub for USB/UART Arduino Uno/Mega stepper and ultrasonic controller."""

    def __init__(self, port: str | None = None, baudrate: int | None = None) -> None:
        self.port = port or settings.SERIAL_PORT
        self.baudrate = baudrate or settings.SERIAL_BAUDRATE

    @property
    def adapter_name(self) -> str:
        return "serial"

    def format_frame(self, bin_code: str, command_type: str, payload: dict) -> str:
        """Format a newline-delimited serial protocol frame."""
        angle = payload.get("angle_deg", "")
        return f"{bin_code}|{command_type}|{angle}\n"

    def send_command(self, bin_code: str, command_type: str, payload: dict) -> dict:
        _frame = self.format_frame(bin_code, command_type, payload)
        raise RuntimeError(
            f"SerialArduinoAdapter cannot transmit to {self.port} ({self.baudrate} baud): "
            "physical serial device not connected"
        )

    def read_telemetry(self, bin_code: str) -> dict:
        raise RuntimeError(
            f"SerialArduinoAdapter cannot read {bin_code} from {self.port}: "
            "physical serial device not connected"
        )


class MqttEsp32Adapter(BaseHardwareAdapter):
    """Protocol stub for ESP32 Wi-Fi MQTT telemetry and command topics."""

    def __init__(self, broker_url: str | None = None) -> None:
        self.broker_url = broker_url or settings.MQTT_BROKER_URL

    @property
    def adapter_name(self) -> str:
        return "mqtt"

    def command_topic(self, bin_code: str) -> str:
        """Return canonical MQTT command topic for a bin."""
        return f"smartbin/{bin_code}/commands"

    def send_command(self, bin_code: str, command_type: str, payload: dict) -> dict:
        _topic = self.command_topic(bin_code)
        raise RuntimeError(
            f"MqttEsp32Adapter cannot publish {command_type} to {self.broker_url}: "
            "MQTT broker connection not configured"
        )

    def read_telemetry(self, bin_code: str) -> dict:
        raise RuntimeError(
            f"MqttEsp32Adapter cannot subscribe {bin_code} on {self.broker_url}: "
            "MQTT broker connection not configured"
        )


def get_hardware_adapter(adapter_name: str | None = None) -> BaseHardwareAdapter:
    """Instantiate the configured hardware adapter implementation."""
    selected = (adapter_name or settings.HARDWARE_ADAPTER).strip().lower()
    if selected == "simulator":
        return SimulatorHardwareAdapter()
    if selected == "serial":
        return SerialArduinoAdapter()
    if selected == "mqtt":
        return MqttEsp32Adapter()
    raise ValueError(f"Unsupported HARDWARE_ADAPTER '{selected}'. Expected simulator, serial, or mqtt.")
