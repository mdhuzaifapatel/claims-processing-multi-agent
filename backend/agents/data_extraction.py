"""
Data Extraction agent node.

Sends the raw document text to the LLM with a structured prompt and parses
the response into a well-defined dict of claim fields.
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
# Extraction prompt
# ---------------------------------------------------------------------------

_SYSTEM_PROMPT = """\
You are an expert insurance claims data-extraction assistant.

You will receive the raw text of a disability claim document. Your task is to
extract structured data from the text and return it as a **valid JSON object**
with exactly the following keys (use `null` for any field you cannot find):

{
  "claimant_name": "Full name of the person filing the claim",
  "date_of_birth": "Date of birth",
  "policy_number": "Insurance policy number",
  "disability_type": "Type of disability (e.g. short-term, long-term, partial, total)",
  "disability_description": "Brief description of the disability or condition",
  "date_of_onset": "Date the disability began",
  "date_of_claim": "Date the claim was filed",
  "employer_name": "Name of the claimant's employer",
  "treating_physician": "Name of the treating physician or doctor",
  "medical_codes": ["List of ICD-10 or CPT codes found in the document"],
  "monthly_benefit_amount": "Monthly benefit amount as a number (no currency symbol)",
  "occupation": "Claimant's occupation or job title"
}

RULES:
1. Return ONLY the JSON object — no markdown fences, no explanation.
2. Dates should be extracted as they appear in the text, do not force any specific format. If the year is ambiguous, assume the most recent past year.
3. If a field is not present in the text, set its value to null.
4. medical_codes should be a list (empty list [] if none found).
5. monthly_benefit_amount should be a numeric string or null.
6. Do NOT invent or fabricate data. Only extract what is present.
"""


def _parse_llm_json(text: str) -> dict:
    """Try to extract a JSON object from possibly messy LLM output."""
    # Strip markdown code fences if present
    cleaned = re.sub(r"```(?:json)?\s*", "", text)
    cleaned = cleaned.strip().rstrip("`")

    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        # Try to find the first { ... } block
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

def data_extraction_node(state: ClaimState) -> dict:
    """LangGraph node: extract structured fields from raw text via LLM.

    Returns a partial state update with ``extracted_data`` dict and
    an ``audit_log`` entry.
    """
    try:
        raw_text = state.get("raw_text", "")
        if not raw_text:
            return {
                "extracted_data": {},
                "error": "No raw text available for extraction.",
                "audit_log": [
                    f"[{datetime.now(timezone.utc).isoformat()}] data_extraction: "
                    "SKIPPED – no raw text."
                ],
            }

        # Truncate very long documents to stay within context limits
        max_chars = 30_000
        text_for_llm = raw_text[:max_chars]

        llm = get_llm()
        messages = [
            SystemMessage(content=_SYSTEM_PROMPT),
            HumanMessage(
                content=(
                    "Extract structured data from the following claim document:\n\n"
                    f"{text_for_llm}"
                )
            ),
        ]

        response = llm.invoke(messages)
        response_text = response.content if hasattr(response, "content") else str(response)

        # print("----------------------------",response_text)
        try:
            extracted = _parse_llm_json(response_text)
        except:
            extracted = _parse_llm_json(response_text[0])


        if not extracted:
            return {
                "extracted_data": {},
                "error": "LLM returned unparseable JSON.",
                "audit_log": [
                    f"[{datetime.now(timezone.utc).isoformat()}] data_extraction: "
                    f"FAILED – could not parse LLM response."
                ],
            }

        fields_found = sum(1 for v in extracted.values() if v is not None)
        total_fields = len(extracted)

        audit_entry = (
            f"[{datetime.now(timezone.utc).isoformat()}] data_extraction: "
            f"Extracted {fields_found}/{total_fields} fields successfully."
        )

        return {
            "extracted_data": extracted,
            "error": "",
            "audit_log": [audit_entry],
        }

    except Exception as exc:
        logger.exception("Unexpected error in data_extraction_node")
        return {
            "extracted_data": {},
            "error": f"Data extraction error: {exc}",
            "audit_log": [
                f"[{datetime.now(timezone.utc).isoformat()}] data_extraction: "
                f"EXCEPTION – {exc}"
            ],
        }
