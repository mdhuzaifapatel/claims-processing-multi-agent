"""
Document Ingestion agent node.

Responsibility: extract raw text from the uploaded document and classify the
document type so downstream nodes know what they're working with.
"""

import logging
from datetime import datetime, timezone

from backend.agents.state import ClaimState
from backend.services.ocr_service import extract_text

logger = logging.getLogger(__name__)

# Simple keyword heuristics for document-type classification
_TYPE_KEYWORDS = {
    "claim_form": [
        "claim form",
        "claimant",
        "policy number",
        "benefit",
        "claim number",
        "date of claim",
        "employer",
    ],
    "medical_report": [
        "diagnosis",
        "physician",
        "medical",
        "treatment",
        "patient",
        "icd",
        "prognosis",
        "clinical",
    ],
    "supporting_document": [
        "evidence",
        "attachment",
        "supplemental",
        "statement",
    ],
}


def _classify_document(text: str) -> str:
    """Return the most likely document type based on keyword frequency."""
    text_lower = text.lower()
    scores: dict[str, int] = {}
    for doc_type, keywords in _TYPE_KEYWORDS.items():
        scores[doc_type] = sum(1 for kw in keywords if kw in text_lower)

    if not any(scores.values()):
        return "supporting_document"

    return max(scores, key=scores.get)  # type: ignore[arg-type]


def document_ingestion_node(state: ClaimState) -> dict:
    """LangGraph node: extract text from the uploaded document.

    Returns a partial state update with ``raw_text``, ``document_type``,
    and an ``audit_log`` entry.
    """
    try:
        document_path = state["document_path"]
        logger.info("Ingesting document: %s (claim %s)", document_path, state["claim_id"])

        result = extract_text(document_path)

        raw_text = result.get("text", "")
        error = result.get("error")

        if error and not raw_text:
            return {
                "raw_text": "",
                "document_type": "unknown",
                "error": f"Document ingestion failed: {error}",
                "audit_log": [
                    f"[{datetime.now(timezone.utc).isoformat()}] document_ingestion: "
                    f"FAILED – {error}"
                ],
            }

        doc_type = _classify_document(raw_text)

        audit_entry = (
            f"[{datetime.now(timezone.utc).isoformat()}] document_ingestion: "
            f"Extracted {len(raw_text)} chars from {result.get('pages', 0)} page(s) "
            f"via {result.get('method', 'unknown')}. Classified as '{doc_type}'."
        )
        if error:
            audit_entry += f" Warning: {error}"

        return {
            "raw_text": raw_text,
            "document_type": doc_type,
            "error": "",
            "audit_log": [audit_entry],
        }

    except Exception as exc:
        logger.exception("Unexpected error in document_ingestion_node")
        return {
            "raw_text": "",
            "document_type": "unknown",
            "error": f"Document ingestion error: {exc}",
            "audit_log": [
                f"[{datetime.now(timezone.utc).isoformat()}] document_ingestion: "
                f"EXCEPTION – {exc}"
            ],
        }
