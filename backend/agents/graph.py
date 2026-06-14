"""
LangGraph workflow definition and runner for the claims-processing pipeline.

Graph topology::

    START ──► document_ingestion ──► data_extraction ──► validation ──► decision ──► END

The ``run_claim_workflow`` wrapper is the only public entry-point.  It creates
the initial state, executes the compiled graph, and then persists results back
to the database — keeping DB concerns outside the graph nodes.
"""

import json
import logging
from datetime import datetime, timezone

from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from backend.agents.data_extraction import data_extraction_node
from backend.agents.decision import decision_node
from backend.agents.document_ingestion import document_ingestion_node
from backend.agents.state import ClaimState
from backend.agents.validation import validation_node
from backend.services.claim_service import add_audit_log, update_claim

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Graph construction
# ---------------------------------------------------------------------------


def _build_graph() -> StateGraph:
    """Construct and return the compiled LangGraph StateGraph."""

    graph = StateGraph(ClaimState)

    # Register nodes
    graph.add_node("document_ingestion", document_ingestion_node)
    graph.add_node("data_extraction", data_extraction_node)
    graph.add_node("validation", validation_node)
    graph.add_node("decision_agent", decision_node)

    # Linear edges
    graph.add_edge(START, "document_ingestion")
    graph.add_edge("document_ingestion", "data_extraction")
    graph.add_edge("data_extraction", "validation")
    graph.add_edge("validation", "decision_agent")

    graph.add_edge("decision_agent", END)

    return graph.compile()
    


# Compile once at module level so it can be reused across requests.
_compiled_graph = _build_graph()


# ---------------------------------------------------------------------------
# Public runner
# ---------------------------------------------------------------------------


def run_claim_workflow(
    claim_id: int,
    document_path: str,
    db: Session,
) -> ClaimState:
    """Execute the full claim-processing pipeline and persist results.

    Args:
        claim_id: Primary key of the ``Claim`` row.
        document_path: Filesystem path to the uploaded document.
        db: An active SQLAlchemy session (managed by the caller).

    Returns:
        The final ``ClaimState`` after all nodes have executed.
    """
    # Mark claim as processing
    update_claim(db, claim_id, status="processing")
    add_audit_log(db, claim_id, "workflow", "workflow_started", "LangGraph pipeline started.")

    # Build initial state
    initial_state: ClaimState = {
        "claim_id": claim_id,
        "document_path": document_path,
        "raw_text": "",
        "document_type": "",
        "extracted_data": {},
        "validation_results": {},
        "validation_errors": [],
        "confidence_score": 0.0,
        "decision": "",
        "decision_reasoning": "",
        "audit_log": [],
        "messages": [],
        "error": "",
    }

    # Execute the graph
    try:
        final_state = _compiled_graph.invoke(initial_state)
    except Exception as exc:
        logger.exception("Graph execution failed for claim %s", claim_id)
        update_claim(
            db,
            claim_id,
            status="needs_review",
            processed_at=datetime.now(timezone.utc),
        )
        add_audit_log(
            db, claim_id, "workflow", "workflow_error", f"Pipeline error: {exc}"
        )
        # Return a minimal error state
        initial_state["error"] = str(exc)
        initial_state["decision"] = "needs_review"
        return initial_state

    # ── Persist results to DB ────────────────────────────────────────────
    extracted_data = final_state.get("extracted_data", {})
    validation_results = final_state.get("validation_results", {})
    decision = final_state.get("decision", "needs_review")
    confidence_score = final_state.get("confidence_score", 0.0)
    decision_reasoning = final_state.get("decision_reasoning", "")
    raw_text = final_state.get("raw_text", "")

    # Derive some fields from extracted data
    claimant_name = extracted_data.get("claimant_name")
    policy_number = extracted_data.get("policy_number")
    disability_type = extracted_data.get("disability_type")

    # Map decision to status
    status_map = {
        "approved": "approved",
        "rejected": "rejected",
        "needs_review": "needs_review",
    }
    final_status = status_map.get(decision, "needs_review")

    update_claim(
        db,
        claim_id,
        status=final_status,
        raw_text=raw_text,
        extracted_data=json.dumps(extracted_data, default=str),
        validation_results=json.dumps(validation_results, default=str),
        claimant_name=claimant_name,
        policy_number=policy_number,
        disability_type=disability_type,
        confidence_score=confidence_score,
        decision=decision,
        decision_reasoning=decision_reasoning,
        processed_at=datetime.now(timezone.utc),
    )

    # Flush audit log entries from the graph into the DB
    for entry in final_state.get("audit_log", []):
        # Each entry is a string; figure out the agent name from the text
        agent_name = "workflow"
        for prefix in [
            "document_ingestion",
            "data_extraction",
            "validation",
            "decision_agent",
        ]:
            if prefix in entry:
                agent_name = prefix
                break
        add_audit_log(db, claim_id, agent_name, "step_completed", entry)

    add_audit_log(
        db,
        claim_id,
        "workflow",
        "workflow_completed",
        f"Final decision: {decision} (confidence: {confidence_score:.2f})",
    )

    return final_state
