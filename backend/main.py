"""
FastAPI application — entry-point for the Disability Claims Processing backend.

Start with::

    uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
"""

import asyncio
import logging
import os
import shutil
from pathlib import Path

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    HTTPException,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend.config import UPLOAD_DIR
from backend.database import SessionLocal, get_db, init_db
from backend.models import (
    AuditLogResponse,
    ClaimListResponse,
    ClaimResponse,
    DashboardStats,
    ReviewDecision,
)
from backend.services.claim_service import (
    add_audit_log,
    create_claim,
    get_audit_logs,
    get_claim,
    get_claims,
    get_dashboard_stats,
    update_claim,
)

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s │ %(levelname)-8s │ %(name)s │ %(message)s",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# App initialisation
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Disability Claims Processing System",
    description="AI-powered claims processing pipeline with LangGraph agents.",
    version="0.1.0",
)

# CORS — allow everything for the PoC
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup_event() -> None:
    """Bootstrap database tables and ensure the uploads directory exists."""
    init_db()
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    logger.info("Database initialised. Upload dir: %s", UPLOAD_DIR)


# ---------------------------------------------------------------------------
# Background workflow helper
# ---------------------------------------------------------------------------


def _run_workflow_sync(claim_id: int, document_path: str) -> None:
    """Run the LangGraph pipeline in a fresh DB session (for use in a thread)."""
    from backend.agents.graph import run_claim_workflow

    db = SessionLocal()
    try:
        run_claim_workflow(claim_id, document_path, db)
        logger.info("Workflow completed for claim %s", claim_id)
    except Exception:
        logger.exception("Workflow failed for claim %s", claim_id)
    finally:
        db.close()


async def _run_workflow_background(claim_id: int, document_path: str) -> None:
    """Offload the synchronous workflow to a thread so it doesn't block."""
    await asyncio.to_thread(_run_workflow_sync, claim_id, document_path)


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------


@app.post("/api/claims/upload", response_model=ClaimResponse, status_code=201)
async def upload_claim(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    """Upload a document and kick off the AI processing pipeline."""
    # Validate file type
    allowed_extensions = {".pdf", ".png", ".jpg", ".jpeg", ".tiff", ".tif"}
    ext = Path(file.filename or "unknown").suffix.lower()
    if ext not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {allowed_extensions}",
        )

    # Save file to disk
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    file_path = os.path.join(UPLOAD_DIR, file.filename or "document")
    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    # Create DB record
    claim = create_claim(db, document_path=file_path)

    # Launch workflow in background
    background_tasks.add_task(_run_workflow_background, claim.id, file_path)

    return claim


@app.get("/api/claims", response_model=ClaimListResponse)
def list_claims(
    status: str | None = None,
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
):
    """List claims with optional status filter and pagination."""
    claims, total = get_claims(db, status_filter=status, skip=skip, limit=limit)
    return ClaimListResponse(
        claims=[ClaimResponse.model_validate(c) for c in claims],
        total=total,
        skip=skip,
        limit=limit,
    )


@app.get("/api/claims/{claim_id}", response_model=ClaimResponse)
def get_claim_detail(claim_id: int, db: Session = Depends(get_db)):
    """Return full details for a single claim."""
    claim = get_claim(db, claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found.")
    return claim


@app.post("/api/claims/{claim_id}/review", response_model=ClaimResponse)
def review_claim(
    claim_id: int,
    body: ReviewDecision,
    db: Session = Depends(get_db),
):
    """Submit a human reviewer's decision on a claim."""
    claim = get_claim(db, claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found.")

    updated = update_claim(
        db,
        claim_id,
        status=body.decision,
        decision=body.decision,
        reviewer_notes=body.notes,
    )

    add_audit_log(
        db,
        claim_id,
        agent_name="human_reviewer",
        action="review_decision",
        details=f"Decision: {body.decision}. Notes: {body.notes}",
    )

    return updated


@app.get("/api/dashboard/stats", response_model=DashboardStats)
def dashboard_stats(db: Session = Depends(get_db)):
    """Return aggregate dashboard statistics."""
    stats = get_dashboard_stats(db)
    return DashboardStats(**stats)


@app.get("/api/claims/{claim_id}/audit-logs", response_model=list[AuditLogResponse])
def claim_audit_logs(claim_id: int, db: Session = Depends(get_db)):
    """Return the audit trail for a specific claim."""
    claim = get_claim(db, claim_id)
    if claim is None:
        raise HTTPException(status_code=404, detail="Claim not found.")
    logs = get_audit_logs(db, claim_id)
    return [AuditLogResponse.model_validate(log) for log in logs]


# ---------------------------------------------------------------------------
# Static frontend serving
# ---------------------------------------------------------------------------

_FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

if _FRONTEND_DIR.is_dir():
    app.mount(
        "/",
        StaticFiles(directory=str(_FRONTEND_DIR), html=True),
        name="frontend",
    )
