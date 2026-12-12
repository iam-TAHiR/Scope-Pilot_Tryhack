"""Server-side LLM integration service with strict JSON validation and deterministic fallback.

API keys never leave the server. Supports Groq, OpenAI, or any OpenAI-compatible
chat completions endpoint via httpx with explicit timeouts and structured errors.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Literal, Optional

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.config import Settings

logger = logging.getLogger("scopepilot.llm")

PROVIDER_ENDPOINTS = {
    "groq": "https://api.groq.com/openai/v1/chat/completions",
    "openai": "https://api.openai.com/v1/chat/completions",
}

VAGUE_PHRASES = (
    "modern",
    "simple",
    "clean",
    "nice",
    "like the usual",
    "like usual",
    "as usual",
    "user-friendly",
    "fast",
    "scalable",
    "etc",
    "dashboard",
    "admin panel",
    "analytics",
)


class LLMServiceError(Exception):
    """Raised when a configured live LLM call fails or returns invalid data."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class LLMRequirementItem(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    description: str = Field(default="", max_length=1500)
    category: Literal["feature", "deliverable", "dependency", "constraint"] = "feature"
    quote: str = Field(default="Not mentioned in client message", max_length=800)
    status: Literal["confirmed", "unclear", "missing"] = "unclear"
    base_hours: float = Field(default=8.0, ge=2.0, le=200.0)
    dep_buffer: float = Field(default=2.0, ge=0.0, le=50.0)
    dependency_note: str = Field(default="Standard integration & QA requirement", max_length=800)
    clarification_question: str = Field(default="", max_length=800)
    clarification_priority: Literal["high", "medium", "low"] = "medium"


class LLMExtractionPayload(BaseModel):
    brief_summary: str = Field(default="", max_length=2000)
    constraints: List[str] = Field(default_factory=list)
    requirements: List[LLMRequirementItem] = Field(min_length=1)


class LLMScopeAdditionItem(BaseModel):
    feature: str = Field(min_length=2, max_length=240)
    extra_hours: float = Field(default=8.0, ge=0.0, le=300.0)
    rationale: str = Field(default="", max_length=600)


class LLMScopeChangePayload(BaseModel):
    classification: Literal[
        "Already Included",
        "Clarification",
        "Additional Scope",
        "Needs Review",
    ]
    explanation: str = Field(min_length=5, max_length=2000)
    detected_items: List[LLMScopeAdditionItem] = Field(default_factory=list)
    suggested_reply: str = Field(default="", max_length=2000)


def _normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def verify_quote_in_source(quote: str, raw_text: str) -> bool:
    """Verify whether a quote substring exists in raw_text (normalized whitespace/case)."""
    cleaned = quote.strip().strip('"').strip("'").strip("“”").strip()
    if not cleaned or "not mentioned" in cleaned.lower():
        return False
    norm_quote = _normalize_text(cleaned)
    norm_raw = _normalize_text(raw_text)
    if len(norm_quote) < 4:
        return False
    if norm_quote in norm_raw:
        return True
    # Check longest chunk if LLM concatenated with "..."
    parts = [p.strip() for p in norm_quote.split("...") if len(p.strip()) >= 4]
    return bool(parts) and all(p in norm_raw for p in parts)


def enforce_conservative_classification(item: Dict[str, Any], raw_text: str) -> Dict[str, Any]:
    """Never silently promote vague or ungrounded assumptions into confirmed requirements."""
    quote_verified = verify_quote_in_source(item.get("quote", ""), raw_text)
    status = item.get("status", "unclear")
    title_and_quote = f"{item.get('title', '')} {item.get('quote', '')}".lower()

    if "not mentioned" in str(item.get("quote", "")).lower():
        status = "missing"
    elif status == "confirmed":
        # Guard against AI prematurely confirming unverified quotes or vague terms
        if not quote_verified:
            status = "unclear"
        elif any(v in title_and_quote for v in ("like the usual", "like usual", "as usual", "etc")):
            status = "unclear"

    item["quote_verified"] = quote_verified
    item["status"] = status
    if not item.get("clarification_question"):
        item["clarification_question"] = f"Please confirm exact acceptance criteria and edge cases for: {item['title']}."
    return item


def _resolve_endpoint(settings: Settings) -> str:
    provider = settings.llm_provider.lower().strip()
    if provider == "custom":
        if not settings.llm_base_url.strip():
            raise LLMServiceError("LLM_PROVIDER=custom requires LLM_BASE_URL to be configured.", 500)
        return settings.llm_base_url.strip()
    if provider in PROVIDER_ENDPOINTS:
        return PROVIDER_ENDPOINTS[provider]
    raise LLMServiceError(f"Unsupported LLM_PROVIDER '{settings.llm_provider}'.", 500)


async def _call_chat_completion_json(
    *,
    settings: Settings,
    system_prompt: str,
    user_prompt: str,
    temperature: float = 0.15,
) -> Dict[str, Any]:
    if not settings.is_llm_configured:
        raise LLMServiceError("No server-side LLM API key is configured.", 503)

    url = _resolve_endpoint(settings)
    headers = {
        "Authorization": f"Bearer {settings.llm_api_key.strip()}",
        "Content-Type": "application/json",
    }
    body = {
        "model": settings.llm_model,
        "temperature": temperature,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }

    try:
        async with httpx.AsyncClient(timeout=float(settings.llm_timeout_seconds)) as client:
            response = await client.post(url, headers=headers, json=body)
    except httpx.TimeoutException as exc:
        logger.warning("LLM API timeout after %ss: %s", settings.llm_timeout_seconds, exc)
        raise LLMServiceError(
            f"LLM provider timed out after {settings.llm_timeout_seconds}s. Please retry.",
            status_code=504,
        ) from exc
    except httpx.HTTPError as exc:
        logger.error("LLM network error: %s", exc)
        raise LLMServiceError(f"Failed to reach LLM provider: {exc}", status_code=502) from exc

    if response.status_code >= 400:
        detail = response.text[:300]
        try:
            err_json = response.json()
            detail = err_json.get("error", {}).get("message", detail)
        except Exception:
            pass
        logger.warning("LLM API HTTP %s: %s", response.status_code, detail)
        raise LLMServiceError(f"LLM API returned HTTP {response.status_code}: {detail}", status_code=502)

    try:
        payload = response.json()
        content = payload["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        logger.warning("Unexpected LLM response envelope: %s", exc)
        raise LLMServiceError("LLM provider returned an unexpected response structure.", status_code=502) from exc

    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip(), flags=re.IGNORECASE)
    try:
        return json.loads(cleaned)
    except ValueError as exc:
        logger.warning("Invalid JSON from LLM: %s", cleaned[:300])
        raise LLMServiceError("LLM returned invalid JSON output.", status_code=502) from exc


async def extract_requirements(
    *,
    settings: Settings,
    client_name: str,
    project_context: str,
    raw_text: str,
    prefer_live_ai: bool = True,
) -> Dict[str, Any]:
    """Extract structured requirements with verbatim quotes and conservative statuses."""
    if prefer_live_ai and settings.is_llm_configured:
        system_prompt = (
            "You are ScopePilot, an expert software project scope analyst.\n"
            "Extract discrete features, deliverables, dependencies, and project constraints from the client message.\n"
            "Return VALID JSON ONLY matching:\n"
            "{\n"
            '  "brief_summary": "1-2 sentence objective summary of what is requested",\n'
            '  "constraints": ["explicit timeline, budget, platform, or compliance constraint"],\n'
            '  "requirements": [\n'
            "    {\n"
            '      "title": "Short deliverable title",\n'
            '      "description": "1 concise sentence describing the deliverable",\n'
            '      "category": "feature" | "deliverable" | "dependency" | "constraint",\n'
            '      "quote": "Exact verbatim substring from client text, or \'Not mentioned in client message\'",\n'
            '      "status": "confirmed" | "unclear" | "missing",\n'
            '      "base_hours": number (between 4 and 80),\n'
            '      "dep_buffer": number (between 1 and 16),\n'
            '      "dependency_note": "1 concise sentence explaining technical dependencies or gaps",\n'
            '      "clarification_question": "1 clear question to resolve ambiguity or confirm criteria",\n'
            '      "clarification_priority": "high" | "medium" | "low"\n'
            "    }\n"
            "  ]\n"
            "}\n"
            "Strict Rules:\n"
            "1. Never convert vague terms ('modern', 'simple', 'dashboard', 'like usual') into 'confirmed'. Mark them 'unclear'.\n"
            "2. Include 1-2 essential unmentioned items (e.g. hosting/domain, assets, QA/legal pages, auth) marked 'missing' with quote 'Not mentioned in client message'.\n"
            "3. Every non-missing item MUST cite an exact verbatim substring from the client text."
        )
        user_prompt = (
            f"Client: {client_name}\n"
            f"Project Context: {project_context}\n"
            f"Client Request:\n{raw_text}"
        )
        raw_json = await _call_chat_completion_json(
            settings=settings,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.15,
        )
        try:
            validated = LLMExtractionPayload.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("LLM extraction schema validation error: %s", exc)
            raise LLMServiceError("LLM extraction output failed schema validation.", status_code=502) from exc

        items = [
            enforce_conservative_classification(item.model_dump(), raw_text)
            for item in validated.requirements
        ]
        return {
            "brief_summary": validated.brief_summary,
            "constraints": validated.constraints,
            "requirements": items,
            "source": f"Live AI ({settings.llm_provider}/{settings.llm_model})",
            "used_fallback": False,
        }

    # Explicit Heuristic Fallback when no live LLM key is configured on the server
    return heuristic_extract_requirements(
        client_name=client_name,
        project_context=project_context,
        raw_text=raw_text,
    )


def heuristic_extract_requirements(
    *,
    client_name: str,
    project_context: str,
    raw_text: str,
) -> Dict[str, Any]:
    """Transparent rule-based parser used only when server LLM key is not configured."""
    lower = raw_text.lower()
    items: List[Dict[str, Any]] = []

    def find_quote(keywords: List[str]) -> str:
        # Find the clause or sentence containing any keyword
        clauses = re.split(r"[.!?\n,;]+", raw_text)
        for clause in clauses:
            cl_low = clause.lower()
            if any(k in cl_low for k in keywords):
                snippet = clause.strip()
                if len(snippet) >= 4:
                    return f'"{snippet[:140]}"'
        return "Not mentioned in client message"

    patterns = [
        {
            "keys": ["e-commerce", "ecommerce", "store", "shop", "catalog", "website", "portal", "landing", "ui"],
            "title": "Core Frontend UI & Primary Pages",
            "category": "deliverable",
            "base_hours": 16,
            "dep_buffer": 4,
            "dep_note": "Responsive layout, navigation, and mobile breakpoints require design/content clarity.",
            "question": "How many pages/views are needed and are brand assets (logo, copy, images) already prepared?",
            "priority": "high",
        },
        {
            "keys": ["payment", "upi", "stripe", "razorpay", "checkout", "card", "billing", "subscription"],
            "title": "Payment Gateway & Webhook Integration",
            "category": "feature",
            "base_hours": 12,
            "dep_buffer": 4,
            "dep_note": "Requires merchant KYC approval, payment webhook verification, and failure/refund handling.",
            "question": "Which payment provider (Razorpay/Stripe) will be used and is merchant KYC already approved?",
            "priority": "high",
        },
        {
            "keys": ["admin", "dashboard", "inventory", "crm", "manage"],
            "title": "Admin Management Dashboard",
            "category": "feature",
            "base_hours": 16,
            "dep_buffer": 4,
            "dep_note": "Admin permissions, CRUD actions, exports, and reporting metrics need explicit definition.",
            "question": "What exact actions and metrics must admins view or manage in the dashboard?",
            "priority": "high",
        },
        {
            "keys": ["login", "auth", "signup", "multi-tenant", "role", "invite", "user account"],
            "title": "Authentication & Role Access Control",
            "category": "feature",
            "base_hours": 14,
            "dep_buffer": 4,
            "dep_note": "Password reset flows, session security, and role boundaries must be specified.",
            "question": "Which user roles are needed and is email/password sufficient or is OAuth/SSO required?",
            "priority": "medium",
        },
        {
            "keys": ["whatsapp", "email", "notification", "sms", "alert"],
            "title": "Automated Client Notifications",
            "category": "deliverable",
            "base_hours": 8,
            "dep_buffer": 3,
            "dep_note": "Third-party messaging templates and sender domain verification add external lead time.",
            "question": "Which trigger events require notifications and who covers third-party messaging API fees?",
            "priority": "medium",
        },
        {
            "keys": ["tracking", "booking", "calendar", "slot", "csv", "upload", "ai", "analytics", "search"],
            "title": "Core Workflow & Data Processing Logic",
            "category": "feature",
            "base_hours": 14,
            "dep_buffer": 4,
            "dep_note": "Edge cases, validation rules, and third-party API sync rules are currently unspecified.",
            "question": "What are the exact inputs, edge-case rules, and expected outputs for this core workflow?",
            "priority": "high",
        },
    ]

    for pat in patterns:
        if any(k in lower for k in pat["keys"]):
            quote = find_quote(pat["keys"])
            has_vague = any(v in raw_text.lower() for v in VAGUE_PHRASES)
            status = "unclear" if (has_vague or quote == "Not mentioned in client message") else "confirmed"
            items.append(
                enforce_conservative_classification(
                    {
                        "title": pat["title"],
                        "description": f"Extracted from client request for {project_context}.",
                        "category": pat["category"],
                        "quote": quote,
                        "status": status,
                        "base_hours": pat["base_hours"],
                        "dep_buffer": pat["dep_buffer"],
                        "dependency_note": pat["dep_note"],
                        "clarification_question": pat["question"],
                        "clarification_priority": pat["priority"],
                    },
                    raw_text,
                )
            )

    if not items:
        first_sentence = raw_text.strip().splitlines()[0][:140]
        items.append(
            enforce_conservative_classification(
                {
                    "title": "Primary Application Deliverable",
                    "description": "Core functionality requested by client.",
                    "category": "feature",
                    "quote": f'"{first_sentence}"',
                    "status": "unclear",
                    "base_hours": 16,
                    "dep_buffer": 4,
                    "dependency_note": "Detailed user flows and acceptance criteria need breakdown.",
                    "clarification_question": "Can you share a bulleted list of the exact screens and user actions required for v1?",
                    "clarification_priority": "high",
                },
                raw_text,
            )
        )

    # Always flag unmentioned hosting/content essentials if absent
    if not any(k in lower for k in ("hosting", "domain", "deploy", "aws", "vercel", "netlify")):
        items.append(
            enforce_conservative_classification(
                {
                    "title": "Hosting, Domain, SSL & Deployment Ownership",
                    "description": "Production hosting environment, DNS setup, and SSL configuration.",
                    "category": "dependency",
                    "quote": "Not mentioned in client message",
                    "status": "missing",
                    "base_hours": 5,
                    "dep_buffer": 2,
                    "dependency_note": "Production release requires cloud hosting account ownership and DNS access.",
                    "clarification_question": "Who owns and pays for domain, cloud hosting, and third-party API accounts?",
                    "clarification_priority": "high",
                },
                raw_text,
            )
        )

    constraints: List[str] = []
    budget_match = re.search(r"(?:₹|rs\.?|inr|\$|usd)\s?[\d,]+", raw_text, flags=re.IGNORECASE)
    if budget_match:
        constraints.append(f"Stated budget reference: {budget_match.group(0)}")
    days_match = re.search(r"\b\d+\s*(?:days?|weeks?)\b", raw_text, flags=re.IGNORECASE)
    if days_match:
        constraints.append(f"Stated timeline target: {days_match.group(0)}")

    return {
        "brief_summary": (
            f"Initial scope evaluation for {client_name} ({project_context}). "
            f"Parsed {len(items)} scope items via deterministic keyword rules (configure server LLM_API_KEY for live AI parsing)."
        ),
        "constraints": constraints,
        "requirements": items,
        "source": "Heuristic Fallback (No Server LLM Key)",
        "used_fallback": True,
    }


async def analyze_scope_change(
    *,
    settings: Settings,
    baseline_deliverables: List[Dict[str, Any]],
    exclusions: List[str],
    new_request_text: str,
    hourly_rate: float,
    daily_hours: float,
) -> Dict[str, Any]:
    """Compare a new client request against a locked ScopeBaseline."""
    if settings.is_llm_configured:
        deliverable_lines = "\n".join(
            f"- {d.get('title')} ({d.get('total_hours', '?')}h): {d.get('dependency_note', '')}"
            for d in baseline_deliverables
        )
        exclusion_lines = "\n".join(f"- {e}" for e in exclusions) or "- None listed"

        system_prompt = (
            "You are ScopePilot's Scope Change Guardian.\n"
            "Compare a new client message against the LOCKED approved v1 project baseline.\n"
            "Classify the request into EXACTLY ONE of:\n"
            '- "Already Included": explicitly covered by an approved baseline deliverable.\n'
            '- "Clarification": minor detail/preference inside an existing baseline deliverable with negligible extra effort.\n'
            '- "Additional Scope": clearly adds new functionality, integrations, platforms, or excluded items.\n'
            '- "Needs Review": ambiguous request that could expand scope and needs developer inspection.\n'
            "Return VALID JSON ONLY:\n"
            "{\n"
            '  "classification": "Already Included" | "Clarification" | "Additional Scope" | "Needs Review",\n'
            '  "explanation": "2-3 concise sentences citing what matches or diverges from the locked baseline.",\n'
            '  "detected_items": [\n'
            '    {"feature": "Item name", "extra_hours": number (0 if Already Included), "rationale": "Why"}\n'
            "  ],\n"
            '  "suggested_reply": "Polite 2-3 sentence client reply without inventing currency amounts."\n'
            "}"
        )
        user_prompt = (
            f"LOCKED v1 DELIVERABLES:\n{deliverable_lines}\n\n"
            f"EXPLICIT EXCLUSIONS:\n{exclusion_lines}\n\n"
            f"NEW CLIENT MESSAGE:\n\"{new_request_text}\""
        )
        raw_json = await _call_chat_completion_json(
            settings=settings,
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.15,
        )
        try:
            validated = LLMScopeChangePayload.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("LLM scope change validation error: %s", exc)
            raise LLMServiceError("LLM scope change response failed schema validation.", status_code=502) from exc

        extra_hours = round(sum(max(0.0, item.extra_hours) for item in validated.detected_items), 1)
        if validated.classification == "Already Included":
            extra_hours = 0.0
        return _finalize_scope_change_math(
            classification=validated.classification,
            explanation=validated.explanation,
            detected_items=[i.model_dump() for i in validated.detected_items],
            extra_hours=extra_hours,
            suggested_reply=validated.suggested_reply,
            hourly_rate=hourly_rate,
            daily_hours=daily_hours,
            source=f"Live AI ({settings.llm_provider}/{settings.llm_model})",
        )

    return heuristic_analyze_scope_change(
        baseline_deliverables=baseline_deliverables,
        exclusions=exclusions,
        new_request_text=new_request_text,
        hourly_rate=hourly_rate,
        daily_hours=daily_hours,
    )


def heuristic_analyze_scope_change(
    *,
    baseline_deliverables: List[Dict[str, Any]],
    exclusions: List[str],
    new_request_text: str,
    hourly_rate: float,
    daily_hours: float,
) -> Dict[str, Any]:
    lower = new_request_text.lower()
    baseline_text = " ".join(str(d.get("title", "")).lower() for d in baseline_deliverables)

    detected: List[Dict[str, Any]] = []
    rules = [
        (("vendor", "marketplace", "multi-seller", "seller"), "Multi-Vendor Seller Onboarding & Payouts", 34.0, "Adds marketplace architecture outside single-store v1 baseline."),
        (("loyalty", "wallet", "points", "referral"), "Loyalty Points Wallet & Redemption Ledger", 18.0, "New customer balance/wallet system not in v1 deliverables."),
        (("quickbooks", "xero", "erp", "crm sync", "salesforce"), "Third-Party ERP/Accounting API Sync", 22.0, "External bi-directional integration absent from baseline."),
        (("white-label", "white label", "custom domain"), "White-Label Custom Domain & Routing", 16.0, "Multi-domain tenant routing not covered in v1."),
        (("mobile app", "ios", "android", "react native", "flutter"), "Native Mobile Applications (iOS & Android)", 85.0, "Separate native mobile codebases explicitly outside web v1."),
    ]
    for keywords, feature_name, hours, rationale in rules:
        if any(k in lower for k in keywords):
            detected.append({"feature": feature_name, "extra_hours": hours, "rationale": rationale})

    if detected:
        classification = "Additional Scope"
        extra_hours = sum(d["extra_hours"] for d in detected)
        explanation = (
            "The message introduces new capabilities not listed in the locked v1 deliverables "
            "or explicitly listed in v1 exclusions."
        )
        reply = (
            "Thanks for sharing this idea! Because these additions fall outside our locked v1 baseline, "
            "we can handle them as a separate Change Request or schedule them cleanly into Phase 2."
        )
    else:
        # Check token overlap with baseline deliverables
        msg_tokens = {t for t in re.findall(r"[a-z]{4,}", lower) if t not in {"please", "could", "would", "about", "there", "their", "should"}}
        base_tokens = set(re.findall(r"[a-z]{4,}", baseline_text))
        overlap = msg_tokens & base_tokens

        if any(w in lower for w in ("color", "font", "copy", "text change", "typo", "logo")):
            classification = "Clarification"
            extra_hours = 1.0
            detected.append({"feature": "Minor UI/Copy Clarification", "extra_hours": 1.0, "rationale": "Fits within minor revision allowance."})
            explanation = "Appears to clarify visual or copy details within an existing approved deliverable."
            reply = "Got it — we will note this clarification under our existing v1 deliverable and revision allowance."
        elif overlap and not any(w in lower for w in ("also add", "new feature", "another", "extra", "plus")):
            classification = "Already Included"
            extra_hours = 0.0
            detected.append({"feature": f"Related to existing scope ({', '.join(sorted(overlap)[:3])})", "extra_hours": 0.0, "rationale": "Matches locked deliverable keywords."})
            explanation = "Keywords align with existing deliverables in the locked v1 baseline."
            reply = "Confirmed — this detail is already covered within our locked v1 deliverables."
        else:
            classification = "Needs Review"
            extra_hours = 8.0
            detected.append({"feature": "Unverified Scope Request", "extra_hours": 8.0, "rationale": "Heuristic matcher could not confirm overlap with locked baseline."})
            explanation = (
                "This request does not clearly match an approved baseline deliverable. "
                "Human review is required before accepting it into v1."
            )
            reply = "Thanks for flagging this! Let me review how this fits against our locked v1 baseline and share an impact estimate."

    return _finalize_scope_change_math(
        classification=classification,
        explanation=explanation,
        detected_items=detected,
        extra_hours=extra_hours,
        suggested_reply=reply,
        hourly_rate=hourly_rate,
        daily_hours=daily_hours,
        source="Heuristic Fallback (No Server LLM Key)",
    )


def _finalize_scope_change_math(
    *,
    classification: str,
    explanation: str,
    detected_items: List[Dict[str, Any]],
    extra_hours: float,
    suggested_reply: str,
    hourly_rate: float,
    daily_hours: float,
    source: str,
) -> Dict[str, Any]:
    if classification == "Already Included" or extra_hours <= 0:
        min_cost = 0.0
        max_cost = 0.0
        extra_days = 0
    else:
        min_cost = round(extra_hours * 0.9 * hourly_rate)
        max_cost = round(extra_hours * 1.2 * hourly_rate)
        working = max(1.0, extra_hours / max(1.0, daily_hours))
        extra_days = max(1, round(working * (7.0 / 5.0)))

    return {
        "classification": classification,
        "explanation": explanation,
        "detected_items": detected_items,
        "extra_hours": round(extra_hours, 1),
        "extra_min_cost": min_cost,
        "extra_max_cost": max_cost,
        "extra_days": extra_days,
        "suggested_reply": suggested_reply,
        "analysis_source": source,
    }
