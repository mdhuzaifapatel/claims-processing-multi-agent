"""
Pydantic schemas used for API request/response serialization.

These models are deliberately separate from the SQLAlchemy ORM models in
``database.py`` to keep the API contract decoupled from the persistence layer.
"""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Claim schemas
# ---------------------------------------------------------------------------

class ClaimResponse(BaseModel):
    """Full representation of a claim returned by the API."""

    id: int
    claim_number: str
    claimant_name: Optional[str] = None
    policy_number: Optional[str] = None
    disability_type: Optional[str] = None
    status: str
    confidence_score: Optional[float] = None
    decision: Optional[str] = None
    decision_reasoning: Optional[str] = None
    submitted_at: datetime
    processed_at: Optional[datetime] = None
    raw_text: Optional[str] = None
    extracted_data: Optional[str] = None  # JSON string
    validation_results: Optional[str] = None  # JSON string
    document_path: str
    reviewer_notes: Optional[str] = None

    model_config = {"from_attributes": True}


class ClaimListResponse(BaseModel):
    """Paginated list of claims."""

    claims: list[ClaimResponse]
    total: int
    skip: int
    limit: int


# ---------------------------------------------------------------------------
# Review
# ---------------------------------------------------------------------------

class ReviewDecision(BaseModel):
    """Payload for a human reviewer's decision on a claim."""

    decision: str = Field(
        ...,
        pattern="^(approved|rejected)$",
        description="Must be 'approved' or 'rejected'.",
    )
    notes: str = Field(
        default="",
        description="Free-text reviewer notes.",
    )


# ---------------------------------------------------------------------------
# Audit log
# ---------------------------------------------------------------------------

class AuditLogResponse(BaseModel):
    """Single audit-log entry."""

    id: int
    claim_id: int
    agent_name: str
    action: str
    details: Optional[str] = None
    timestamp: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------

class DashboardStats(BaseModel):
    """Aggregate statistics shown on the dashboard."""

    total_claims: int = 0
    approved: int = 0
    rejected: int = 0
    pending_review: int = 0
    processing: int = 0
    avg_processing_time_seconds: Optional[float] = None


# ---------------------------------------------------------------------------
# Workflow status
# ---------------------------------------------------------------------------

class WorkflowStep(BaseModel):
    """A single step in the claim-processing pipeline."""

    name: str
    status: str = Field(
        ...,
        pattern="^(completed|active|pending)$",
        description="One of: completed, active, pending.",
    )
    timestamp: Optional[datetime] = None


class WorkflowStatus(BaseModel):
    """Ordered list of workflow steps for a claim."""

    steps: list[WorkflowStep]
