"""Server-side LLM integration service with strict JSON validation, model fallback, and evidence verification.

API keys never leave the server. Supports Groq, OpenAI, or any OpenAI-compatible
chat completions endpoint via httpx with explicit timeouts, model-404 fallback, and
structured error handling.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Literal, Optional

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.config import Settings
from app.services.feasibility import COMPLEXITY_HOUR_BOUNDS

logger = logging.getLogger("scopepilot.llm")

PROVIDER_ENDPOINTS = {
    "groq": "https://api.groq.com/openai/v1/chat/completions",
    "openai": "https://api.openai.com/v1/chat/completions",
}

VAGUE_PHRASES = (
    "modern",
    "nice",
    "like the usual",
    "like usual",
    "as usual",
    "user-friendly",
    "fast",
    "scalable",
    "etc",
    "and more",
)


class LLMServiceError(Exception):
    """Raised when a configured live LLM call fails or returns invalid data."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class LLMEffortBreakdown(BaseModel):
    frontend: float = Field(default=0.0, ge=0.0, le=200.0)
    backend: float = Field(default=0.0, ge=0.0, le=200.0)
    database: float = Field(default=0.0, ge=0.0, le=100.0)
    integration: float = Field(default=0.0, ge=0.0, le=120.0)
    testing: float = Field(default=0.0, ge=0.0, le=100.0)
    documentation: float = Field(default=0.0, ge=0.0, le=60.0)


class LLMRequirementItem(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    description: str = Field(default="", max_length=1500)
    category: Literal[
        "functional",
        "non_functional",
        "feature",
        "subfeature",
        "deliverable",
        "constraint",
        "integration",
        "dependency",
    ] = "functional"
    quote: str = Field(default="Not mentioned in client message", max_length=800)
    status: Literal["confirmed", "unclear", "missing"] = "unclear"
    complexity: Literal["low", "medium", "high", "very_high"] = "medium"
    confidence: float = Field(default=0.6, ge=0.0, le=1.0)
    base_hours: float = Field(default=8.0, ge=1.0, le=250.0)
    dep_buffer: float = Field(default=2.0, ge=0.0, le=80.0)
    effort_breakdown: Optional[LLMEffortBreakdown] = None
    dependencies: List[str] = Field(default_factory=list)
    dependency_note: str = Field(default="Standard integration & QA requirement", max_length=800)
    clarification_question: str = Field(default="", max_length=800)
    clarification_priority: Literal["high", "medium", "low"] = "medium"


class LLMContradictionItem(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=4, max_length=1000)
    quote_a: str = Field(default="", max_length=400)
    quote_b: str = Field(default="", max_length=400)
    severity: Literal["high", "medium", "low"] = "medium"
    clarification_question: str = Field(default="", max_length=600)


class LLMExtractionPayload(BaseModel):
    brief_summary: str = Field(default="", max_length=2000)
    constraints: List[str] = Field(default_factory=list)
    client_responsibilities: List[str] = Field(default_factory=list)
    developer_responsibilities: List[str] = Field(default_factory=list)
    acceptance_criteria: List[str] = Field(default_factory=list)
    contradictions: List[LLMContradictionItem] = Field(default_factory=list)
    requirements: List[LLMRequirementItem] = Field(min_length=1)


class LLMScopeAdditionItem(BaseModel):
    feature: str = Field(min_length=2, max_length=240)
    complexity: Literal["low", "medium", "high", "very_high"] = "medium"
    extra_hours: float = Field(default=8.0, ge=0.0, le=300.0)
    rationale: str = Field(default="", max_length=600)


class LLMScopeChangePayload(BaseModel):
    classification: Literal[
        "Already Included",
        "Clarification",
        "Additional Scope",
        "Needs Review",
    ]
    related_baseline_requirement: str = Field(default="None — net-new scope", max_length=400)
    explanation: str = Field(min_length=5, max_length=2000)
    supporting_evidence: str = Field(default="", max_length=1500)
    uncertainty: str = Field(default="", max_length=1000)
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
    parts = [p.strip() for p in norm_quote.split("...") if len(p.strip()) >= 4]
    return bool(parts) and all(p in norm_raw for p in parts)


def _default_effort_breakdown(base_hours: float, dep_buffer: float, category: str) -> Dict[str, float]:
    if category in ("constraint", "non_functional", "dependency"):
        return {
            "ui_ux": round(base_hours * 0.05, 1),
            "frontend": round(base_hours * 0.20, 1),
            "backend": round(base_hours * 0.55, 1),
            "database": round(base_hours * 0.20, 1),
            "integration": round(dep_buffer, 1),
            "testing": round(base_hours * 0.15, 1),
            "documentation": round(max(0.5, base_hours * 0.05), 1),
        }
    return {
        "ui_ux": round(base_hours * 0.15, 1),
        "frontend": round(base_hours * 0.35, 1),
        "backend": round(base_hours * 0.35, 1),
        "database": round(base_hours * 0.15, 1),
        "integration": round(dep_buffer, 1),
        "testing": round((base_hours + dep_buffer) * 0.15, 1),
        "documentation": round(max(0.5, base_hours * 0.05), 1),
    }


def _bound_hours_for_complexity(base_hours: float, complexity: str) -> float:
    low_b, high_b = COMPLEXITY_HOUR_BOUNDS.get(complexity, (4.0, 24.0))
    return round(max(low_b, min(high_b, base_hours)), 1)


def enforce_conservative_classification(
    item: Dict[str, Any],
    raw_text: str,
    idx: int = 0,
    clamp_hours: bool = True,
) -> Dict[str, Any]:
    """Never silently promote vague or ungrounded assumptions into confirmed requirements."""
    quote_verified = verify_quote_in_source(item.get("quote", ""), raw_text)
    status = item.get("status", "unclear")
    title_and_quote = f"{item.get('title', '')} {item.get('quote', '')}".lower()

    if "not mentioned" in str(item.get("quote", "")).lower():
        status = "missing"
    elif status == "confirmed":
        if not quote_verified:
            status = "unclear"
        elif any(v in title_and_quote for v in ("like the usual", "like usual", "as usual", "etc", "and more")):
            status = "unclear"

    if status == "missing":
        evidence_strength = "none"
        confidence = min(float(item.get("confidence", 0.35)), 0.45)
    elif status == "confirmed" and quote_verified:
        evidence_strength = "strong"
        confidence = max(float(item.get("confidence", 0.85)), 0.8)
    elif quote_verified:
        evidence_strength = "moderate"
        confidence = min(max(float(item.get("confidence", 0.6)), 0.45), 0.79)
    else:
        evidence_strength = "weak"
        confidence = min(float(item.get("confidence", 0.45)), 0.55)

    base_hours = max(1.0, float(item.get("base_hours", 8.0)))
    complexity = item.get("complexity") or ("high" if base_hours >= 18 else ("low" if base_hours <= 6 else "medium"))
    if clamp_hours:
        base_hours = _bound_hours_for_complexity(base_hours, complexity)
    dep_buffer = max(0.0, min(16.0, float(item.get("dep_buffer", 2.0))))
    category = item.get("category", "functional")
    breakdown = item.get("effort_breakdown")
    if not isinstance(breakdown, dict) or sum(float(v or 0) for v in breakdown.values()) <= 0:
        breakdown = _default_effort_breakdown(base_hours, dep_buffer, category)

    item["req_code"] = item.get("req_code") or f"REQ-{idx + 1:02d}"
    item["quote_verified"] = quote_verified
    item["status"] = status
    item["evidence_strength"] = evidence_strength
    item["confidence"] = round(confidence, 2)
    item["complexity"] = complexity
    item["base_hours"] = base_hours
    item["dep_buffer"] = dep_buffer
    item["effort_breakdown"] = breakdown
    item["dependencies"] = [str(d).strip() for d in (item.get("dependencies") or []) if str(d).strip()]
    if not item.get("clarification_question"):
        item["clarification_question"] = f"Please confirm exact acceptance criteria and edge cases for: {item['title']}."
    return item


def detect_contradictions_and_gaps(
    *,
    raw_text: str,
    requirements: List[Dict[str, Any]],
    existing_contradictions: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """Deterministic checks for contradictions, missing provider specs, and dependency conflicts."""
    lower = raw_text.lower()
    contradictions: List[Dict[str, Any]] = list(existing_contradictions or [])
    seen_titles = {c.get("title", "").lower() for c in contradictions}

    def add_contradiction(
        title: str,
        description: str,
        quote_a: str,
        quote_b: str,
        severity: str,
        clarification_question: str,
    ) -> None:
        if title.lower() in seen_titles:
            return
        seen_titles.add(title.lower())
        contradictions.append(
            {
                "id": f"ctr-{len(contradictions) + 1}",
                "title": title,
                "description": description,
                "quote_a": quote_a,
                "quote_b": quote_b,
                "severity": severity,
                "clarification_question": clarification_question,
            }
        )

    # 1. Cross-platform mobile contradiction (mentions iOS & Android vs. single platform or web-only wording)
    has_ios = "ios" in lower or "iphone" in lower
    has_android = "android" in lower
    has_web_only = "website only" in lower or "web only" in lower
    if (has_ios or has_android) and has_web_only:
        add_contradiction(
            "Platform Scope Conflict (Web-Only vs. Mobile App)",
            "The brief references mobile platforms alongside a web-only constraint.",
            "Mobile platform reference (iOS/Android)",
            "Web-only constraint",
            "high",
            "Should v1 deliver a responsive web app only, or also native iOS/Android mobile apps?",
        )
    elif has_ios and has_android and ("only android" in lower or "android apk" in lower or "android deliverable" in lower):
        add_contradiction(
            "iOS vs. Android Deliverable Mismatch",
            "Both iOS and Android are requested, but deliverables specify Android only.",
            "iOS & Android mentioned",
            "Android-only deliverable specified",
            "high",
            "Do you require both iOS App Store and Android Play Store releases in v1, or Android only?",
        )

    # 2. Payment integration without naming payment provider
    payment_mentioned = any(k in lower for k in ("payment", "checkout", "card", "upi", "subscription", "billing"))
    provider_named = any(k in lower for k in ("stripe", "razorpay", "paypal", "cashfree", "payu", "square", "adyen", "phonepe"))
    if payment_mentioned and not provider_named:
        add_contradiction(
            "Unspecified Payment Gateway Provider",
            "Payment processing is requested without identifying which payment gateway or merchant account will be used.",
            "Payment/checkout requested",
            "No gateway provider named",
            "high",
            "Which payment gateway (e.g., Razorpay, Stripe, PayPal) will be used, and is KYC/merchant approval complete?",
        )

    # 3. Real-time / live updates without latency, protocol, or concurrency definition
    realtime_mentioned = any(k in lower for k in ("real-time", "realtime", "real time", "live tracking", "live chat", "instant sync"))
    latency_defined = any(k in lower for k in ("websocket", "polling", "ms", "seconds", "sla", "latency", "sse"))
    if realtime_mentioned and not latency_defined:
        add_contradiction(
            "Undefined Real-Time Latency & Delivery Mechanism",
            "Real-time behavior is requested without specifying expected update delay, concurrency, or push protocol.",
            "Real-time / live updates requested",
            "No latency or sync specification",
            "medium",
            "Does 'real-time' require sub-second WebSockets, or are 10–30 second status refreshes acceptable?",
        )

    # 4. Admin panel without permission/role definition
    admin_mentioned = any(k in lower for k in ("admin panel", "admin dashboard", "backoffice", "back office"))
    perms_defined = any(k in lower for k in ("rbac", "role", "permission", "read-only", "superadmin", "approve", "refund"))
    if admin_mentioned and not perms_defined:
        add_contradiction(
            "Admin Dashboard Permissions Unspecified",
            "An admin dashboard is requested without defining user roles, permissions, or exact management actions.",
            "Admin panel requested",
            "No roles or permissions defined",
            "medium",
            "Who will access the admin dashboard and what exact actions (orders, inventory, refunds, user roles) do they need?",
        )

    # 5. Wire cross-feature dependencies deterministically when missing
    titles = [r["title"] for r in requirements]
    has_auth = next((t for t in titles if any(k in t.lower() for k in ("auth", "login", "account", "tenant"))), None)
    has_pay = next((t for t in titles if any(k in t.lower() for k in ("payment", "billing", "checkout", "stripe", "razorpay"))), None)
    for req in requirements:
        deps = list(req.get("dependencies") or [])
        t_low = req["title"].lower()
        if has_auth and req["title"] != has_auth and any(k in t_low for k in ("admin", "dashboard", "order", "booking", "invite")):
            if has_auth not in deps:
                deps.append(has_auth)
        if has_pay and req["title"] != has_pay and any(k in t_low for k in ("order", "booking", "subscription")):
            if has_pay not in deps:
                deps.append(has_pay)
        req["dependencies"] = deps

    return contradictions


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

    candidate_models = settings.llm_candidate_models
    last_error: Optional[LLMServiceError] = None

    for idx, model_name in enumerate(candidate_models):
        body = {
            "model": model_name,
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
            logger.warning("LLM API timeout (%s) after %ss: %s", model_name, settings.llm_timeout_seconds, exc)
            raise LLMServiceError(
                f"AI service timed out after {settings.llm_timeout_seconds}s. Please try again.",
                status_code=504,
            ) from exc
        except httpx.HTTPError as exc:
            logger.error("LLM network error (%s): %s", model_name, exc)
            raise LLMServiceError(f"Unable to reach AI provider: {exc}", status_code=502) from exc

        if response.status_code == 429:
            logger.warning("LLM rate limit hit (%s)", model_name)
            raise LLMServiceError("AI provider rate limit reached. Please wait a moment and retry.", status_code=429)

        if response.status_code in (401, 403):
            raise LLMServiceError("AI provider rejected the configured server API key.", status_code=502)

        if response.status_code >= 400:
            detail = response.text[:300]
            try:
                err_json = response.json()
                detail = err_json.get("error", {}).get("message", detail)
            except Exception:
                pass
            detail_low = detail.lower()
            is_model_unavailable = response.status_code == 404 or "model_not_found" in detail_low or "decommissioned" in detail_low
            logger.warning("LLM HTTP %s for model %s: %s", response.status_code, model_name, detail)
            last_error = LLMServiceError(f"AI provider error ({response.status_code}): {detail}", status_code=502)
            # Retry with next supported candidate model only when the model ID itself is unavailable/deprecated
            if is_model_unavailable and idx < len(candidate_models) - 1:
                continue
            raise last_error

        try:
            payload = response.json()
            content = payload["choices"][0]["message"]["content"]
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            logger.warning("Unexpected LLM response envelope: %s", exc)
            raise LLMServiceError("AI provider returned an unexpected response structure.", status_code=502) from exc

        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip(), flags=re.IGNORECASE)
        try:
            parsed = json.loads(cleaned)
            parsed["_resolved_model"] = model_name
            return parsed
        except ValueError as exc:
            logger.warning("Invalid JSON from LLM (%s): %s", model_name, cleaned[:300])
            raise LLMServiceError("AI provider returned invalid JSON output.", status_code=502) from exc

    raise last_error or LLMServiceError("All configured AI models were unavailable.", status_code=502)


async def extract_requirements(
    *,
    settings: Settings,
    client_name: str,
    project_context: str,
    raw_text: str,
    prefer_live_ai: bool = True,
) -> Dict[str, Any]:
    """Extract evidence-grounded requirements, responsibilities, acceptance criteria, and contradictions."""
    if prefer_live_ai and settings.is_llm_configured:
        system_prompt = (
            "You are ScopePilot, an expert software project scope analyst.\n"
            "Extract all functional requirements, non-functional requirements, features, subfeatures, "
            "deliverables, technical constraints, integrations, external dependencies, responsibilities, "
            "acceptance criteria, missing details, and contradictions from the client brief.\n"
            "Return VALID JSON ONLY matching:\n"
            "{\n"
            '  "brief_summary": "1-2 sentence objective summary of the project",\n'
            '  "constraints": ["explicit timeline, budget, platform, or compliance constraint"],\n'
            '  "client_responsibilities": ["action/asset the client must provide"],\n'
            '  "developer_responsibilities": ["engineering deliverable/standard the developer owns"],\n'
            '  "acceptance_criteria": ["testable condition defining v1 completion"],\n'
            '  "contradictions": [\n'
            '    {"title": "Conflict title", "description": "Why they conflict", "quote_a": "First quote", "quote_b": "Second quote", "severity": "high"|"medium"|"low", "clarification_question": "Question to resolve"}\n'
            "  ],\n"
            '  "requirements": [\n'
            "    {\n"
            '      "title": "Short requirement title",\n'
            '      "description": "1 concise sentence describing what is needed",\n'
            '      "category": "functional"|"non_functional"|"feature"|"subfeature"|"deliverable"|"constraint"|"integration"|"dependency",\n'
            '      "quote": "Exact verbatim substring from client text, or \'Not mentioned in client message\'",\n'
            '      "status": "confirmed"|"unclear"|"missing",\n'
            '      "complexity": "low"|"medium"|"high"|"very_high",\n'
            '      "confidence": number between 0.0 and 1.0,\n'
            '      "base_hours": number (between 2 and 120),\n'
            '      "dep_buffer": number (between 0 and 40),\n'
            '      "effort_breakdown": {"frontend": number, "backend": number, "database": number, "integration": number, "testing": number, "documentation": number},\n'
            '      "dependencies": ["Exact title of upstream requirement or external system"],\n'
            '      "dependency_note": "1 concise sentence explaining technical dependencies or ambiguity",\n'
            '      "clarification_question": "1 clear question to resolve ambiguity or confirm acceptance criteria",\n'
            '      "clarification_priority": "high"|"medium"|"low"\n'
            "    }\n"
            "  ]\n"
            "}\n"
            "Strict Evidence & Scope Rules:\n"
            "1. Extract ONLY what the client actually requested or implied. Do NOT invent unrequested enterprise modules (e.g. do NOT add multi-property, ERP, housekeeping, loyalty, or analytics unless explicitly mentioned).\n"
            "2. Never invent a quote or convert vague terms ('modern', 'simple', 'dashboard', 'real-time', 'like usual') into 'confirmed'. Mark them 'unclear'.\n"
            "3. Keep base_hours realistic for the feature complexity (Low: 4-10h, Medium: 8-18h, High: 14-30h, Very High: 24-48h) and do NOT add project-wide QA/deployment padding into feature hours.\n"
            "4. Include 1-2 essential unmentioned items (e.g. hosting/domain, auth/roles) marked 'missing' with quote 'Not mentioned in client message'.\n"
            "5. Every non-missing item MUST cite an exact verbatim substring from the client text."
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
        resolved_model = raw_json.pop("_resolved_model", settings.llm_model)
        try:
            validated = LLMExtractionPayload.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("LLM extraction schema validation error: %s", exc)
            raise LLMServiceError("AI extraction output failed validation.", status_code=502) from exc

        items = [
            enforce_conservative_classification(item.model_dump(), raw_text, idx)
            for idx, item in enumerate(validated.requirements)
        ]
        contradictions = detect_contradictions_and_gaps(
            raw_text=raw_text,
            requirements=items,
            existing_contradictions=[c.model_dump() for c in validated.contradictions],
        )
        return {
            "brief_summary": validated.brief_summary,
            "constraints": validated.constraints,
            "client_responsibilities": validated.client_responsibilities,
            "developer_responsibilities": validated.developer_responsibilities,
            "acceptance_criteria": validated.acceptance_criteria,
            "contradictions": contradictions,
            "requirements": items,
            "source": f"Live AI ({settings.llm_provider}/{resolved_model})",
            "used_fallback": False,
        }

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
    """Scope-aware deterministic parser used only when server LLM key is not configured."""
    lower = raw_text.lower()
    items: List[Dict[str, Any]] = []

    def find_quote(keywords: List[str]) -> str:
        clauses = re.split(r"[.!?\n,;]+", raw_text)
        for clause in clauses:
            cl_low = clause.lower()
            if any(k in cl_low for k in keywords):
                snippet = clause.strip()
                if len(snippet) >= 4:
                    return f'"{snippet[:140]}"'
        return "Not mentioned in client message"

    # Match strictly against features actually mentioned by the client (no unrequested inflation!)
    patterns = [
        {
            "keys": ["room management", "rooms", "room catalog", "inventory listing", "product catalog", "storefront", "e-commerce", "ecommerce", "website ui", "landing"],
            "title": "Core Catalog / Room & Listing Management",
            "category": "deliverable",
            "complexity": "medium",
            "base_hours": 10,
            "dep_buffer": 1,
            "deps": [],
            "dep_note": "Listing CRUD, categories/statuses, and responsive frontend views.",
            "question": "What exact fields/attributes are needed per listing (e.g., pricing tiers, variants, photos)?",
            "priority": "high",
        },
        {
            "keys": ["booking", "reservation", "appointment", "slot", "check-in", "check-out", "calendar"],
            "title": "Booking & Reservation Management",
            "category": "functional",
            "complexity": "medium",
            "base_hours": 12,
            "dep_buffer": 2,
            "deps": [],
            "dep_note": "Date availability checks, booking creation, status updates, and conflict prevention.",
            "question": "What cancellation, availability conflict, or approval rules apply to bookings?",
            "priority": "high",
        },
        {
            "keys": ["customer record", "guest record", "guest profile", "customer profile", "guests", "customers", "patient record"],
            "title": "Customer / Guest Records",
            "category": "functional",
            "complexity": "low",
            "base_hours": 6,
            "dep_buffer": 1,
            "deps": [],
            "dep_note": "Searchable customer/guest profiles linked to historical bookings/orders.",
            "question": "Which customer contact or ID details must be captured and searchable?",
            "priority": "medium",
        },
        {
            "keys": ["simple admin", "basic admin"],
            "title": "Simple Admin Overview Dashboard",
            "category": "functional",
            "complexity": "low",
            "base_hours": 8,
            "dep_buffer": 1,
            "deps": [],
            "dep_note": "Single-role admin panel to manage records and view daily activity.",
            "question": "Confirm that a single admin role covers all v1 management tasks.",
            "priority": "medium",
        },
        {
            "keys": ["admin panel", "admin dashboard", "backoffice", "back office"],
            "skip_if": ["simple admin", "basic admin"],
            "title": "Admin Management Dashboard",
            "category": "functional",
            "complexity": "high",
            "base_hours": 14,
            "dep_buffer": 2,
            "deps": [],
            "dep_note": "Admin CRUD actions, status controls, and data views require explicit role definitions.",
            "question": "What exact actions and metrics must admins view or manage in the dashboard?",
            "priority": "high",
        },
        {
            "keys": ["payment", "upi", "stripe", "razorpay", "paypal", "checkout", "card", "billing", "subscription"],
            "title": "Payment Gateway & Webhook Integration",
            "category": "integration",
            "complexity": "high",
            "base_hours": 12,
            "dep_buffer": 3,
            "deps": [],
            "dep_note": "Requires merchant KYC approval, payment webhook verification, and refund/failure handling.",
            "question": "Which payment provider (Razorpay/Stripe) will be used and is merchant KYC already approved?",
            "priority": "high",
        },
        {
            "keys": ["staff management", "staff scheduling", "employee", "shift"],
            "title": "Staff Management & Shift Assignments",
            "category": "functional",
            "complexity": "medium",
            "base_hours": 12,
            "dep_buffer": 2,
            "deps": [],
            "dep_note": "Staff directory, role assignments, and schedule tracking.",
            "question": "Do staff members log in separately or are shifts managed only by the admin?",
            "priority": "medium",
        },
        {
            "keys": ["housekeeping", "room status", "maintenance task", "cleaning"],
            "title": "Housekeeping & Room Status Tracking",
            "category": "functional",
            "complexity": "medium",
            "base_hours": 10,
            "dep_buffer": 1,
            "deps": [],
            "dep_note": "Task queue connecting room state transitions (dirty/clean/inspected) to bookings.",
            "question": "Should housekeeping staff have a mobile view to mark rooms cleaned in real time?",
            "priority": "medium",
        },
        {
            "keys": ["reporting", "reports", "revenue summary", "occupancy report", "csv export"],
            "skip_if": ["advanced analytics", "bi dashboard", "predictive analytics"],
            "title": "Operational Reporting & Export",
            "category": "functional",
            "complexity": "medium",
            "base_hours": 10,
            "dep_buffer": 1,
            "deps": [],
            "dep_note": "Date-filtered summary metrics and downloadable CSV/PDF reports.",
            "question": "Which specific metrics and export formats (CSV/PDF) are needed in v1 reports?",
            "priority": "medium",
        },
        {
            "keys": ["advanced analytics", "bi dashboard", "predictive analytics", "forecasting"],
            "title": "Advanced Analytics & Forecasting Engine",
            "category": "functional",
            "complexity": "high",
            "base_hours": 20,
            "dep_buffer": 3,
            "deps": [],
            "dep_note": "Aggregation pipelines, multi-dimension KPI visualizations, and trend reporting.",
            "question": "Which KPIs, comparison periods, and data aggregation granularities are required?",
            "priority": "high",
        },
        {
            "keys": ["multi-property", "multi property", "multi-tenant", "multiple properties", "chains", "branches"],
            "title": "Multi-Property / Multi-Tenant Architecture",
            "category": "functional",
            "complexity": "very_high",
            "base_hours": 32,
            "dep_buffer": 6,
            "deps": [],
            "dep_note": "Tenant data isolation, property switching, shared vs. property-level pricing and configuration.",
            "question": "Should properties share unified guest histories or stay strictly isolated per branch?",
            "priority": "high",
        },
        {
            "keys": ["complex access control", "rbac", "granular permission", "audit log", "role-based", "multi-role"],
            "title": "Complex Role-Based Access Control (RBAC) & Audit Trail",
            "category": "non_functional",
            "complexity": "high",
            "base_hours": 16,
            "dep_buffer": 3,
            "deps": [],
            "dep_note": "Permission matrix enforcement across endpoints and immutable audit logs.",
            "question": "Please list all distinct user roles and their exact read/write/approval permissions.",
            "priority": "high",
        },
        {
            "keys": ["third-party integration", "third party integration", "ota", "channel manager", "erp", "salesforce", "quickbooks", "pms sync"],
            "title": "Third-Party External System Integrations (OTA/ERP)",
            "category": "integration",
            "complexity": "very_high",
            "base_hours": 24,
            "dep_buffer": 6,
            "deps": [],
            "dep_note": "Bi-directional webhook/API sync, rate-limit retries, and external credential management.",
            "question": "Which exact third-party systems (with sandbox API documentation) must be integrated in v1?",
            "priority": "high",
        },
        {
            "keys": ["automation", "automated workflow", "rule engine", "scheduled job", "dynamic pricing"],
            "title": "Workflow & Rule Automation Engine",
            "category": "functional",
            "complexity": "high",
            "base_hours": 16,
            "dep_buffer": 3,
            "deps": [],
            "dep_note": "Background worker jobs, trigger rules, and failure alerting.",
            "question": "What exact trigger events and automated actions must run without manual approval?",
            "priority": "medium",
        },
        {
            "keys": ["login", "auth", "signup", "user account"],
            "title": "Authentication & Session Management",
            "category": "functional",
            "complexity": "medium",
            "base_hours": 10,
            "dep_buffer": 2,
            "deps": [],
            "dep_note": "Secure login, password reset, and session protection.",
            "question": "Is email/password login sufficient or is Google/SSO required?",
            "priority": "medium",
        },
        {
            "keys": ["whatsapp", "email", "notification", "sms", "alert"],
            "title": "Automated Client Notifications",
            "category": "integration",
            "complexity": "low",
            "base_hours": 7,
            "dep_buffer": 2,
            "deps": [],
            "dep_note": "Third-party messaging templates and sender domain verification add external lead time.",
            "question": "Which trigger events require notifications and who covers third-party messaging API fees?",
            "priority": "medium",
        },
        {
            "keys": ["real-time", "realtime", "order tracking", "live tracking", "websocket"],
            "title": "Real-Time Status & Live Tracking Updates",
            "category": "functional",
            "complexity": "high",
            "base_hours": 14,
            "dep_buffer": 3,
            "deps": [],
            "dep_note": "Requires defining polling vs. WebSocket latency SLA and status event triggers.",
            "question": "Does live tracking require sub-second WebSockets or 15–30 second status updates?",
            "priority": "high",
        },
        {
            "keys": ["mobile app", "ios", "android"],
            "title": "Mobile Application Delivery",
            "category": "deliverable",
            "complexity": "very_high",
            "base_hours": 40,
            "dep_buffer": 6,
            "deps": [],
            "dep_note": "App Store / Play Store review timelines, push certificates, and platform parity must be confirmed.",
            "question": "Are both iOS and Android required for v1, and do you have Apple/Google developer accounts?",
            "priority": "high",
        },
    ]

    for pat in patterns:
        if pat.get("skip_if") and any(sk in lower for sk in pat["skip_if"]):
            continue
        if any(k in lower for k in pat["keys"]):
            quote = find_quote(pat["keys"])
            quote_low = quote.lower()
            has_vague = any(v in quote_low for v in VAGUE_PHRASES) or (
                pat["keys"] == ["admin panel", "admin dashboard", "backoffice", "back office"]
                and not any(p in lower for p in ("rbac", "role", "permission", "refund", "inventory"))
            )
            status = "unclear" if (has_vague or quote == "Not mentioned in client message") else "confirmed"
            items.append(
                enforce_conservative_classification(
                    {
                        "title": pat["title"],
                        "description": f"Extracted from client request for {project_context}.",
                        "category": pat["category"],
                        "complexity": pat["complexity"],
                        "quote": quote,
                        "status": status,
                        "base_hours": pat["base_hours"],
                        "dep_buffer": pat["dep_buffer"],
                        "dependencies": pat["deps"],
                        "dependency_note": pat["dep_note"],
                        "clarification_question": pat["question"],
                        "clarification_priority": pat["priority"],
                    },
                    raw_text,
                    len(items),
                )
            )

    if not items:
        first_sentence = raw_text.strip().splitlines()[0][:140]
        items.append(
            enforce_conservative_classification(
                {
                    "title": "Core Application Scope (Requires Breakdown)",
                    "description": "Broad project request without itemized deliverables; preliminary MVP placeholder only.",
                    "category": "functional",
                    "complexity": "medium",
                    "quote": f'"{first_sentence}"',
                    "status": "unclear",
                    "base_hours": 14,
                    "dep_buffer": 2,
                    "dependencies": [],
                    "dependency_note": "Exact modules, screens, and integrations must be confirmed before quoting fixed price.",
                    "clarification_question": "Can you share the exact modules and user workflows required for v1 (MVP vs. later phases)?",
                    "clarification_priority": "high",
                },
                raw_text,
                len(items),
            )
        )

    if not any(k in lower for k in ("hosting", "domain", "deploy", "aws", "vercel", "netlify", "render")):
        items.append(
            enforce_conservative_classification(
                {
                    "title": "Hosting, Domain, SSL & Deployment Ownership",
                    "description": "Production hosting environment, DNS setup, and SSL configuration.",
                    "category": "dependency",
                    "complexity": "low",
                    "quote": "Not mentioned in client message",
                    "status": "missing",
                    "base_hours": 3,
                    "dep_buffer": 1,
                    "dependencies": [],
                    "dependency_note": "Production release requires cloud hosting account ownership and DNS access.",
                    "clarification_question": "Who owns and pays for domain, cloud hosting, and third-party API accounts?",
                    "clarification_priority": "high",
                },
                raw_text,
                len(items),
            )
        )

    if not any(k in lower for k in ("security", "performance", "load", "backup", "gdpr", "privacy", "responsive")):
        items.append(
            enforce_conservative_classification(
                {
                    "title": "Non-Functional Quality, Security & Responsive Standards",
                    "description": "HTTPS enforcement, input validation, backups, and mobile viewport support.",
                    "category": "non_functional",
                    "complexity": "low",
                    "quote": "Not mentioned in client message",
                    "status": "missing",
                    "base_hours": 3,
                    "dep_buffer": 1,
                    "dependencies": [],
                    "dependency_note": "Baseline security, error handling, and browser support need sign-off.",
                    "clarification_question": "Are there specific compliance, uptime, or browser/device support requirements for launch?",
                    "clarification_priority": "medium",
                },
                raw_text,
                len(items),
            )
        )

    constraints: List[str] = []
    budget_match = re.search(r"(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s?[\d,]+", raw_text, flags=re.IGNORECASE)
    if budget_match:
        constraints.append(f"Stated budget reference: {budget_match.group(0)}")
    days_match = re.search(r"\b\d+\s*(?:days?|weeks?)\b", raw_text, flags=re.IGNORECASE)
    if days_match:
        constraints.append(f"Stated timeline target: {days_match.group(0)}")

    contradictions = detect_contradictions_and_gaps(raw_text=raw_text, requirements=items)

    return {
        "brief_summary": (
            f"Scope evaluation for {client_name} ({project_context}). "
            f"Identified {len(items)} scope items and {len(contradictions)} contradiction/gap warning(s)."
        ),
        "constraints": constraints,
        "client_responsibilities": [],
        "developer_responsibilities": [],
        "acceptance_criteria": [],
        "contradictions": contradictions,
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
) -> Dict[str, Any]:
    """Semantically compare a new client request against a locked ScopeBaseline."""
    if settings.is_llm_configured:
        deliverable_lines = "\n".join(
            f"- {d.get('title')} ({d.get('total_hours', '?')}h): {d.get('dependency_note', '')}"
            for d in baseline_deliverables
        )
        exclusion_lines = "\n".join(f"- {e}" for e in exclusions) or "- None listed"

        system_prompt = (
            "You are ScopePilot's Scope Change Analyst.\n"
            "Compare a new client message semantically against the LOCKED approved project baseline.\n"
            "Classify the request into EXACTLY ONE of:\n"
            '- "Already Included": explicitly covered by an approved baseline deliverable.\n'
            '- "Clarification": minor detail/preference inside an existing baseline deliverable with negligible extra effort.\n'
            '- "Additional Scope": clearly introduces new functionality, integrations, platforms, or excluded items.\n'
            '- "Needs Review": insufficient evidence or ambiguous request requiring human review.\n'
            "Return VALID JSON ONLY:\n"
            "{\n"
            '  "classification": "Already Included" | "Clarification" | "Additional Scope" | "Needs Review",\n'
            '  "related_baseline_requirement": "Name of matching baseline deliverable/exclusion, or None — net-new capability",\n'
            '  "explanation": "2-3 clear sentences explaining why this fits or diverges from the baseline.",\n'
            '  "supporting_evidence": "Exact phrases from the new client message and baseline supporting this decision.",\n'
            '  "uncertainty": "Any remaining ambiguity or \'None\' if clear.",\n'
            '  "detected_items": [\n'
            '    {"feature": "Item name", "complexity": "low"|"medium"|"high"|"very_high", "extra_hours": number (0 if Already Included), "rationale": "Why"}\n'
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
        resolved_model = raw_json.pop("_resolved_model", settings.llm_model)
        try:
            validated = LLMScopeChangePayload.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("LLM scope change validation error: %s", exc)
            raise LLMServiceError("AI scope change response failed validation.", status_code=502) from exc

        extra_hours = round(sum(max(0.0, item.extra_hours) for item in validated.detected_items), 1)
        if validated.classification == "Already Included":
            extra_hours = 0.0

        return {
            "classification": validated.classification,
            "related_baseline_requirement": validated.related_baseline_requirement,
            "explanation": validated.explanation,
            "supporting_evidence": validated.supporting_evidence or f'Client wrote: "{new_request_text[:180]}"',
            "uncertainty": validated.uncertainty or "None",
            "detected_items": [i.model_dump() for i in validated.detected_items],
            "extra_hours": extra_hours,
            "suggested_reply": validated.suggested_reply,
            "analysis_source": f"Live AI ({settings.llm_provider}/{resolved_model})",
        }

    return heuristic_analyze_scope_change(
        baseline_deliverables=baseline_deliverables,
        exclusions=exclusions,
        new_request_text=new_request_text,
    )


def heuristic_analyze_scope_change(
    *,
    baseline_deliverables: List[Dict[str, Any]],
    exclusions: List[str],
    new_request_text: str,
) -> Dict[str, Any]:
    lower = new_request_text.lower()
    baseline_titles = [str(d.get("title", "")) for d in baseline_deliverables]
    baseline_text = " ".join(t.lower() for t in baseline_titles)
    exclusions_text = " ".join(e.lower() for e in exclusions)

    detected: List[Dict[str, Any]] = []
    rules = [
        (("vendor", "marketplace", "multi-seller", "seller"), "Multi-Vendor Seller Onboarding & Payouts", "very_high", 34.0, "Adds marketplace architecture outside single-store baseline."),
        (("loyalty", "wallet", "points", "referral"), "Loyalty Points Wallet & Redemption Ledger", "high", 18.0, "New customer balance/wallet system not in baseline deliverables."),
        (("quickbooks", "xero", "erp", "crm sync", "salesforce"), "Third-Party ERP/Accounting API Sync", "high", 22.0, "External bi-directional integration absent from baseline."),
        (("white-label", "white label", "custom domain"), "White-Label Custom Domain & Routing", "high", 16.0, "Multi-domain tenant routing not covered in v1."),
        (("mobile app", "ios", "android", "react native", "flutter"), "Native Mobile Applications (iOS & Android)", "very_high", 85.0, "Separate native mobile codebases outside web v1."),
    ]
    for keywords, feature_name, complexity, hours, rationale in rules:
        if any(k in lower for k in keywords):
            detected.append(
                {
                    "feature": feature_name,
                    "complexity": complexity,
                    "extra_hours": hours,
                    "rationale": rationale,
                }
            )

    if detected:
        classification = "Additional Scope"
        extra_hours = sum(d["extra_hours"] for d in detected)
        related = "Excluded from v1" if any(k in exclusions_text for k in ("mobile", "seller", "loyalty")) else "None — net-new capability"
        explanation = (
            "The client's message introduces new deliverables or integrations that are not part of the "
            "locked baseline deliverables."
        )
        supporting_evidence = f'New request cites: "{new_request_text[:180]}"'
        uncertainty = "Exact edge cases and third-party API credentials would need confirmation if accepted."
        reply = (
            "Thanks for sharing this idea! Because these additions fall outside our approved baseline, "
            "we can add them via a formal Change Request or schedule them for Phase 2."
        )
    else:
        msg_tokens = {
            t for t in re.findall(r"[a-z]{4,}", lower)
            if t not in {"please", "could", "would", "about", "there", "their", "should", "with", "this", "that"}
        }
        best_match = "None — no direct deliverable overlap"
        best_overlap: set[str] = set()
        for title in baseline_titles:
            t_tokens = set(re.findall(r"[a-z]{4,}", title.lower()))
            ov = msg_tokens & t_tokens
            if len(ov) > len(best_overlap):
                best_overlap = ov
                best_match = title

        if any(w in lower for w in ("color", "font", "copy", "text change", "typo", "logo", "heading", "button label")):
            classification = "Clarification"
            extra_hours = 1.0
            related = best_match if best_overlap else (baseline_titles[0] if baseline_titles else "Existing UI Deliverable")
            detected.append({"feature": "Minor UI/Copy Clarification", "complexity": "low", "extra_hours": 1.0, "rationale": "Fits within agreed minor revision allowance."})
            explanation = "Clarifies visual styling or copy details inside an existing approved deliverable."
            supporting_evidence = f'Message requests minor visual/copy adjustment: "{new_request_text[:180]}"'
            uncertainty = "None — falls within standard revision limits."
            reply = "Got it — we will note this clarification under our existing deliverable and revision allowance."
        elif best_overlap and not any(w in lower for w in ("also add", "new feature", "another", "extra", "plus", "integrate")):
            classification = "Already Included"
            extra_hours = 0.0
            related = best_match
            detected.append({"feature": f"Covered by {best_match}", "complexity": "low", "extra_hours": 0.0, "rationale": f"Matches approved deliverable ({', '.join(sorted(best_overlap)[:3])})."})
            explanation = f"Aligns directly with '{best_match}' in the locked project baseline."
            supporting_evidence = f'Baseline "{best_match}" matches request keywords ({", ".join(sorted(best_overlap)[:3])}).'
            uncertainty = "None"
            reply = "Confirmed — this requirement is already covered within our approved deliverables."
        else:
            classification = "Needs Review"
            extra_hours = 8.0
            related = best_match
            detected.append({"feature": "Unverified Scope Request", "complexity": "medium", "extra_hours": 8.0, "rationale": "Insufficient evidence to classify automatically without developer review."})
            explanation = (
                "This request does not clearly match an approved baseline deliverable and requires human review "
                "before confirming effort or inclusion."
            )
            supporting_evidence = f'New request: "{new_request_text[:180]}"'
            uncertainty = "Unclear whether this alters backend logic, data models, or third-party integrations."
            reply = "Thanks for flagging this! Let me review how it relates to our approved scope and share an impact estimate."

    return {
        "classification": classification,
        "related_baseline_requirement": related,
        "explanation": explanation,
        "supporting_evidence": supporting_evidence,
        "uncertainty": uncertainty,
        "detected_items": detected,
        "extra_hours": round(extra_hours, 1),
        "suggested_reply": reply,
        "analysis_source": "Heuristic Fallback (No Server LLM Key)",
    }
