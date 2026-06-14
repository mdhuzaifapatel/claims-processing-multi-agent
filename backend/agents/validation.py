"""
Validation agent node.

Performs both **rule-based** checks (required fields, date formats, logical
ordering) and an **LLM-assisted** consistency check.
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
# Rule-based validators
# ---------------------------------------------------------------------------

_REQUIRED_FIELDS = ["claimant_name", "policy_number", "disability_type"]

# Common date formats to attempt when parsing flexible dates
_DATE_FORMATS = [
    "%Y-%m-%d",          # 2026-05-15
    "%m/%d/%Y",          # 05/15/2026
    "%d/%m/%Y",          # 15/05/2026
    "%B %d, %Y",         # May 15, 2026
    "%b %d, %Y",         # May 15, 2026
    "%d %B %Y",          # 15 May 2026
    "%d %b %Y",          # 15 May 2026
    "%m-%d-%Y",          # 05-15-2026
    "%d-%m-%Y",          # 15-05-2026
    "%Y/%m/%d",          # 2026/05/15
    "%B %d %Y",          # May 15 2026
    "%b %d %Y",          # May 15 2026
]


def _parse_flexible_date(date_str: str) -> datetime | None:
    """Try to parse a date string using multiple common formats.

    Returns a datetime object on success, or None if no format matches.
    """
    cleaned = str(date_str).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    return None


def _check_required_fields(data: dict) -> tuple[dict, list[str]]:
    """Check that required fields are present and non-empty."""
    results: dict[str, str] = {}
    errors: list[str] = []

    for field in _REQUIRED_FIELDS:
        value = data.get(field)
        if value and str(value).strip():
            results[f"required_{field}"] = "pass"
        else:
            results[f"required_{field}"] = "fail"
            errors.append(f"Required field '{field}' is missing or empty.")

    return results, errors


def _check_policy_number_format(data: dict) -> tuple[dict, list[str]]:
    """Basic sanity check on the policy number format."""
    results: dict[str, str] = {}
    errors: list[str] = []

    policy = data.get("policy_number")
    if policy:
        policy_str = str(policy).strip()
        # Accept alphanumeric with dashes, at least 3 characters
        if len(policy_str) >= 3 and re.match(r"^[A-Za-z0-9\-]+$", policy_str):
            results["policy_number_format"] = "pass"
        else:
            results["policy_number_format"] = "fail"
            errors.append(
                f"Policy number '{policy_str}' has an unexpected format."
            )
    else:
        results["policy_number_format"] = "skipped"

    return results, errors


def _check_date_ordering(data: dict) -> tuple[dict, list[str]]:
    """Ensure date_of_onset is before date_of_claim (format-agnostic)."""
    results: dict[str, str] = {}
    errors: list[str] = []

    onset = data.get("date_of_onset")
    claim_date = data.get("date_of_claim")

    if onset and claim_date:
        onset_dt = _parse_flexible_date(str(onset))
        claim_dt = _parse_flexible_date(str(claim_date))

        if onset_dt and claim_dt:
            if onset_dt <= claim_dt:
                results["date_ordering"] = "pass"
            else:
                results["date_ordering"] = "fail"
                errors.append(
                    f"Date of onset ({onset}) is after date of claim ({claim_date})."
                )
        else:
            # Could not parse one or both dates — skip instead of failing
            results["date_ordering"] = "skipped"
    else:
        results["date_ordering"] = "skipped"

    return results, errors


# ---------------------------------------------------------------------------
# LLM-assisted consistency check
# ---------------------------------------------------------------------------

_CONSISTENCY_PROMPT = """\
You are a claims validation specialist. Given the following extracted claim
data and the current date, check for consistency and completeness.

Specifically:
1. Does the disability_type match the disability_description?
2. Does the overall claim appear internally consistent and complete? Use the provided current date for any relative timeline checks (e.g., whether a date is in the past or future).

Return a JSON object with exactly these keys:
{
  "consistency_check": "pass" or "fail",
  "completeness_check": "pass" or "fail",
  "issues": ["list of human-readable issues found, or empty list"]
}

Return ONLY the JSON — no markdown fences, no extra text.
"""


def _llm_consistency_check(data: dict) -> tuple[dict, list[str]]:
    """Ask the LLM to verify semantic consistency of the extracted data."""
    results: dict[str, str] = {}
    errors: list[str] = []

    try:
        current_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        llm = get_llm()
        messages = [
            SystemMessage(content=_CONSISTENCY_PROMPT),
            HumanMessage(
                content=(
                    f"Current Date: {current_date}\n\n"
                    f"Extracted claim data:\n{json.dumps(data, indent=2, default=str)}"
                )
            ),
        ]
        response = llm.invoke(messages)
        text = response.content if hasattr(response, "content") else str(response)

        # Parse response
        cleaned = re.sub(r"```(?:json)?\s*", "", text).strip().rstrip("`")
        parsed = json.loads(cleaned)

        results["llm_consistency"] = parsed.get("consistency_check", "skipped")
        results["llm_completeness"] = parsed.get("completeness_check", "skipped")

        issues = parsed.get("issues", [])
        if isinstance(issues, list):
            errors.extend(issues)

    except Exception as exc:
        logger.warning("LLM consistency check failed: %s", exc)
        results["llm_consistency"] = "skipped"
        results["llm_completeness"] = "skipped"

        errors.append(f"LLM consistency check could not be completed: {exc}")

    return results, errors


# ---------------------------------------------------------------------------
# Node
# ---------------------------------------------------------------------------

def validation_node(state: ClaimState) -> dict:
    """LangGraph node: validate extracted data with rules + LLM.

    Returns a partial state update with ``validation_results`` dict,
    ``validation_errors`` list, and an ``audit_log`` entry.
    """
    try:
        extracted = state.get("extracted_data", {})

        all_results: dict[str, str] = {}
        all_errors: list[str] = []

        # Run each rule-based check
        for checker in [
            _check_required_fields,
            _check_policy_number_format,
            _check_date_ordering,
        ]:
            res, errs = checker(extracted)
            all_results.update(res)
            all_errors.extend(errs)

        # LLM-assisted check
        if extracted:
            llm_res, llm_errs = _llm_consistency_check(extracted)
            all_results.update(llm_res)
            all_errors.extend(llm_errs)

        passed = sum(1 for v in all_results.values() if v == "pass")
        failed = sum(1 for v in all_results.values() if v == "fail")
        skipped = sum(1 for v in all_results.values() if v == "skipped")

        audit_entry = (
            f"[{datetime.now(timezone.utc).isoformat()}] validation: "
            f"{passed} passed, {failed} failed, {skipped} skipped. "
            f"Errors: {len(all_errors)}."
        )

        return {
            "validation_results": all_results,
            "validation_errors": all_errors,
            "error": "",
            "audit_log": [audit_entry],
        }

    except Exception as exc:
        logger.exception("Unexpected error in validation_node")
        return {
            "validation_results": {},
            "validation_errors": [f"Validation error: {exc}"],
            "error": f"Validation error: {exc}",
            "audit_log": [
                f"[{datetime.now(timezone.utc).isoformat()}] validation: "
                f"EXCEPTION – {exc}"
            ],
        }
