"""Staff authentication API (first-run admin claim, scrypt verification, HS256 JWT issuance)."""

from __future__ import annotations

import hmac
import logging
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db_postgres import get_session_factory
from app.core.rate_limit import limiter
from app.core.security import (
    ALLOWED_STAFF_ROLES,
    StaffClaims,
    create_staff_jwt,
    hash_password,
    revoke_token,
    verify_password,
    verify_staff_auth,
)
from app.models.sql_models import StaffCredential

router = APIRouter(prefix="/api/auth", tags=["auth"])
logger = logging.getLogger("signbridge.auth")

# In-memory fallback store used only when PostgreSQL DATABASE_URL is unset.
_MEM_CREDENTIALS: dict[str, dict[str, object]] = {}


class AuthStatusResponse(BaseModel):
    configured: bool
    setup_required: bool
    source: Literal["env", "database", "memory", "unconfigured"]
    default_admin_id: str


class SetupAdminRequest(BaseModel):
    staff_id: str = Field(..., min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    staff_id: str = Field(..., min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    role: Literal["officer", "staff", "admin"] = Field(default="officer")
    password: str = Field(..., min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: int
    staff_id: str
    role: str


class MeResponse(BaseModel):
    staff_id: str
    role: str
    expires_at: int


async def _has_claimed_credential() -> tuple[bool, Literal["database", "memory"] | None]:
    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            result = await session.execute(select(StaffCredential.id).limit(1))
            if result.scalar_one_or_none() is not None:
                return True, "database"
            return False, None
    if _MEM_CREDENTIALS:
        return True, "memory"
    return False, None


async def _get_credential_record(staff_id: str) -> dict[str, object] | None:
    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            row = (
                await session.execute(
                    select(StaffCredential).where(StaffCredential.staff_id == staff_id)
                )
            ).scalar_one_or_none()
            if row is not None:
                return {
                    "staff_id": row.staff_id,
                    "role": row.role,
                    "password_hash": row.password_hash,
                }
            # Fall back to the claimed bootstrap admin record if present so other officers share it
            # only if no per-staff credential exists.
            return None
    rec = _MEM_CREDENTIALS.get(staff_id)
    if rec:
        return rec
    return None


@router.get("/status", response_model=AuthStatusResponse)
async def auth_status() -> AuthStatusResponse:
    """Report whether staff authentication is configured or needs first-run setup."""
    settings = get_settings()
    if settings.staff_admin_password:
        return AuthStatusResponse(
            configured=True,
            setup_required=False,
            source="env",
            default_admin_id=settings.staff_admin_id,
        )
    has_claimed, source = await _has_claimed_credential()
    if has_claimed and source:
        return AuthStatusResponse(
            configured=True,
            setup_required=False,
            source=source,
            default_admin_id=settings.staff_admin_id,
        )
    return AuthStatusResponse(
        configured=False,
        setup_required=True,
        source="unconfigured",
        default_admin_id=settings.staff_admin_id,
    )


@router.post("/setup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def setup_first_admin(request: Request, body: SetupAdminRequest) -> TokenResponse:
    """One-time bootstrap claiming the initial staff admin password; locks permanently once set."""
    del request
    settings = get_settings()
    if settings.staff_admin_password:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Staff authentication is already configured by server environment.",
        )

    has_claimed, _ = await _has_claimed_credential()
    if has_claimed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Initial staff admin account has already been claimed.",
        )

    pw_hash = hash_password(body.password)
    staff_id = body.staff_id.strip()

    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            existing = (
                await session.execute(select(StaffCredential.id).limit(1))
            ).scalar_one_or_none()
            if existing is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Initial staff admin account has already been claimed.",
                )
            now = datetime.now(UTC)
            cred = StaffCredential(
                id=f"CRD-{uuid.uuid4().hex[:10].upper()}",
                staff_id=staff_id,
                role="admin",
                password_hash=pw_hash,
                is_bootstrap=True,
                created_at=now,
                updated_at=now,
            )
            session.add(cred)
            await session.commit()
    else:
        _MEM_CREDENTIALS[staff_id] = {
            "staff_id": staff_id,
            "role": "admin",
            "password_hash": pw_hash,
        }

    logger.info("Initial staff admin credential claimed for staff_id=%s", staff_id)
    token, claims = create_staff_jwt(staff_id=staff_id, role="admin")
    return TokenResponse(
        access_token=token,
        expires_at=claims.exp,
        staff_id=claims.staff_id,
        role=claims.role,
    )


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login_staff(request: Request, body: LoginRequest) -> TokenResponse:
    """Authenticate an authorized staff member and issue a signed HS256 JWT."""
    del request
    settings = get_settings()
    staff_id = body.staff_id.strip()
    requested_role = body.role.strip().lower()
    if requested_role not in ALLOWED_STAFF_ROLES:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid staff role.")

    authenticated_role: str | None = None

    # Configured environment passcode ALWAYS overrides any claimed fallback hash.
    if settings.staff_admin_password:
        if hmac.compare_digest(body.password, settings.staff_admin_password):
            authenticated_role = requested_role
    else:
        rec = await _get_credential_record(staff_id)
        if rec and verify_password(body.password, str(rec["password_hash"])):
            authenticated_role = str(rec["role"])
        elif not rec:
            # Check if a claimed bootstrap admin hash exists to return clear 401 vs 503.
            has_claimed, _ = await _has_claimed_credential()
            if not has_claimed:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Staff authentication is not configured yet. Complete first-run setup.",
                )

    if authenticated_role is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid staff ID or passcode.",
        )

    token, claims = create_staff_jwt(staff_id=staff_id, role=authenticated_role)
    return TokenResponse(
        access_token=token,
        expires_at=claims.exp,
        staff_id=claims.staff_id,
        role=claims.role,
    )


@router.get("/me", response_model=MeResponse)
async def auth_me(claims: StaffClaims = Depends(verify_staff_auth)) -> MeResponse:
    """Return the authenticated staff member's identity claims."""
    return MeResponse(staff_id=claims.staff_id, role=claims.role, expires_at=claims.exp)


@router.post("/logout")
async def logout_staff(claims: StaffClaims = Depends(verify_staff_auth)) -> dict[str, bool]:
    """Revoke the current staff JWT for immediate sign-out."""
    revoke_token(claims.jti, claims.exp)
    return {"revoked": True}
