"""Cryptographic authentication, RBAC, password hashing, and webhook verification helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any

from fastapi import Header, HTTPException, status

from app.core.config import get_settings

ALLOWED_STAFF_ROLES = frozenset({"staff", "admin", "officer"})
_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32

# In-memory revoked token IDs for clean server-side logout within the process.
_REVOKED_JTIS: dict[str, int] = {}


@dataclass(frozen=True)
class StaffClaims:
    """Verified staff identity extracted from a signed JWT."""

    staff_id: str
    role: str
    jti: str
    exp: int


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode((data + padding).encode("ascii"))


def hash_password(password: str) -> str:
    """Hash a password using scrypt with a per-password random salt."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${_b64url_encode(salt)}${_b64url_encode(derived)}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored scrypt hash using constant-time compare."""
    try:
        scheme, n_s, r_s, p_s, salt_b64, hash_b64 = stored_hash.split("$", 5)
        if scheme != "scrypt":
            return False
        salt = _b64url_decode(salt_b64)
        expected = _b64url_decode(hash_b64)
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=int(n_s),
            r=int(r_s),
            p=int(p_s),
            dklen=len(expected),
        )
        return hmac.compare_digest(derived, expected)
    except (ValueError, TypeError):
        return False


def _cleanup_revoked_jtis(now: int) -> None:
    expired = [jti for jti, exp in _REVOKED_JTIS.items() if exp <= now]
    for jti in expired:
        _REVOKED_JTIS.pop(jti, None)


def revoke_token(jti: str, exp: int) -> None:
    """Mark a JWT ID revoked until its expiry timestamp."""
    now = int(time.time())
    _cleanup_revoked_jtis(now)
    if exp > now:
        _REVOKED_JTIS[jti] = exp


def create_staff_jwt(
    staff_id: str,
    role: str,
    ttl_minutes: int | None = None,
) -> tuple[str, StaffClaims]:
    """Sign an HS256 JWT with issuer, audience, expiry, and unique jti."""
    clean_id = staff_id.strip()
    clean_role = role.strip().lower()
    if not clean_id or len(clean_id) > 64:
        raise ValueError("staff_id must be between 1 and 64 characters.")
    if clean_role not in ALLOWED_STAFF_ROLES:
        raise ValueError("Unsupported staff role.")

    settings = get_settings()
    now = int(time.time())
    ttl_sec = (ttl_minutes if ttl_minutes is not None else settings.jwt_ttl_minutes) * 60
    exp = now + ttl_sec
    jti = uuid.uuid4().hex

    header = {"alg": "HS256", "typ": "JWT"}
    payload: dict[str, Any] = {
        "sub": clean_id,
        "role": clean_role,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "iat": now,
        "exp": exp,
        "jti": jti,
    }
    signing_input = (
        f"{_b64url_encode(json.dumps(header, separators=(',', ':')).encode('utf-8'))}."
        f"{_b64url_encode(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"
    )
    signature = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()
    token = f"{signing_input}.{_b64url_encode(signature)}"
    return token, StaffClaims(staff_id=clean_id, role=clean_role, jti=jti, exp=exp)


def verify_staff_jwt(token: str) -> StaffClaims:
    """Validate HS256 JWT signature, issuer, audience, expiry, role, and revocation."""
    settings = get_settings()
    parts = token.strip().split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        )

    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}"
    expected_sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()

    try:
        provided_sig = _b64url_decode(sig_b64)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token signature encoding.",
        ) from exc

    if not hmac.compare_digest(provided_sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token signature.",
        )

    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload encoding.",
        ) from exc

    if header.get("alg") != "HS256":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unsupported token signing algorithm.",
        )

    now = int(time.time())
    _cleanup_revoked_jtis(now)

    exp = payload.get("exp")
    if not isinstance(exp, int) or exp <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        )
    if payload.get("iss") != settings.jwt_issuer or payload.get("aud") != settings.jwt_audience:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token issuer or audience mismatch.",
        )

    jti = str(payload.get("jti", ""))
    if not jti or jti in _REVOKED_JTIS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked.",
        )

    staff_id = str(payload.get("sub", "")).strip()
    role = str(payload.get("role", "")).strip().lower()
    if not staff_id or role not in ALLOWED_STAFF_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient staff role for this action.",
        )

    return StaffClaims(staff_id=staff_id, role=role, jti=jti, exp=exp)


def verify_staff_auth(authorization: str | None = Header(default=None)) -> StaffClaims:
    """Require a valid signed Bearer JWT on protected HITL staff endpoints."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer staff authentication token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Bearer staff authentication token required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return verify_staff_jwt(token)


def require_admin_role(claims: StaffClaims) -> StaffClaims:
    """Ensure the authenticated staff member holds the admin role."""
    if claims.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges are required for this action.",
        )
    return claims


def verify_webhook_secret(x_hitl_secret: str | None = Header(default=None)) -> None:
    """Verify shared webhook secret on n8n callback requests using constant-time compare."""
    expected = get_settings().hitl_webhook_secret
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="HITL webhook secret is not configured on the server.",
        )
    if not x_hitl_secret or not hmac.compare_digest(x_hitl_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing HITL webhook secret.",
        )


def verify_metrics_auth(authorization: str | None = Header(default=None)) -> None:
    """Protect /metrics with METRICS_TOKEN in production (or whenever configured)."""
    settings = get_settings()
    expected = settings.metrics_token
    if not expected:
        if settings.is_production:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Metrics access requires METRICS_TOKEN in production.",
            )
        return
    token = authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else ""
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing metrics bearer token.",
        )


def is_origin_allowed(origin: str | None) -> bool:
    """Verify WebSocket Origin against configured ALLOWED_ORIGINS."""
    if not origin:
        # Allow non-browser test clients in non-production; require origin in production.
        return not get_settings().is_production
    normalized = origin.strip().rstrip("/")
    allowed = get_settings().cors_origins
    if not get_settings().is_production and "*" in allowed:
        return True
    return normalized in allowed
