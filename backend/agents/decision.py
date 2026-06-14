"""
Decision agent node.

Takes all extracted data and validation results, sends them to the LLM for a
final decision (approved / rejected / needs_review), a risk score, and reasoning.
Applies hard overrides when risk is high or validation errors exist.
"""

import json
import logging
import re
from datetime import datetime, timezone

from langchain_core.messages import HumanMessage, SystemMessage

from backend.agents.state import ClaimState
from backend.config import get_llm

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Decision prompt
# ---------------------------------------------------------------------------

_DECISION_PROMPT = """\
You are a senior disability claims adjudicator AI. Based on the extracted
claim data and validation results provided below, provide a decision.

Your response must be a JSON object with exactly these keys:
{
  "decision": "approved" or "rejected" or "needs_review",
  "confidence_score": <float between 0.0 and 1.0>,
  "reasoning": "<2-4 sentence explanation of your decision>"
}

GUIDELINES:
- confidence_score 1.0 = very high confidence in approval (straightforward approval, no issues)
- confidence_score 0.0 = very low confidence (clear issues, fraud, or validation failures)
- Approve claims that have complete data, pass validation, and have high confidence.
- Reject claims that are clearly invalid, fraudulent, or missing critical information.
- Send to needs_review if there are ambiguities, partial data, or moderate confidence.
- Consider: data completeness, validation errors, consistency of medical information,
  and plausibility of the claim.

Return ONLY the JSON object — no markdown fences, no extra text.
"""


def _parse_decision_response(text: str) -> dict:
    """Parse the LLM's decision JSON from possibly messy output."""
    cleaned = re.sub(r"```(?:json)?\s*", "", text).strip().rstrip("`")
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                return json.loads(match.group())
            except json.JSONDecodeError:
                pass
    return {}


# ---------------------------------------------------------------------------
# Node
# ---------------------------------------------------------------------------

def decision_node(state: ClaimState) -> dict:
    """LangGraph node: make a final decision on the claim.

    Returns a partial state update with ``decision``, ``confidence_score``,
    ``decision_reasoning``, and an ``audit_log`` entry.
    """
    try:
        extracted = state.get("extracted_data", {})
        validation_results = state.get("validation_results", {})
        validation_errors = state.get("validation_errors", [])

        # Build context for the LLM
        current_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        context = (
            "=== METADATA ===\n"
            f"Current Date: {current_date}\n\n"
            "=== EXTRACTED CLAIM DATA ===\n"
            f"{json.dumps(extracted, indent=2, default=str)}\n\n"
            "=== VALIDATION RESULTS ===\n"
            f"{json.dumps(validation_results, indent=2, default=str)}\n\n"
            "=== VALIDATION ERRORS ===\n"
            f"{json.dumps(validation_errors, indent=2, default=str)}"
        )

        llm = get_llm()
        messages = [
            SystemMessage(content=_DECISION_PROMPT),
            HumanMessage(content=context),
        ]

        response = llm.invoke(messages)
        response_text = response.content if hasattr(response, "content") else str(response)

        try:
            parsed = _parse_decision_response(response_text)
        except:
            parsed = _parse_decision_response(response_text[0])

        decision = parsed.get("decision", "needs_review")
        confidence_score = float(parsed.get("confidence_score", 0.5))
        reasoning = parsed.get("reasoning", "Unable to determine reasoning from LLM response.")

        # Clamp confidence_score
        confidence_score = max(0.0, min(1.0, confidence_score))

        # ── Hard overrides ───────────────────────────────────────────────
        override_reasons: list[str] = []

        if confidence_score < 0.3:
            if decision != "needs_review":
                override_reasons.append(
                    f"Confidence score {confidence_score:.2f} < 0.3 threshold."
                )
                decision = "needs_review"

        if validation_errors:
            if decision != "needs_review":
                override_reasons.append(
                    f"{len(validation_errors)} validation error(s) present."
                )
                decision = "needs_review"

        if override_reasons:
            reasoning += (
                " [OVERRIDE to needs_review: " + "; ".join(override_reasons) + "]"
            )

        audit_entry = (
            f"[{datetime.now(timezone.utc).isoformat()}] decision_agent: "
            f"Decision='{decision}', Confidence={confidence_score:.2f}. "
            f"{reasoning[:200]}"
        )

        return {
            "decision": decision,
            "confidence_score": confidence_score,
            "decision_reasoning": reasoning,
            "error": "",
            "audit_log": [audit_entry],
        }

    except Exception as exc:
        logger.exception("Unexpected error in decision_node")
        return {
            "decision": "needs_review",
            "confidence_score": 0.5,
            "decision_reasoning": f"Decision could not be made due to error: {exc}",
            "error": f"Decision error: {exc}",
            "audit_log": [
                f"[{datetime.now(timezone.utc).isoformat()}] decision_agent: "
                f"EXCEPTION – {exc}"
            ],
        }
