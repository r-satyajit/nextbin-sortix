"""JWT-authenticated real-time WebSocket telemetry broadcast hub."""

from datetime import datetime, timezone

from fastapi import HTTPException, WebSocket, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.employee import Employee
from backend.services.auth_service import decode_access_token


class WebSocketHub:
    """In-process registry of authenticated WebSocket telemetry subscribers."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    @property
    def active_count(self) -> int:
        """Return number of currently connected clients."""
        return len(self._connections)

    async def connect(self, websocket: WebSocket) -> None:
        """Accept and register an already-authenticated WebSocket connection."""
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        """Remove a WebSocket client on disconnect."""
        self._connections.discard(websocket)

    async def broadcast(self, event: str, data: dict) -> None:
        """Broadcast a structured JSON event to all active subscribers."""
        if not self._connections:
            return
        message = {
            "event": event,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": data,
        }
        stale: list[WebSocket] = []
        for ws in list(self._connections):
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self._connections.discard(ws)


ws_hub = WebSocketHub()


def _extract_ws_token(websocket: WebSocket) -> str | None:
    """Extract JWT bearer token from ?token= query parameter or Authorization header."""
    query_token = websocket.query_params.get("token")
    if query_token:
        return query_token.strip()
    auth_header = websocket.headers.get("authorization")
    if auth_header and auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip()
    return None


async def authenticate_websocket(websocket: WebSocket, db: Session) -> Employee | None:
    """Validate JWT on WebSocket handshake; close with 1008 if invalid or inactive."""
    token = _extract_ws_token(websocket)
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Not authenticated")
        return None

    try:
        payload = decode_access_token(token)
    except HTTPException:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Not authenticated")
        return None

    employee_code = payload.get("sub")
    if not employee_code:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Not authenticated")
        return None

    employee = db.scalar(select(Employee).where(Employee.employee_code == employee_code))
    if employee is None or not employee.is_active:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Not authenticated")
        return None

    return employee
