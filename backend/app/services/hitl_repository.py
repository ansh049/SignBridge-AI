"""Transactional repository for HITL drafts, audit events, callback idempotency, and webhook outbox.

Uses PostgreSQL (with SELECT ... FOR UPDATE row locking and atomic idempotency keys)
whenever DATABASE_URL is configured. Falls back to an asyncio.Lock-protected in-memory
store solely when running locally without DATABASE_URL.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db_mongo import get_mongo_db, log_session_event
from app.core.db_postgres import get_session_factory
from app.models.sql_models import (
    AgentDraft,
    ApprovalRecord,
    AuditEvent,
    ProcessedCallback,
    WebhookOutbox,
)
from app.services.n8n_client import trigger_hitl_webhook

logger = logging.getLogger("signbridge.hitl_repo")

DecisionType = Literal["approved", "edited", "rejected", "expired"]
FINAL_STATES = frozenset({"approved", "edited", "rejected", "executed", "failed", "expired"})

# Local fallback state (single-process development / tests when DATABASE_URL is unset)
_MEM_LOCK = asyncio.Lock()
_MEM_DRAFTS: dict[str, dict[str, Any]] = {}
_MEM_CALLBACK_KEYS: set[str] = set()
_MEM_OUTBOX: list[dict[str, Any]] = []


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.isoformat()


def _mirror_audit_mongo(event: dict[str, Any], session_id: str) -> None:
    db = get_mongo_db()
    if db is not None:
        try:
            db["audit_events"].insert_one(dict(event))
        except Exception as exc:  # noqa: BLE001
            logger.warning("MongoDB audit insert failed: %s", exc)
    log_session_event(event["event_type"], session_id, {"draft_id": event["resource_id"], "actor": event["actor"]})


def _serialize_audit(ev: AuditEvent) -> dict[str, Any]:
    return {
        "id": ev.id,
        "event_type": ev.event_type,
        "actor": ev.actor,
        "resource_id": ev.resource_id,
        "metadata": ev.event_metadata or {},
        "timestamp": _iso(ev.created_at),
    }


def _serialize_draft(
    row: AgentDraft,
    audit_rows: list[AuditEvent],
    n8n_trigger: dict[str, Any] | None = None,
) -> dict[str, Any]:
    return {
        "id": row.id,
        "session_id": row.session_id,
        "draft_type": row.draft_type,
        "draft_content": row.draft_content or {},
        "policy_evidence": row.policy_evidence or [],
        "status": row.status,
        "created_at": _iso(row.created_at),
        "updated_at": _iso(row.updated_at),
        "expires_at": _iso(row.expires_at),
        "audit_events": [_serialize_audit(ev) for ev in audit_rows],
        "n8n_trigger": n8n_trigger,
    }


def _check_mem_expiry(draft: dict[str, Any]) -> None:
    expires = datetime.fromisoformat(draft["expires_at"])
    if draft["status"] == "pending_review" and datetime.now(UTC) > expires:
        now = datetime.now(UTC)
        draft["status"] = "expired"
        draft["updated_at"] = now.isoformat()
        ev = {
            "id": f"AUD-{uuid.uuid4().hex[:8].upper()}",
            "event_type": "draft_expired",
            "actor": "system",
            "resource_id": draft["id"],
            "metadata": {"reason": "wait_timeout_expired"},
            "timestamp": now.isoformat(),
        }
        draft["audit_events"].append(ev)
        _mirror_audit_mongo(ev, draft["session_id"])


async def _load_audits_pg(session: AsyncSession, draft_id: str) -> list[AuditEvent]:
    result = await session.execute(
        select(AuditEvent)
        .where(AuditEvent.resource_id == draft_id)
        .order_by(AuditEvent.created_at.asc())
    )
    return list(result.scalars().all())


async def _expire_pg_if_needed(session: AsyncSession, row: AgentDraft) -> bool:
    now = datetime.now(UTC)
    exp = row.expires_at if row.expires_at.tzinfo else row.expires_at.replace(tzinfo=UTC)
    if row.status == "pending_review" and now > exp:
        row.status = "expired"
        row.updated_at = now
        ev = AuditEvent(
            id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
            event_type="draft_expired",
            actor="system",
            resource_id=row.id,
            event_metadata={"reason": "wait_timeout_expired"},
            created_at=now,
        )
        session.add(ev)
        return True
    return False


async def create_draft(
    *,
    session_id: str,
    draft_type: str,
    service_type: str,
    description: str,
    required_documents: list[str],
    policy_evidence: list[dict[str, Any]],
) -> dict[str, Any]:
    """Create a pending_review draft, write audit + outbox records, and trigger n8n."""
    settings = get_settings()
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=settings.draft_expiry_minutes)
    draft_id = f"DRF-{uuid.uuid4().hex[:10].upper()}"
    draft_content = {
        "service_type": service_type,
        "description": description,
        "required_documents": required_documents,
    }
    webhook_payload = {
        "draft_id": draft_id,
        "session_id": session_id,
        "service_type": service_type,
        "status": "pending_review",
    }

    factory = get_session_factory()
    if factory is not None:
        outbox_id = f"OBX-{uuid.uuid4().hex[:10].upper()}"
        async with factory() as session:
            draft_row = AgentDraft(
                id=draft_id,
                session_id=session_id,
                draft_type=draft_type,
                draft_content=draft_content,
                policy_evidence=policy_evidence,
                status="pending_review",
                created_at=now,
                updated_at=now,
                expires_at=expires_at,
            )
            audit_row = AuditEvent(
                id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
                event_type="draft_created",
                actor="ticket_drafter_agent",
                resource_id=draft_id,
                event_metadata={"session_id": session_id},
                created_at=now,
            )
            outbox_row = WebhookOutbox(
                id=outbox_id,
                event_type="draft_created",
                draft_id=draft_id,
                payload=webhook_payload,
                status="pending",
                attempts=0,
                max_attempts=5,
                next_attempt_at=now,
                created_at=now,
                updated_at=now,
            )
            session.add_all([draft_row, audit_row, outbox_row])
            await session.commit()
            _mirror_audit_mongo(_serialize_audit(audit_row), session_id)

        n8n_res = await trigger_hitl_webhook(webhook_payload)
        async with factory() as session:
            outbox_row = await session.get(WebhookOutbox, outbox_id)
            if outbox_row is not None:
                outbox_row.attempts += int(n8n_res.get("attempts", 1))
                outbox_row.updated_at = datetime.now(UTC)
                if n8n_res.get("triggered"):
                    outbox_row.status = "delivered"
                    outbox_row.last_error = None
                elif n8n_res.get("reason") == "n8n_webhook_url_not_configured":
                    outbox_row.status = "skipped"
                    outbox_row.last_error = str(n8n_res.get("reason"))
                else:
                    outbox_row.status = "failed"
                    outbox_row.last_error = str(n8n_res.get("reason", "delivery_failed"))
                    outbox_row.next_attempt_at = datetime.now(UTC) + timedelta(minutes=2)
                await session.commit()
            draft_row = await session.get(AgentDraft, draft_id)
            audits = await _load_audits_pg(session, draft_id)
            assert draft_row is not None
            return _serialize_draft(draft_row, audits, n8n_trigger=n8n_res)

    # Local in-memory fallback
    ev = {
        "id": f"AUD-{uuid.uuid4().hex[:8].upper()}",
        "event_type": "draft_created",
        "actor": "ticket_drafter_agent",
        "resource_id": draft_id,
        "metadata": {"session_id": session_id},
        "timestamp": now.isoformat(),
    }
    draft: dict[str, Any] = {
        "id": draft_id,
        "session_id": session_id,
        "draft_type": draft_type,
        "draft_content": draft_content,
        "policy_evidence": policy_evidence,
        "status": "pending_review",
        "created_at": now.isoformat(),
        "updated_at": now.isoformat(),
        "expires_at": expires_at.isoformat(),
        "audit_events": [ev],
        "n8n_trigger": None,
    }
    async with _MEM_LOCK:
        _MEM_DRAFTS[draft_id] = draft
    _mirror_audit_mongo(ev, session_id)

    n8n_res = await trigger_hitl_webhook(webhook_payload)
    async with _MEM_LOCK:
        draft["n8n_trigger"] = n8n_res
        if not n8n_res.get("triggered") and n8n_res.get("reason") != "n8n_webhook_url_not_configured":
            _MEM_OUTBOX.append(
                {
                    "id": f"OBX-{uuid.uuid4().hex[:10].upper()}",
                    "draft_id": draft_id,
                    "payload": webhook_payload,
                    "status": "failed",
                    "attempts": int(n8n_res.get("attempts", 1)),
                    "last_error": str(n8n_res.get("reason", "delivery_failed")),
                }
            )
    return dict(draft)


async def list_drafts() -> list[dict[str, Any]]:
    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            result = await session.execute(select(AgentDraft).order_by(AgentDraft.created_at.desc()))
            rows = list(result.scalars().all())
            changed = False
            for row in rows:
                if await _expire_pg_if_needed(session, row):
                    changed = True
            if changed:
                await session.commit()
            output: list[dict[str, Any]] = []
            for row in rows:
                audits = await _load_audits_pg(session, row.id)
                output.append(_serialize_draft(row, audits))
            return output

    async with _MEM_LOCK:
        for d in _MEM_DRAFTS.values():
            _check_mem_expiry(d)
        return [dict(d) for d in reversed(list(_MEM_DRAFTS.values()))]


async def get_draft(draft_id: str) -> dict[str, Any]:
    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            row = await session.get(AgentDraft, draft_id)
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")
            if await _expire_pg_if_needed(session, row):
                await session.commit()
            audits = await _load_audits_pg(session, row.id)
            return _serialize_draft(row, audits)

    async with _MEM_LOCK:
        draft = _MEM_DRAFTS.get(draft_id)
        if not draft:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")
        _check_mem_expiry(draft)
        return dict(draft)


async def apply_decision(
    *,
    draft_id: str,
    decision: DecisionType,
    actor: str,
    comment: str | None = None,
    edited_content: dict[str, Any] | None = None,
    callback_key: str | None = None,
    officer_id: str | None = None,
) -> dict[str, Any]:
    """Atomically apply a staff or callback decision with row locking and idempotency."""
    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            # Lock the draft row so concurrent decisions cannot race.
            row = (
                await session.execute(
                    select(AgentDraft).where(AgentDraft.id == draft_id).with_for_update()
                )
            ).scalar_one_or_none()
            if row is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")

            if callback_key:
                existing_cb = await session.get(ProcessedCallback, callback_key)
                if existing_cb is not None:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="Duplicate callback already processed.",
                    )

            expired_now = await _expire_pg_if_needed(session, row)
            if expired_now:
                await session.commit()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Draft is already in final state 'expired' and cannot be modified.",
                )

            if row.status in FINAL_STATES:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Draft is already in final state '{row.status}' and cannot be modified.",
                )

            now = datetime.now(UTC)
            if decision == "edited" and edited_content:
                row.draft_content = {**(row.draft_content or {}), **edited_content}

            row.status = decision
            row.updated_at = now

            approval = ApprovalRecord(
                id=f"APR-{uuid.uuid4().hex[:8].upper()}",
                draft_id=row.id,
                officer_id=officer_id or actor,
                decision=decision,
                edited_content=edited_content,
                comment=comment,
                created_at=now,
            )
            audit_ev = AuditEvent(
                id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
                event_type=f"draft_{decision}",
                actor=actor,
                resource_id=row.id,
                event_metadata={"comment": comment, "edited": bool(edited_content)},
                created_at=now,
            )
            session.add_all([approval, audit_ev])

            if callback_key:
                session.add(
                    ProcessedCallback(
                        idempotency_key=callback_key,
                        draft_id=row.id,
                        decision=decision,
                        officer_id=officer_id or actor,
                        created_at=now,
                    )
                )

            try:
                await session.commit()
            except IntegrityError as exc:
                await session.rollback()
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Duplicate callback already processed.",
                ) from exc

            _mirror_audit_mongo(_serialize_audit(audit_ev), row.session_id)
            audits = await _load_audits_pg(session, row.id)
            return _serialize_draft(row, audits)

    # Local in-memory fallback with asyncio.Lock
    async with _MEM_LOCK:
        if callback_key and callback_key in _MEM_CALLBACK_KEYS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate callback already processed.",
            )
        draft = _MEM_DRAFTS.get(draft_id)
        if not draft:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")
        _check_mem_expiry(draft)
        if draft["status"] in FINAL_STATES:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Draft is already in final state '{draft['status']}' and cannot be modified.",
            )

        now = datetime.now(UTC)
        if decision == "edited" and edited_content:
            draft["draft_content"] = {**draft["draft_content"], **edited_content}

        draft["status"] = decision
        draft["updated_at"] = now.isoformat()
        ev = {
            "id": f"AUD-{uuid.uuid4().hex[:8].upper()}",
            "event_type": f"draft_{decision}",
            "actor": actor,
            "resource_id": draft["id"],
            "metadata": {"comment": comment, "edited": bool(edited_content)},
            "timestamp": now.isoformat(),
        }
        draft["audit_events"].append(ev)
        if callback_key:
            _MEM_CALLBACK_KEYS.add(callback_key)
        snapshot = dict(draft)

    _mirror_audit_mongo(ev, snapshot["session_id"])
    return snapshot


async def retry_failed_outbox(limit: int = 20) -> dict[str, Any]:
    """Retry pending/failed n8n webhook outbox entries."""
    attempted = 0
    delivered = 0
    failed = 0

    factory = get_session_factory()
    if factory is not None:
        async with factory() as session:
            result = await session.execute(
                select(WebhookOutbox)
                .where(
                    WebhookOutbox.status.in_(["pending", "failed"]),
                    WebhookOutbox.attempts < WebhookOutbox.max_attempts,
                )
                .order_by(WebhookOutbox.next_attempt_at.asc())
                .limit(limit)
            )
            entries = list(result.scalars().all())
            for entry in entries:
                attempted += 1
                res = await trigger_hitl_webhook(entry.payload, max_attempts=2)
                entry.attempts += max(int(res.get("attempts", 1)), 1)
                entry.updated_at = datetime.now(UTC)
                if res.get("triggered"):
                    entry.status = "delivered"
                    entry.last_error = None
                    delivered += 1
                else:
                    entry.status = "failed"
                    entry.last_error = str(res.get("reason", "delivery_failed"))
                    entry.next_attempt_at = datetime.now(UTC) + timedelta(minutes=5)
                    failed += 1
            await session.commit()
        return {"attempted": attempted, "delivered": delivered, "failed": failed}

    async with _MEM_LOCK:
        pending = [item for item in _MEM_OUTBOX if item["status"] == "failed"][:limit]
    for item in pending:
        attempted += 1
        res = await trigger_hitl_webhook(item["payload"], max_attempts=2)
        item["attempts"] += max(int(res.get("attempts", 1)), 1)
        if res.get("triggered"):
            item["status"] = "delivered"
            delivered += 1
        else:
            item["last_error"] = str(res.get("reason", "delivery_failed"))
            failed += 1
    return {"attempted": attempted, "delivered": delivered, "failed": failed}
