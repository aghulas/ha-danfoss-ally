"""Shared operation primitives: errors, admin check and target resolution."""

from __future__ import annotations

from homeassistant.core import HomeAssistant


class OperationError(Exception):
    """Error carrying a stable contract code (§5.4), translated by the wrappers."""

    def __init__(
        self,
        code: str,
        message: str | None = None,
        errors: list[dict] | None = None,
        day: str | None = None,
    ) -> None:
        self.code = code
        self.errors = errors
        self.day = day
        super().__init__(message or code)


async def ensure_admin(hass: HomeAssistant, user_id: str | None) -> None:
    """Refuse a non-admin user (contract §5.2). None = internal call (automation), allowed."""
    if user_id is None:
        return
    user = await hass.auth.async_get_user(user_id)
    if user is None or not user.is_admin:
        raise OperationError("not_admin", "write reserved for administrators")


def _room_target(target: dict) -> str:
    if target.get("type") != "room":
        raise OperationError("unknown_room", "this action targets a room")
    return str(target.get("id"))
