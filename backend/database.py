"""
Database models and session management for the Claims Processing system.

Uses SQLAlchemy with SQLite. Provides the Claim and AuditLog ORM models,
a ``get_db()`` dependency for FastAPI, and ``init_db()`` to bootstrap tables.
"""

from datetime import datetime, timezone
from typing import Generator

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Session,
    relationship,
    sessionmaker,
)

from backend.config import DATABASE_URL

# ---------------------------------------------------------------------------
# Engine & session factory
# ---------------------------------------------------------------------------

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},  # Required for SQLite + threads
    echo=False,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


# ---------------------------------------------------------------------------
# Base class
# ---------------------------------------------------------------------------

class Base(DeclarativeBase):
    """Declarative base for all ORM models."""
    pass


# ---------------------------------------------------------------------------
# ORM models
# ---------------------------------------------------------------------------

class Claim(Base):
    """Represents a single disability claim submitted for processing."""

    __tablename__ = "claims"

    id: int = Column(Integer, primary_key=True, index=True, autoincrement=True)
    claim_number: str = Column(String(20), unique=True, nullable=False, index=True)
    claimant_name: str | None = Column(String(255), nullable=True)
    policy_number: str | None = Column(String(50), nullable=True)
    disability_type: str | None = Column(String(100), nullable=True)
    status: str = Column(
        String(20),
        nullable=False,
        default="uploaded",
        index=True,
    )
    confidence_score: float | None = Column(Float, nullable=True)
    decision: str | None = Column(String(20), nullable=True)
    decision_reasoning: str | None = Column(Text, nullable=True)
    submitted_at: datetime = Column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )
    processed_at: datetime | None = Column(DateTime, nullable=True)
    raw_text: str | None = Column(Text, nullable=True)
    extracted_data: str | None = Column(Text, nullable=True)  # JSON string
    validation_results: str | None = Column(Text, nullable=True)  # JSON string
    document_path: str = Column(String(500), nullable=False)
    reviewer_notes: str | None = Column(Text, nullable=True)

    # Relationship
    audit_logs = relationship(
        "AuditLog", back_populates="claim", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<Claim(id={self.id}, number={self.claim_number}, status={self.status})>"


class AuditLog(Base):
    """Immutable log entry for every action taken on a claim."""

    __tablename__ = "audit_logs"

    id: int = Column(Integer, primary_key=True, index=True, autoincrement=True)
    claim_id: int = Column(Integer, ForeignKey("claims.id"), nullable=False, index=True)
    agent_name: str = Column(String(100), nullable=False)
    action: str = Column(String(255), nullable=False)
    details: str | None = Column(Text, nullable=True)
    timestamp: datetime = Column(
        DateTime, nullable=False, default=lambda: datetime.now(timezone.utc)
    )

    # Relationship
    claim = relationship("Claim", back_populates="audit_logs")

    def __repr__(self) -> str:
        return (
            f"<AuditLog(id={self.id}, claim_id={self.claim_id}, "
            f"agent={self.agent_name}, action={self.action})>"
        )


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a DB session and ensures cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create all tables if they don't already exist."""
    Base.metadata.create_all(bind=engine)
