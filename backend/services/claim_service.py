"""
CRUD and business-logic helpers for Claims and AuditLogs.

Every database interaction from the API or the agent workflow should go
through functions in this module so that logic stays in one place.
"""

import json
import logging
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.database import AuditLog, Claim

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Claim number generation
# ---------------------------------------------------------------------------

def generate_claim_number(db: Session) -> str:
    """Generate the next sequential claim number in the format ``CLM-YYYY-NNNNN``."""
    year = datetime.now(timezone.utc).year
    prefix = f"CLM-{year}-"

    # Find the highest existing number for this year
    last_claim = (
        db.query(Claim)
        .filter(Claim.claim_number.like(f"{prefix}%"))
        .order_by(Claim.id.desc())
        .first()
    )

    if last_claim:
        try:
            last_seq = int(last_claim.claim_number.split("-")[-1])
        except (ValueError, IndexError):
            last_seq = 0
        next_seq = last_seq + 1
    else:
        next_seq = 1

    return f"{prefix}{next_seq:05d}"


# ---------------------------------------------------------------------------
# Claim CRUD
# ---------------------------------------------------------------------------

def create_claim(db: Session, document_path: str) -> Claim:
    """Create a new claim in *uploaded* status and return it."""
    claim = Claim(
        claim_number=generate_claim_number(db),
        document_path=document_path,
        status="uploaded",
        submitted_at=datetime.now(timezone.utc),
    )
    db.add(claim)
    db.commit()
    db.refresh(claim)

    add_audit_log(
        db,
        claim_id=claim.id,
        agent_name="system",
        action="claim_created",
        details=f"Claim {claim.claim_number} created. Document: {document_path}",
    )
    return claim


def get_claim(db: Session, claim_id: int) -> Optional[Claim]:
    """Return a single claim by primary key, or ``None``."""
    return db.query(Claim).filter(Claim.id == claim_id).first()


def get_claims(
    db: Session,
    status_filter: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[Claim], int]:
    """Return a page of claims with optional status filter.

    Returns:
        A tuple of ``(claims_list, total_count)``.
    """
    query = db.query(Claim)
    if status_filter:
        query = query.filter(Claim.status == status_filter)

    total = query.count()
    claims = (
        query.order_by(Claim.submitted_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return claims, total


def update_claim(db: Session, claim_id: int, **kwargs) -> Optional[Claim]:
    """Update arbitrary fields on a claim and return the refreshed object."""
    claim = get_claim(db, claim_id)
    if claim is None:
        return None

    for key, value in kwargs.items():
        if hasattr(claim, key):
            setattr(claim, key, value)

    db.commit()
    db.refresh(claim)
    return claim


# ---------------------------------------------------------------------------
# Audit logs
# ---------------------------------------------------------------------------

def get_audit_logs(db: Session, claim_id: int) -> list[AuditLog]:
    """Return all audit-log entries for a claim, ordered chronologically."""
    return (
        db.query(AuditLog)
        .filter(AuditLog.claim_id == claim_id)
        .order_by(AuditLog.timestamp.asc())
        .all()
    )


def add_audit_log(
    db: Session,
    claim_id: int,
    agent_name: str,
    action: str,
    details: str = "",
) -> AuditLog:
    """Insert an immutable audit-log row."""
    entry = AuditLog(
        claim_id=claim_id,
        agent_name=agent_name,
        action=action,
        details=details,
        timestamp=datetime.now(timezone.utc),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


# ---------------------------------------------------------------------------
# Dashboard statistics
# ---------------------------------------------------------------------------

def get_dashboard_stats(db: Session) -> dict:
    """Compute aggregate statistics for the dashboard widget."""
    total = db.query(func.count(Claim.id)).scalar() or 0
    approved = (
        db.query(func.count(Claim.id))
        .filter(Claim.decision == "approved")
        .scalar()
        or 0
    )
    rejected = (
        db.query(func.count(Claim.id))
        .filter(Claim.decision == "rejected")
        .scalar()
        or 0
    )
    pending_review = (
        db.query(func.count(Claim.id))
        .filter(Claim.status == "needs_review")
        .scalar()
        or 0
    )
    processing = (
        db.query(func.count(Claim.id))
        .filter(Claim.status.in_(["uploaded", "processing", "extracted", "validated"]))
        .scalar()
        or 0
    )

    # Average processing time for completed claims
    completed_claims = (
        db.query(Claim)
        .filter(
            Claim.processed_at.isnot(None),
            Claim.submitted_at.isnot(None),
        )
        .all()
    )

    avg_seconds: float | None = None
    if completed_claims:
        durations = [
            (c.processed_at - c.submitted_at).total_seconds()
            for c in completed_claims
            if c.processed_at and c.submitted_at
        ]
        if durations:
            avg_seconds = sum(durations) / len(durations)

    return {
        "total_claims": total,
        "approved": approved,
        "rejected": rejected,
        "pending_review": pending_review,
        "processing": processing,
        "avg_processing_time_seconds": avg_seconds,
    }
