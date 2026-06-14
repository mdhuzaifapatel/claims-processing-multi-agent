"""
LangGraph shared state definition for the claims-processing workflow.

Every agent node reads from and writes to this TypedDict.  The ``messages``
field uses LangGraph's built-in ``add_messages`` reducer so that chat history
accumulates correctly across nodes.
"""

from typing import Annotated, TypedDict

from langgraph.graph.message import add_messages


class ClaimState(TypedDict):
    """Shared mutable state that flows through the claim-processing graph."""

    # Identifiers
    claim_id: int
    document_path: str

    # Document ingestion outputs
    raw_text: str
    document_type: str  # claim_form | medical_report | supporting_document

    # Data extraction outputs
    extracted_data: dict

    # Validation outputs
    validation_results: dict
    validation_errors: list[str]

    # Decision outputs
    confidence_score: float
    decision: str  # approved | rejected | needs_review
    decision_reasoning: str

    # Bookkeeping
    audit_log: list[str]
    messages: Annotated[list, add_messages]
    error: str
