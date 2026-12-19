"""Deterministic Scope-Aware Market-Rate Pricing, Timeline, Simulator, and Scope-Impact Engine.

Zero AI guesswork for numbers: scope tier classification, role hours × market hourly rates,
low/expected/high cost ranges, parallelized/dependency-aware timelines, simulator previews,
and scope-change impacts are computed strictly through this Python module.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

from app.services.market_benchmarks import (
    BENCHMARK_ROLES,
    build_legacy_currency_benchmarks,
    convert_billing_amount,
    get_benchmark_catalog,
    infer_market_segment,
    resolve_market_pricing,
)


COMPLEXITY_MULTIPLIERS: Dict[str, float] = {
    "low": 0.75,
    "medium": 1.0,
    "high": 1.35,
    "very_high": 1.75,
}

# Bounds used to keep LLM/extracted hours grounded per complexity (manual overrides can still tune)
COMPLEXITY_HOUR_BOUNDS: Dict[str, Tuple[float, float]] = {
    "low": (3.0, 12.0),
    "medium": (6.0, 20.0),
    "high": (12.0, 36.0),
    "very_high": (20.0, 60.0),
}

CATEGORY_MULTIPLIERS: Dict[str, Dict[str, Any]] = {
    "web_app": {"label": "Web Application", "factor": 1.0},
    "ecommerce": {"label": "E-Commerce Storefront", "factor": 1.0},
    "saas": {"label": "B2B / B2C SaaS Platform", "factor": 1.05},
    "booking_portal": {"label": "Booking & Scheduling Portal", "factor": 1.0},
    "mobile_app": {"label": "Mobile Application", "factor": 1.12},
    "internal_tool": {"label": "Internal Operations Tool", "factor": 0.95},
    "ai_automation": {"label": "AI / Workflow Automation", "factor": 1.08},
}

SCOPE_TIER_META: Dict[str, Dict[str, Any]] = {
    "basic_mvp": {
        "label": "Basic MVP",
        "deployment_hours": 2.0,
        "documentation_hours": 1.0,
        "qa_pct": 0.12,
        "parallel_factor": 1.0,
    },
    "standard": {
        "label": "Standard Application",
        "deployment_hours": 4.0,
        "documentation_hours": 2.0,
        "qa_pct": 0.15,
        "parallel_factor": 1.15,
    },
    "advanced": {
        "label": "Advanced Application",
        "deployment_hours": 6.0,
        "documentation_hours": 3.5,
        "qa_pct": 0.16,
        "parallel_factor": 1.3,
    },
    "enterprise": {
        "label": "Enterprise Platform",
        "deployment_hours": 10.0,
        "documentation_hours": 6.0,
        "qa_pct": 0.18,
        "parallel_factor": 1.45,
    },
}

# Configurable illustrative billing FX rates (used strictly to translate resolved quotes into billing currency)
def _load_billing_fx() -> Dict[str, float]:
    cat = get_benchmark_catalog()
    return dict(cat.get("billing_fx_from_usd", {"USD": 1.0, "INR": 84.0, "EUR": 0.92, "GBP": 0.79}))


ILLUSTRATIVE_FX_FROM_USD: Dict[str, float] = _load_billing_fx()

# Backwards-compatible summary derived dynamically from benchmarks.json
BENCHMARK_DATA: Dict[str, Dict[str, Any]] = build_legacy_currency_benchmarks()


def format_currency(amount: float, currency: str) -> str:
    curr = (currency or "USD").upper()
    bench_map = build_legacy_currency_benchmarks()
    symbol = bench_map.get(curr, bench_map.get("USD", {"symbol": "$"}))["symbol"]
    rounded = int(round(amount))
    if currency == "INR":
        s = str(abs(rounded))
        if len(s) > 3:
            last3 = s[-3:]
            rest = s[:-3]
            parts = []
            while len(rest) > 2:
                parts.append(rest[-2:])
                rest = rest[:-2]
            if rest:
                parts.append(rest)
            formatted = ",".join(reversed(parts)) + "," + last3
        else:
            formatted = s
        return f"{'-' if rounded < 0 else ''}{symbol}{formatted}"
    return f"{'-' if rounded < 0 else ''}{symbol}{abs(rounded):,}"


def _req_field(req: Any, key: str, default: Any = None) -> Any:
    if isinstance(req, dict):
        return req.get(key, default)
    return getattr(req, key, default)


def classify_scope_tier(active_reqs: List[Any]) -> Dict[str, Any]:
    """Classify project scope strictly from active extracted features (never title/industry)."""
    if not active_reqs:
        return {
            "tier": "basic_mvp",
            "label": SCOPE_TIER_META["basic_mvp"]["label"],
            "reason": "No confirmed or active deliverables specified yet; treated as a preliminary Basic MVP.",
            "signals": [],
        }

    total_hours = sum(float(_req_field(r, "base_hours", 0.0)) for r in active_reqs)
    high_complex = sum(1 for r in active_reqs if str(_req_field(r, "complexity", "medium")) in ("high", "very_high"))
    very_high = sum(1 for r in active_reqs if str(_req_field(r, "complexity", "medium")) == "very_high")
    integrations = sum(
        1
        for r in active_reqs
        if str(_req_field(r, "category", "functional")) == "integration"
        or float(_req_field(r, "dep_buffer", 0.0)) >= 3.0
    )

    combined_text = " ".join(
        f"{_req_field(r, 'title', '')} {_req_field(r, 'description', '')} {_req_field(r, 'quote', '')}".lower()
        for r in active_reqs
    )

    enterprise_keywords = (
        "multi-property",
        "multi-tenant",
        "white-label",
        "erp",
        "channel manager",
        "ota ",
        "audit log",
        "sso",
        "saml",
        "automation engine",
        "workflow automation",
        "complex access control",
        "predictive analytics",
        "advanced analytics",
        "bi dashboard",
    )
    enterprise_hits = [kw.strip() for kw in enterprise_keywords if kw in combined_text]

    advanced_keywords = (
        "real-time",
        "realtime",
        "websocket",
        "mobile app",
        "ios",
        "android",
        "rbac",
        "analytics",
        "multi-location",
        "payout",
    )
    advanced_hits = [kw.strip() for kw in advanced_keywords if kw in combined_text]

    signals: List[str] = [
        f"{len(active_reqs)} active feature(s)",
        f"{round(total_hours, 1)}h core build scope",
        f"{integrations} external/complex integration(s)",
    ]
    if enterprise_hits:
        signals.append(f"Enterprise capabilities requested: {', '.join(enterprise_hits[:3])}")
    elif advanced_hits:
        signals.append(f"Advanced capabilities requested: {', '.join(advanced_hits[:3])}")

    if (len(enterprise_hits) >= 2 and total_hours >= 75) or (very_high >= 2 and total_hours >= 100) or (len(active_reqs) >= 9 and total_hours >= 110):
        tier = "enterprise"
        reason = (
            "Classified as Enterprise Platform due to explicit multi-property/enterprise architecture, "
            "multiple third-party integrations, or large multi-module scope."
        )
    elif very_high >= 1 or (high_complex >= 3 and total_hours >= 65) or (len(advanced_hits) >= 2 and len(active_reqs) >= 5):
        tier = "advanced"
        reason = (
            "Classified as Advanced Application based on multiple high-complexity deliverables, "
            "real-time/mobile/analytics capabilities, or multi-system integration density."
        )
    elif len(active_reqs) >= 5 or integrations >= 2 or total_hours >= 45:
        tier = "standard"
        reason = (
            "Classified as Standard Application based on multiple connected operational workflows, "
            "payment/messaging integrations, or 5+ active features."
        )
    else:
        tier = "basic_mvp"
        reason = (
            "Classified as Basic MVP based on focused core deliverables without unrequested "
            "enterprise modules or heavy third-party integrations."
        )

    return {
        "tier": tier,
        "label": SCOPE_TIER_META[tier]["label"],
        "reason": reason,
        "signals": signals,
    }


def _extract_feature_roles(req: Any, base_h: float, integ_h: float) -> Dict[str, float]:
    """Resolve feature effort into role hours summing cleanly to build + integration."""
    raw_bd = _req_field(req, "effort_breakdown", None) or _req_field(req, "effort_breakdown_json", None) or {}
    if isinstance(raw_bd, dict) and sum(float(raw_bd.get(k, 0) or 0) for k in ("frontend", "backend", "database")) > 0:
        fe = float(raw_bd.get("frontend", 0) or 0)
        be = float(raw_bd.get("backend", 0) or 0) + float(raw_bd.get("database", 0) or 0)
        ui = float(raw_bd.get("ui_ux", 0) or 0)
        core_sum = ui + fe + be
        if core_sum > 0:
            # Split 15% of FE into UI/UX if ui_ux wasn't explicitly separated
            if ui == 0 and fe > 0:
                ui = fe * 0.25
                fe = fe * 0.75
                core_sum = ui + fe + be
            scale = base_h / core_sum
            return {
                "ui_ux": round(ui * scale, 2),
                "frontend": round(fe * scale, 2),
                "backend": round(be * scale, 2),
                "integration": round(integ_h, 2),
            }

    category = str(_req_field(req, "category", "functional"))
    if category in ("non_functional", "constraint", "dependency"):
        return {
            "ui_ux": round(base_h * 0.05, 2),
            "frontend": round(base_h * 0.20, 2),
            "backend": round(base_h * 0.75, 2),
            "integration": round(integ_h, 2),
        }
    return {
        "ui_ux": round(base_h * 0.15, 2),
        "frontend": round(base_h * 0.35, 2),
        "backend": round(base_h * 0.50, 2),
        "integration": round(integ_h, 2),
    }


def _detect_third_party_services(active_reqs: List[Any]) -> List[Dict[str, Any]]:
    combined = " ".join(
        f"{_req_field(r, 'title', '')} {_req_field(r, 'description', '')} {_req_field(r, 'dependency_note', '')}".lower()
        for r in active_reqs
    )
    rules = [
        (("razorpay", "stripe", "paypal", "cashfree", "payment", "upi", "checkout", "billing"), "Payment Gateway (e.g., Razorpay / Stripe merchant account)"),
        (("whatsapp", "twilio", "sms", "sendgrid", "email notification", "alert"), "Messaging / Email API (e.g., WhatsApp Business API / SendGrid)"),
        (("ota", "channel manager", "booking.com", "expedia", "airbnb", "erp", "xero", "quickbooks", "salesforce"), "External OTA / ERP / CRM API Subscriptions"),
        (("hosting", "cloud", "aws", "render", "domain", "ssl", "database"), "Cloud Hosting, Domain & Managed Database"),
        (("push notification", "firebase", "app store", "play store"), "Mobile Developer Accounts & Push Notification Service"),
    ]
    found: List[Dict[str, Any]] = []
    for keywords, label in rules:
        if any(k in combined for k in keywords):
            found.append(
                {
                    "service": label,
                    "billing": "Paid directly by client (pass-through ₹0 developer fee)",
                    "integration_included": True,
                }
            )
    return found


def calculate_feasibility(
    *,
    requirements: List[Any],
    offered_budget: float,
    currency: str,
    deadline_days: int,
    experience_tier: str,
    available_hours_per_day: float,
    custom_hourly_rate: Optional[float] = None,
    project_category: str = "web_app",
    developer_location: Optional[str] = None,
    client_location: Optional[str] = None,
    market_segment: Optional[str] = None,
    pricing_mode: str = "multi_role_team",
    revision_buffer_pct: float = 10.0,
    contingency_buffer_pct: float = 0.0,
    include_alternatives: bool = True,
) -> Dict[str, Any]:
    market_pricing = resolve_market_pricing(
        developer_location=developer_location,
        client_location=client_location,
        market_segment=market_segment,
        pricing_mode=pricing_mode,
        experience_tier=experience_tier,
        billing_currency=currency,
        custom_hourly_rate=custom_hourly_rate,
    )
    curr = market_pricing["billing_currency"]
    bench_map = build_legacy_currency_benchmarks()
    bench = bench_map.get(curr, bench_map["INR"])
    tier_key = market_pricing["experience_tier"]
    tier_info = {
        "label": market_pricing["tier_label"],
        "rate": market_pricing["base_hourly_rate"],
        "low_rate": market_pricing["base_low_rate"],
        "high_rate": market_pricing["base_high_rate"],
        "speed_factor": market_pricing["speed_factor"],
        "default_daily_hours": market_pricing["default_daily_hours"],
    }

    cat_key = project_category if project_category in CATEGORY_MULTIPLIERS else "web_app"
    cat_info = CATEGORY_MULTIPLIERS[cat_key]
    category_factor = float(cat_info["factor"])

    base_hourly_rate = float(market_pricing["base_hourly_rate"])
    rate_source = (
        "Custom Hourly Rate Override (User Configured)"
        if market_pricing["custom_override"]
        else f"{market_pricing['developer_location_label']} ({market_pricing['market_segment_label']}) — {market_pricing['primary_source_name']}"
    )
    daily_hours = max(1.0, min(16.0, float(available_hours_per_day or tier_info["default_daily_hours"])))
    weekly_hours = round(daily_hours * 5.0, 1)
    speed_factor = float(market_pricing["speed_factor"])

    rev_pct = max(0.0, min(50.0, float(revision_buffer_pct if revision_buffer_pct is not None else 10.0)))
    cont_pct = max(0.0, min(50.0, float(contingency_buffer_pct if contingency_buffer_pct is not None else 0.0)))

    confirmed_count = 0
    unclear_count = 0
    missing_count = 0
    active_reqs: List[Any] = []
    confirmed_features: List[Dict[str, Any]] = []
    assumed_features: List[Dict[str, Any]] = []
    excluded_features: List[Dict[str, Any]] = []

    for r in requirements:
        st = str(_req_field(r, "status", "unclear"))
        inc = bool(_req_field(r, "included", True))
        if st == "confirmed":
            confirmed_count += 1
        elif st == "missing":
            missing_count += 1
        else:
            unclear_count += 1

        summary_item = {
            "id": _req_field(r, "id", ""),
            "req_code": _req_field(r, "req_code", "REQ"),
            "title": _req_field(r, "title", ""),
            "status": st,
            "complexity": str(_req_field(r, "complexity", "medium")),
            "base_hours": round(float(_req_field(r, "base_hours", 0.0)), 1),
            "dep_buffer": round(float(_req_field(r, "dep_buffer", 0.0)), 1),
            "included": inc,
            "confirmed": st == "confirmed",
            "assumed": st != "confirmed",
        }
        if not inc:
            excluded_features.append(summary_item)
        else:
            active_reqs.append(r)
            if st == "confirmed":
                confirmed_features.append(summary_item)
            else:
                assumed_features.append(summary_item)

    active_count = len(active_reqs)
    scope_classification = classify_scope_tier(active_reqs)
    scope_tier_key = scope_classification["tier"]
    scope_meta = SCOPE_TIER_META[scope_tier_key]

    # Country-specific role hourly rates resolved via benchmarks.json (either Solo Full-Stack or Multi-Role Team)
    role_meta_map = market_pricing["roles"]
    role_rates = {
        role_k: round(float(role_obj["hourly_rate"]))
        for role_k, role_obj in role_meta_map.items()
    }

    # Feature-level calculation with role allocation and shared setup deduplication
    feature_contributions: List[Dict[str, Any]] = []
    raw_dev_sum = 0.0
    raw_integration_sum = 0.0
    ui_ux_raw = 0.0
    frontend_raw = 0.0
    backend_raw = 0.0
    dependency_count = 0

    for idx, r in enumerate(active_reqs):
        base_h = max(0.0, float(_req_field(r, "base_hours", 0.0)))
        dep_h = max(0.0, float(_req_field(r, "dep_buffer", 0.0)))
        comp = str(_req_field(r, "complexity", "medium"))
        comp_override = _req_field(r, "_sim_complexity_multiplier", 1.0)
        adj_base_h = round(base_h * float(comp_override), 1)

        deps = _req_field(r, "dependencies", None) or _req_field(r, "dependencies_json", None) or []
        dependency_count += len(deps)

        roles_h = _extract_feature_roles(r, adj_base_h, dep_h)
        ui_ux_raw += roles_h["ui_ux"]
        frontend_raw += roles_h["frontend"]
        backend_raw += roles_h["backend"]

        raw_dev_sum += adj_base_h
        raw_integration_sum += dep_h

        breakdown = _req_field(r, "effort_breakdown", None) or _req_field(r, "effort_breakdown_json", None) or {}
        feature_contributions.append(
            {
                "id": _req_field(r, "id", f"item-{idx+1}"),
                "req_code": _req_field(r, "req_code", f"REQ-{idx+1:02d}"),
                "title": _req_field(r, "title", f"Requirement {idx+1}"),
                "status": _req_field(r, "status", "unclear"),
                "confirmed": _req_field(r, "status", "unclear") == "confirmed",
                "assumed": _req_field(r, "status", "unclear") != "confirmed",
                "complexity": comp,
                "dev_hours": adj_base_h,
                "integration_hours": round(dep_h, 1),
                "total_feature_hours": round(adj_base_h + dep_h, 1),
                "role_hours": roles_h,
                "breakdown": breakdown,
            }
        )

    # Shared infrastructure deduplication: when >= 3 active items each carry setup buffer,
    # deduct overlapping boilerplate setup once (capped at 35% of integration sum)
    shared_infra_deduction = 0.0
    if active_count >= 3 and raw_integration_sum > 2.0:
        shared_infra_deduction = round(min(raw_integration_sum * 0.35, (active_count - 2) * 1.5), 1)

    base_dev_hours = round(raw_dev_sum, 1)
    integration_buffer_hours = round(max(0.0, raw_integration_sum - shared_infra_deduction), 1)

    # Scale role dev hours by tier speed_factor & gentle category factor (no artificial unconfirmed inflation!)
    dev_scale = speed_factor * category_factor
    ui_ux_hours = round(ui_ux_raw * dev_scale, 1) if active_count > 0 else 0.0
    frontend_hours = round(frontend_raw * dev_scale, 1) if active_count > 0 else 0.0
    backend_hours = round(backend_raw * dev_scale, 1) if active_count > 0 else 0.0
    integration_hours = round(integration_buffer_hours * dev_scale, 1) if active_count > 0 else 0.0

    # Testing, deployment & revision hours scaled proportionally to scope tier
    qa_pct = float(scope_meta["qa_pct"])
    testing_qa_hours = round((ui_ux_hours + frontend_hours + backend_hours + integration_hours) * qa_pct, 1) if active_count > 0 else 0.0
    deployment_handover_hours = round(float(scope_meta["deployment_hours"]), 1) if active_count > 0 else 0.0
    documentation_hours = round(float(scope_meta["documentation_hours"]), 1) if active_count > 0 else 0.0
    testing_deployment_hours = round(testing_qa_hours + deployment_handover_hours + documentation_hours, 1) if active_count > 0 else 0.0

    core_plus_qa = ui_ux_hours + frontend_hours + backend_hours + integration_hours + testing_deployment_hours
    revision_buffer_hours = round((ui_ux_hours + frontend_hours + backend_hours) * (rev_pct / 100.0), 1) if active_count > 0 else 0.0
    contingency_buffer_hours = round(core_plus_qa * (cont_pct / 100.0), 1) if active_count > 0 else 0.0
    rev_cont_hours = round(revision_buffer_hours + contingency_buffer_hours, 1)

    active_unconfirmed = sum(1 for r in active_reqs if _req_field(r, "status", "unclear") != "confirmed")

    # Estimate Confidence & Preliminary status
    if active_count == 0:
        confidence_level = "Low"
        is_preliminary = True
        confidence_reason = "No active deliverables confirmed yet."
    elif confirmed_count == 0 or active_unconfirmed >= max(2, math.ceil(active_count * 0.5)):
        confidence_level = "Low"
        is_preliminary = True
        confidence_reason = (
            f"Preliminary estimate: {active_unconfirmed} active assumption(s) and {missing_count} missing spec(s). "
            "Confirm client answers before sending a fixed price."
        )
    elif active_unconfirmed > 0 or missing_count > 0:
        confidence_level = "Medium"
        is_preliminary = False
        confidence_reason = (
            f"Moderate confidence: {confirmed_count} confirmed feature(s), "
            f"{active_unconfirmed} assumed/unclear item(s), {missing_count} missing non-functional gap(s)."
        )
    else:
        confidence_level = "High"
        is_preliminary = False
        confidence_reason = "High confidence: all included requirements are backed by confirmed client evidence."

    # Deterministic Role-Based Cost = Sum(Role Hours × Market Role Hourly Rate)
    role_breakdown: List[Dict[str, Any]] = []
    role_specs = [
        ("ui_ux", "UI/UX Design", ui_ux_hours, role_rates["ui_ux"]),
        ("frontend", "Frontend Development", frontend_hours, role_rates["frontend"]),
        ("backend", "Backend Development", backend_hours, role_rates["backend"]),
        ("integration", "API & External Integration", integration_hours, role_rates["integration"]),
        ("testing_deployment", "Testing, QA & Deployment", testing_deployment_hours, role_rates["testing_deployment"]),
        ("revision_contingency", f"Revisions ({rev_pct:g}%) & Contingency ({cont_pct:g}%)", rev_cont_hours, role_rates["revision_contingency"]),
    ]
    for r_key, r_label, r_hrs, r_rate in role_specs:
        r_meta = role_meta_map[r_key]
        r_cost = round(r_hrs * r_rate)
        r_low_rate = round(float(r_meta["low_rate"]))
        r_high_rate = round(float(r_meta["high_rate"]))
        role_breakdown.append(
            {
                "role": r_key,
                "label": r_label,
                "hours": r_hrs,
                "hourly_rate": r_rate,
                "low_rate": r_low_rate,
                "median_rate": r_rate,
                "high_rate": r_high_rate,
                "low_cost": round(r_hrs * r_low_rate),
                "cost": r_cost,
                "high_cost": round(r_hrs * r_high_rate),
                "benchmark_role": r_meta["benchmark_role"],
                "benchmark_role_label": r_meta["benchmark_role_label"],
                "native_currency": r_meta["native_currency"],
                "native_low_rate": r_meta["native_low_rate"],
                "native_median_rate": r_meta["native_median_rate"],
                "native_high_rate": r_meta["native_high_rate"],
                "source_name": r_meta["source_name"],
                "source_url": r_meta["source_url"],
                "publication_date": r_meta["publication_date"],
                "last_verified_date": r_meta["last_verified_date"],
                "published_anchor": r_meta.get("published_anchor", ""),
                "data_basis": r_meta["data_basis"],
                "is_derived": r_meta["is_derived"],
                "methodology_note": r_meta["methodology_note"],
                "formula": f"{r_hrs:g}h × {format_currency(r_rate, curr)}/hr ({r_meta['benchmark_role_label']}) = {format_currency(r_cost, curr)}",
            }
        )

    expected_hours = round(sum(item["hours"] for item in role_breakdown)) if active_count > 0 else 0
    expected_cost = sum(item["cost"] for item in role_breakdown) if active_count > 0 else 0
    rate_band_low_cost = sum(item["low_cost"] for item in role_breakdown) if active_count > 0 else 0
    rate_band_high_cost = sum(item["high_cost"] for item in role_breakdown) if active_count > 0 else 0

    # Variance range reflects actual confidence (tighter when confirmed, wider when preliminary)
    low_ratio = 0.80 if confidence_level == "Low" else (0.86 if confidence_level == "Medium" else 0.90)
    high_ratio = 1.25 if confidence_level == "Low" else (1.18 if confidence_level == "Medium" else 1.15)

    if active_count > 0:
        min_hours = max(4, round(expected_hours * low_ratio))
        max_hours = max(min_hours + 2, round(expected_hours * high_ratio))
        min_cost = round(expected_cost * low_ratio)
        max_cost = max(min_cost + round(base_hourly_rate), round(expected_cost * high_ratio))
    else:
        min_hours = 0
        max_hours = 0
        min_cost = 0
        max_cost = 0

    # Traceable confirmed-only baseline cost (excluding assumed/unclear hours)
    confirmed_ratio = (
        sum(float(_req_field(r, "base_hours", 0.0)) for r in active_reqs if _req_field(r, "status", "unclear") == "confirmed")
        / max(1.0, raw_dev_sum)
    ) if active_count > 0 else 0.0
    confirmed_only_cost = round(expected_cost * confirmed_ratio) if confirmed_count > 0 else 0

    # Enrich each feature's cost share transparently
    total_raw_feature = sum(fc["total_feature_hours"] for fc in feature_contributions) or 1.0
    for fc in feature_contributions:
        share = fc["total_feature_hours"] / total_raw_feature
        fc["share_pct"] = round(share * 100, 1)
        fc["estimated_cost_share"] = round(expected_cost * share)

    # Parallelism & Dependency-Aware Timeline Calculation
    parallel_factor = float(scope_meta["parallel_factor"])
    effective_daily_capacity = daily_hours * parallel_factor

    raw_person_days = round(expected_hours / daily_hours, 1) if expected_hours > 0 else 0.0
    build_hours_total = ui_ux_hours + frontend_hours + backend_hours
    if active_count > 0:
        # Parallel build duration across concurrent tracks, bounded below by critical-path dependency chain
        parallel_build_days_f = build_hours_total / max(1.0, effective_daily_capacity)
        longest_feature = max((fc["total_feature_hours"] for fc in feature_contributions), default=8.0)
        critical_path_days = max(1, math.ceil((longest_feature + min(dependency_count, 3) * 3.0) / daily_hours))

        integration_days_f = integration_hours / daily_hours
        testing_days_f = (testing_qa_hours / daily_hours) + (1.0 if active_unconfirmed >= 2 else 0.0)
        deployment_days_f = (deployment_handover_hours + documentation_hours) / daily_hours

        elapsed_total_f = max(float(critical_path_days), parallel_build_days_f) + integration_days_f + testing_days_f + deployment_days_f
        total_working_days = max(critical_path_days + 1, math.ceil(elapsed_total_f))

        # Integer phase allocation summing cleanly to total_working_days
        deployment_days = 1 if deployment_days_f <= 1.25 else math.ceil(deployment_days_f)
        integration_days = 0 if integration_hours == 0 else (1 if integration_days_f <= 1.25 else math.ceil(integration_days_f))
        testing_days = max(1, round(testing_days_f))
        dev_working_days = max(1, total_working_days - integration_days - testing_days - deployment_days)
        if dev_working_days + integration_days + testing_days + deployment_days != total_working_days:
            total_working_days = dev_working_days + integration_days + testing_days + deployment_days

        feedback_qa_days = testing_days
        realistic_calendar_days = max(2, math.ceil(total_working_days * (7.0 / 5.0)))
    else:
        critical_path_days = 0
        dev_working_days = 0
        integration_days = 0
        testing_days = 0
        deployment_days = 0
        feedback_qa_days = 0
        total_working_days = 0
        realistic_calendar_days = 0

    budget_difference = round(offered_budget - min_cost)
    budget_ratio = (offered_budget / max(1.0, float(min_cost))) if min_cost > 0 else 1.5
    timeline_ratio = (deadline_days / max(1.0, float(realistic_calendar_days))) if realistic_calendar_days > 0 else 1.5

    if active_count == 0:
        budget_status = {
            "label": "No Deliverables Selected",
            "tone": "amber",
            "desc": "Enable at least one requirement to evaluate budget feasibility.",
        }
    elif budget_ratio < 0.75:
        shortfall_pct = round((1.0 - budget_ratio) * 100)
        budget_status = {
            "label": "Severe Under-Budget Risk",
            "tone": "rose",
            "desc": (
                f"Offered budget is {shortfall_pct}% ({format_currency(abs(budget_difference), curr)}) below "
                f"the low estimate ({format_currency(min_cost, curr)})."
            ),
        }
    elif budget_ratio < 1.0:
        budget_status = {
            "label": "Tight Budget Margin",
            "tone": "amber",
            "desc": (
                f"Offered budget is {format_currency(abs(budget_difference), curr)} below the low estimate; "
                "requires strict v1 scope boundaries or phasing."
            ),
        }
    else:
        budget_status = {
            "label": "Healthy Budget",
            "tone": "emerald",
            "desc": f"Offered budget exceeds the low estimate by {format_currency(budget_difference, curr)} and aligns with the quotation range.",
        }

    if active_count == 0:
        timeline_classification = "Realistic"
        timeline_tone = "amber"
        timeline_reason = "No active deliverables selected in v1 scope."
    elif timeline_ratio < 0.72:
        timeline_classification = "Unrealistic"
        timeline_tone = "rose"
        timeline_reason = (
            f"Needs ~{total_working_days} working days ({dev_working_days}d build @ {parallel_factor:g}x track + "
            f"{integration_days}d integration + {feedback_qa_days}d QA/review + {deployment_days}d deploy = "
            f"~{realistic_calendar_days} calendar days vs. {deadline_days}d requested)."
        )
    elif timeline_ratio < 0.95:
        timeline_classification = "Aggressive"
        timeline_tone = "amber"
        timeline_reason = (
            f"Tight margin: needs ~{total_working_days} working days (~{realistic_calendar_days} calendar days) "
            f"vs. {deadline_days} calendar days requested, leaving minimal buffer for review delays."
        )
    else:
        timeline_classification = "Realistic"
        timeline_tone = "emerald"
        timeline_reason = (
            f"{deadline_days} calendar days covers ~{total_working_days} working days ({raw_person_days:g} person-days across "
            f"{parallel_factor:g}x parallel track at {daily_hours:g}h/day)."
        )

    clamped_budget_score = min(50, round(budget_ratio * 45))
    clamped_time_score = min(35, round(timeline_ratio * 32))
    clarity_score = max(0, 15 - (active_unconfirmed * 4))
    deal_score = min(100, max(10, clamped_budget_score + clamped_time_score + clarity_score)) if active_count > 0 else 0

    third_party_services = _detect_third_party_services(active_reqs)

    role_map = {r["role"]: r for r in role_breakdown}
    cost_breakdown = {
        "development": role_map["ui_ux"]["cost"] + role_map["frontend"]["cost"] + role_map["backend"]["cost"],
        "ui_ux": role_map["ui_ux"]["cost"],
        "frontend": role_map["frontend"]["cost"],
        "backend": role_map["backend"]["cost"],
        "integration": role_map["integration"]["cost"],
        "testing_qa": round(testing_qa_hours * role_rates["testing_deployment"]),
        "deployment_docs": round((deployment_handover_hours + documentation_hours) * role_rates["testing_deployment"]),
        "testing_and_deployment": role_map["testing_deployment"]["cost"],
        "revisions_contingency": role_map["revision_contingency"]["cost"],
        "third_party_services": 0,
    }

    if budget_difference < 0:
        under_budget_impact = (
            f"Client budget is short by {format_currency(abs(budget_difference), curr)}. "
            "Accepting as-is compresses engineering/QA time below sustainable rates; "
            "use the Simulator to reduce deliverables or confirm a revised quotation."
        )
    else:
        under_budget_impact = (
            f"Client budget meets or exceeds the low quotation ({format_currency(min_cost, curr)}), "
            "covering full role-based build, testing, deployment, and revisions."
        )

    effective_blended_rate = round(expected_cost / expected_hours) if expected_hours > 0 else round(base_hourly_rate)
    explanation = {
        "contributing_features": [
            f"{fc['req_code']} {fc['title']} ({fc['dev_hours']}h dev + {fc['integration_hours']}h integration = {fc['share_pct']}%)"
            for fc in feature_contributions
        ],
        "assumptions_used": [
            f"Scope classification: {scope_classification['label']} — {scope_classification['reason']}",
            (
                f"Market & pricing mode: {market_pricing['developer_location_label']} ({market_pricing['market_segment_label']}) "
                f"| Client: {market_pricing['client_location_label']} | Mode: {market_pricing['pricing_mode_label']} "
                f"| Base Full-Stack median: {format_currency(base_hourly_rate, curr)}/hr "
                f"(band {format_currency(market_pricing['base_low_rate'], curr)}–{format_currency(market_pricing['base_high_rate'], curr)}/hr)"
            ),
            f"Benchmark provenance: {market_pricing['primary_source_name']} (published {market_pricing['primary_publication_date']}, verified {market_pricing['last_verified_date']}). {market_pricing['fx_note']}",
            f"Capacity & parallelism: {daily_hours:g} hrs/day ({weekly_hours:g} hrs/week) × {parallel_factor:g}x track = ~{raw_person_days:g} person-days -> ~{total_working_days} working days",
            f"QA & buffers: {round(qa_pct * 100)}% Testing/QA, {deployment_handover_hours:g}h deploy, {documentation_hours:g}h docs, {rev_pct:g}% revisions, {cont_pct:g}% contingency",
        ],
        "integration_and_testing_impact": (
            f"Integrations add {integration_hours}h (after deducting {shared_infra_deduction}h shared boilerplate), "
            f"and Testing, QA & Deployment add {testing_deployment_hours}h ({testing_qa_hours}h QA + {deployment_handover_hours}h deploy + {documentation_hours}h docs)."
        ),
        "timeline_reasoning": timeline_reason,
        "under_budget_impact": under_budget_impact,
    }

    result: Dict[str, Any] = {
        "currency": curr,
        "currency_symbol": bench["symbol"],
        "project_category": cat_key,
        "project_category_label": cat_info["label"],
        "scope_classification": scope_classification,
        "estimate_confidence": {
            "level": confidence_level,
            "is_preliminary": is_preliminary,
            "reason": confidence_reason,
        },
        "feature_groups": {
            "confirmed": confirmed_features,
            "assumed": assumed_features,
            "excluded": excluded_features,
        },
        "benchmark": {
            "region": f"{market_pricing['developer_location_label']} — {market_pricing['market_segment_label']}",
            "source": rate_source,
            "source_name": market_pricing["primary_source_name"],
            "source_url": market_pricing["primary_source_url"],
            "publication_date": market_pricing["primary_publication_date"],
            "last_verified_date": market_pricing["last_verified_date"],
            "benchmark_kind": "custom_override" if market_pricing["custom_override"] else "market_grounded_configurable",
            "updated": market_pricing["last_verified_date"],
            "note": f"{market_pricing['fx_note']} {market_pricing['salary_disclaimer']}",
            "salary_disclaimer": market_pricing["salary_disclaimer"],
            "developer_location": market_pricing["developer_location"],
            "developer_location_label": market_pricing["developer_location_label"],
            "client_location": market_pricing["client_location"],
            "client_location_label": market_pricing["client_location_label"],
            "market_segment": market_pricing["market_segment"],
            "market_segment_label": market_pricing["market_segment_label"],
            "pricing_mode": market_pricing["pricing_mode"],
            "pricing_mode_label": market_pricing["pricing_mode_label"],
            "native_currency": market_pricing["native_currency"],
            "billing_currency": market_pricing["billing_currency"],
            "billing_fx_applied": market_pricing["billing_fx_applied"],
            "fx_rate": market_pricing["fx_rate"],
            "billing_fx_updated_date": market_pricing.get("billing_fx_updated_date", "2026-12-19"),
            "billing_fx_is_live": market_pricing.get("billing_fx_is_live", False),
            "billing_fx_disclaimer": market_pricing.get("billing_fx_disclaimer", ""),
            "intentional_parity": market_pricing.get("intentional_parity", False),
            "parity_note": market_pricing.get("parity_note", ""),
            "base_low_rate": market_pricing["base_low_rate"],
            "base_median_rate": market_pricing["base_hourly_rate"],
            "base_high_rate": market_pricing["base_high_rate"],
            "tiers": bench["tiers"],
            "role_rates": role_rates,
            "roles": role_meta_map,
        },
        "market_profile": {
            "market_key": market_pricing["market_key"],
            "developer_location": market_pricing["developer_location"],
            "developer_location_label": market_pricing["developer_location_label"],
            "client_location": market_pricing["client_location"],
            "client_location_label": market_pricing["client_location_label"],
            "market_segment": market_pricing["market_segment"],
            "market_segment_label": market_pricing["market_segment_label"],
            "pricing_mode": market_pricing["pricing_mode"],
            "pricing_mode_label": market_pricing["pricing_mode_label"],
            "native_currency": market_pricing["native_currency"],
            "billing_currency": market_pricing["billing_currency"],
            "billing_fx_applied": market_pricing["billing_fx_applied"],
            "fx_rate": market_pricing["fx_rate"],
            "billing_fx_updated_date": market_pricing.get("billing_fx_updated_date", "2026-12-19"),
            "billing_fx_is_live": market_pricing.get("billing_fx_is_live", False),
            "billing_fx_disclaimer": market_pricing.get("billing_fx_disclaimer", ""),
            "intentional_parity": market_pricing.get("intentional_parity", False),
            "parity_note": market_pricing.get("parity_note", ""),
            "fx_note": market_pricing["fx_note"],
            "salary_disclaimer": market_pricing["salary_disclaimer"],
            "primary_source_name": market_pricing["primary_source_name"],
            "primary_source_url": market_pricing["primary_source_url"],
            "primary_publication_date": market_pricing["primary_publication_date"],
            "last_verified_date": market_pricing["last_verified_date"],
        },
        "assumptions": {
            "scope_tier": scope_tier_key,
            "scope_tier_label": scope_classification["label"],
            "developer_location": market_pricing["developer_location"],
            "client_location": market_pricing["client_location"],
            "market_segment": market_pricing["market_segment"],
            "pricing_mode": market_pricing["pricing_mode"],
            "pricing_mode_label": market_pricing["pricing_mode_label"],
            "native_currency": market_pricing["native_currency"],
            "experience_tier": tier_key,
            "tier_label": tier_info["label"],
            "hourly_rate": base_hourly_rate,
            "base_low_rate": market_pricing["base_low_rate"],
            "base_high_rate": market_pricing["base_high_rate"],
            "effective_blended_rate": effective_blended_rate,
            "role_rates": role_rates,
            "speed_factor": speed_factor,
            "category_factor": category_factor,
            "parallel_factor": parallel_factor,
            "available_hours_per_day": daily_hours,
            "available_hours_per_week": weekly_hours,
            "testing_qa_pct": round(qa_pct * 100),
            "revision_buffer_pct": rev_pct,
            "contingency_buffer_pct": cont_pct,
            "deployment_handover_hours": deployment_handover_hours,
            "documentation_hours": documentation_hours,
            "shared_infra_deduction_hours": shared_infra_deduction,
            "workweek_ratio": "5 working days per 7 calendar days",
        },
        "counts": {
            "total": len(requirements),
            "active": active_count,
            "deferred": len(excluded_features),
            "confirmed": confirmed_count,
            "unclear": unclear_count,
            "missing": missing_count,
            "active_unconfirmed": active_unconfirmed,
        },
        "feature_contributions": feature_contributions,
        "role_breakdown": role_breakdown,
        "third_party_services": third_party_services,
        "hours": {
            "base_dev": base_dev_hours,
            "ui_ux": ui_ux_hours,
            "frontend": frontend_hours,
            "backend": backend_hours,
            "integration_buffer": integration_hours,
            "shared_infra_deduction": shared_infra_deduction,
            "testing_qa": testing_qa_hours,
            "deployment_handover": deployment_handover_hours,
            "documentation": documentation_hours,
            "testing_and_deployment": testing_deployment_hours,
            "revision_buffer": revision_buffer_hours,
            "contingency_buffer": contingency_buffer_hours,
            "subtotal": expected_hours,
            "ambiguity_multiplier": 1.0,
            "min": min_hours,
            "expected": expected_hours,
            "max": max_hours,
        },
        "cost": {
            "offered_budget": offered_budget,
            "minimum_viable_quotation": min_cost,
            "confirmed_only_cost": confirmed_only_cost,
            "low": min_cost,
            "min": min_cost,
            "expected": expected_cost,
            "high": max_cost,
            "max": max_cost,
            "rate_band_low": rate_band_low_cost,
            "rate_band_median": expected_cost,
            "rate_band_high": rate_band_high_cost,
            "budget_difference": budget_difference,
            "breakdown": cost_breakdown,
            "estimate_kind": "custom_rate" if market_pricing["custom_override"] else "market_grounded_benchmark",
        },
        "timeline": {
            "requested_days": deadline_days,
            "person_days": raw_person_days,
            "parallel_factor": parallel_factor,
            "critical_path_days": critical_path_days,
            "dev_working_days": dev_working_days,
            "integration_days": integration_days,
            "testing_days": testing_days,
            "deployment_days": deployment_days,
            "feedback_qa_days": feedback_qa_days,
            "total_working_days": total_working_days,
            "realistic_calendar_days": realistic_calendar_days,
            "classification": timeline_classification,
            "tone": timeline_tone,
            "reason": timeline_reason,
        },
        "budget_status": budget_status,
        "deal_score": deal_score,
        "explanation": explanation,
    }

    if include_alternatives:
        result["alternatives"] = _build_alternatives(
            requirements=requirements,
            offered_budget=offered_budget,
            currency=curr,
            deadline_days=deadline_days,
            experience_tier=tier_key,
            available_hours_per_day=daily_hours,
            custom_hourly_rate=custom_hourly_rate,
            project_category=cat_key,
            developer_location=market_pricing["developer_location"],
            client_location=market_pricing["client_location"],
            market_segment=market_pricing["market_segment"],
            pricing_mode=market_pricing["pricing_mode"],
            revision_buffer_pct=rev_pct,
            contingency_buffer_pct=cont_pct,
        )

    return result


def calculate_scope_change_impact(
    *,
    baseline_min_hours: float,
    baseline_expected_hours: float,
    baseline_max_hours: float,
    baseline_min_cost: float,
    baseline_expected_cost: float,
    baseline_max_cost: float,
    baseline_working_days: int,
    baseline_calendar_days: int,
    raw_extra_dev_hours: float,
    classification: str,
    hourly_rate: float,
    daily_hours: float,
    speed_factor: float = 1.0,
    revision_buffer_pct: float = 10.0,
    currency: str = "INR",
    baseline_version: int = 1,
    request_text: str = "",
) -> Dict[str, Any]:
    """Compute scope-change effort, cost, and delivery impact using the main estimation formulas."""
    if classification == "Already Included" or raw_extra_dev_hours <= 0:
        return {
            "extra_hours": 0.0,
            "extra_min_cost": 0.0,
            "extra_expected_cost": 0.0,
            "extra_max_cost": 0.0,
            "extra_working_days": 0,
            "extra_days": 0,
            "revised_total_hours": round(baseline_expected_hours, 1),
            "revised_min_cost": round(baseline_min_cost),
            "revised_max_cost": round(baseline_max_cost),
            "revised_working_days": int(baseline_working_days),
            "revised_calendar_days": int(baseline_calendar_days),
            "revised_proposal_text": (
                f"Baseline v{baseline_version} remains unchanged ({format_currency(baseline_min_cost, currency)}–"
                f"{format_currency(baseline_max_cost, currency)}, ~{baseline_calendar_days} calendar days). "
                "Requested item is already covered."
            ),
        }

    qa_hours = raw_extra_dev_hours * 0.15
    rev_hours = raw_extra_dev_hours * (max(0.0, revision_buffer_pct) / 100.0)
    effective_extra_hours = round((raw_extra_dev_hours + qa_hours + rev_hours) * speed_factor, 1)

    extra_min_hours = max(1.0, round(effective_extra_hours * 0.88, 1))
    extra_max_hours = max(extra_min_hours + 1.0, round(effective_extra_hours * 1.18, 1))

    extra_min_cost = float(round(extra_min_hours * hourly_rate))
    extra_expected_cost = float(round(effective_extra_hours * hourly_rate))
    extra_max_cost = float(round(extra_max_hours * hourly_rate))

    extra_working_days = max(1, math.ceil(effective_extra_hours / max(1.0, daily_hours)))
    extra_calendar_days = max(1, math.ceil(extra_working_days * (7.0 / 5.0)))

    revised_total_hours = round(baseline_expected_hours + effective_extra_hours, 1)
    revised_min_cost = float(round(baseline_min_cost + extra_min_cost))
    revised_max_cost = float(round(baseline_max_cost + extra_max_cost))
    revised_working_days = int(baseline_working_days + extra_working_days)
    revised_calendar_days = int(baseline_calendar_days + extra_calendar_days)

    proposal_lines = [
        f"REVISED SCOPE PROPOSAL (From Approved Baseline v{baseline_version})",
        f"Requested Change: {request_text[:240]}",
        f"Classification: {classification}",
        f"Additional Effort: +{effective_extra_hours} hrs (includes 15% QA & {revision_buffer_pct:g}% revision buffer)",
        f"Additional Quotation: +{format_currency(extra_min_cost, currency)} – {format_currency(extra_max_cost, currency)}",
        f"Additional Duration: +{extra_working_days} working days (~+{extra_calendar_days} calendar days)",
        "",
        f"Revised Project Total: {revised_total_hours} hrs | {format_currency(revised_min_cost, currency)} – {format_currency(revised_max_cost, currency)} | ~{revised_calendar_days} calendar days ({revised_working_days} working days)",
    ]

    return {
        "extra_hours": effective_extra_hours,
        "extra_min_cost": extra_min_cost,
        "extra_expected_cost": extra_expected_cost,
        "extra_max_cost": extra_max_cost,
        "extra_working_days": extra_working_days,
        "extra_days": extra_calendar_days,
        "revised_total_hours": revised_total_hours,
        "revised_min_cost": revised_min_cost,
        "revised_max_cost": revised_max_cost,
        "revised_working_days": revised_working_days,
        "revised_calendar_days": revised_calendar_days,
        "revised_proposal_text": "\n".join(proposal_lines),
    }


def _build_alternatives(
    *,
    requirements: List[Any],
    offered_budget: float,
    currency: str,
    deadline_days: int,
    experience_tier: str,
    available_hours_per_day: float,
    custom_hourly_rate: Optional[float],
    project_category: str,
    developer_location: Optional[str],
    client_location: Optional[str],
    market_segment: Optional[str],
    pricing_mode: str,
    revision_buffer_pct: float,
    contingency_buffer_pct: float,
) -> List[Dict[str, Any]]:
    if not requirements:
        return []

    alternatives: List[Dict[str, Any]] = []

    sim_reqs = [
        {
            "id": _req_field(r, "id"),
            "req_code": _req_field(r, "req_code", "REQ"),
            "title": _req_field(r, "title"),
            "status": _req_field(r, "status", "unclear"),
            "complexity": _req_field(r, "complexity", "medium"),
            "base_hours": _req_field(r, "base_hours", 8.0),
            "dep_buffer": _req_field(r, "dep_buffer", 2.0),
            "included": True,
        }
        for r in requirements
    ]
    trim_candidates = sorted(
        sim_reqs,
        key=lambda item: (0 if item["status"] != "confirmed" else 1, -float(item["base_hours"])),
    )
    for cand in trim_candidates:
        probe = calculate_feasibility(
            requirements=sim_reqs,
            offered_budget=offered_budget,
            currency=currency,
            deadline_days=deadline_days,
            experience_tier=experience_tier,
            available_hours_per_day=available_hours_per_day,
            custom_hourly_rate=custom_hourly_rate,
            project_category=project_category,
            developer_location=developer_location,
            client_location=client_location,
            market_segment=market_segment,
            pricing_mode=pricing_mode,
            revision_buffer_pct=revision_buffer_pct,
            contingency_buffer_pct=contingency_buffer_pct,
            include_alternatives=False,
        )
        active_left = sum(1 for x in sim_reqs if x["included"])
        if probe["cost"]["min"] <= offered_budget * 1.05 or active_left <= 1:
            break
        cand["included"] = False

    fit_probe = calculate_feasibility(
        requirements=sim_reqs,
        offered_budget=offered_budget,
        currency=currency,
        deadline_days=deadline_days,
        experience_tier=experience_tier,
        available_hours_per_day=available_hours_per_day,
        custom_hourly_rate=custom_hourly_rate,
        project_category=project_category,
        developer_location=developer_location,
        client_location=client_location,
        market_segment=market_segment,
        pricing_mode=pricing_mode,
        revision_buffer_pct=revision_buffer_pct,
        contingency_buffer_pct=contingency_buffer_pct,
        include_alternatives=False,
    )
    included_ids_fit = [x["id"] for x in sim_reqs if x["included"]]
    deferred_titles_fit = [x["title"] for x in sim_reqs if not x["included"]]
    alternatives.append(
        {
            "key": "fit_budget_mvp",
            "title": "Option A: Phase 1 MVP (Minimum Scope)",
            "summary": (
                f"Include {len(included_ids_fit)} priority deliverable(s) and defer {len(deferred_titles_fit)} "
                "item(s) to Phase 2."
            ),
            "included_requirement_ids": included_ids_fit,
            "deferred_titles": deferred_titles_fit,
            "min_cost": fit_probe["cost"]["min"],
            "max_cost": fit_probe["cost"]["max"],
            "realistic_calendar_days": fit_probe["timeline"]["realistic_calendar_days"],
            "timeline_classification": fit_probe["timeline"]["classification"],
            "deal_score": fit_probe["deal_score"],
            "suggested_budget": max(offered_budget, fit_probe["cost"]["min"]),
            "suggested_deadline_days": max(deadline_days, fit_probe["timeline"]["realistic_calendar_days"]),
        }
    )

    all_reqs_enabled = [{**x, "included": True} for x in sim_reqs]
    all_probe = calculate_feasibility(
        requirements=all_reqs_enabled,
        offered_budget=offered_budget,
        currency=currency,
        deadline_days=deadline_days,
        experience_tier=experience_tier,
        available_hours_per_day=available_hours_per_day,
        custom_hourly_rate=custom_hourly_rate,
        project_category=project_category,
        developer_location=developer_location,
        client_location=client_location,
        market_segment=market_segment,
        pricing_mode=pricing_mode,
        revision_buffer_pct=revision_buffer_pct,
        contingency_buffer_pct=contingency_buffer_pct,
        include_alternatives=False,
    )
    alternatives.append(
        {
            "key": "full_scope_fair_terms",
            "title": "Option B: Keep Full Scope (Renegotiate Terms)",
            "summary": (
                f"Deliver all {len(all_reqs_enabled)} requirements at {format_currency(all_probe['cost']['expected'], currency)} "
                f"over ~{all_probe['timeline']['realistic_calendar_days']} calendar days."
            ),
            "included_requirement_ids": [x["id"] for x in all_reqs_enabled],
            "deferred_titles": [],
            "min_cost": all_probe["cost"]["min"],
            "max_cost": all_probe["cost"]["max"],
            "realistic_calendar_days": all_probe["timeline"]["realistic_calendar_days"],
            "timeline_classification": "Realistic",
            "deal_score": 88,
            "suggested_budget": all_probe["cost"]["expected"],
            "suggested_deadline_days": all_probe["timeline"]["realistic_calendar_days"],
        }
    )

    confirmed_reqs = [{**x, "included": (x["status"] == "confirmed")} for x in sim_reqs]
    confirmed_ids = [x["id"] for x in confirmed_reqs if x["included"]]
    if confirmed_ids:
        conf_probe = calculate_feasibility(
            requirements=confirmed_reqs,
            offered_budget=offered_budget,
            currency=currency,
            deadline_days=deadline_days,
            experience_tier=experience_tier,
            available_hours_per_day=available_hours_per_day,
            custom_hourly_rate=custom_hourly_rate,
            project_category=project_category,
            developer_location=developer_location,
            client_location=client_location,
            market_segment=market_segment,
            pricing_mode=pricing_mode,
            revision_buffer_pct=revision_buffer_pct,
            contingency_buffer_pct=contingency_buffer_pct,
            include_alternatives=False,
        )
        alternatives.append(
            {
                "key": "confirmed_only",
                "title": "Option C: Confirmed Requirements Only",
                "summary": (
                    f"Lock only the {len(confirmed_ids)} confirmed deliverables now; hold "
                    f"{len(confirmed_reqs) - len(confirmed_ids)} unclear/missing item(s) until clarified."
                ),
                "included_requirement_ids": confirmed_ids,
                "deferred_titles": [x["title"] for x in confirmed_reqs if not x["included"]],
                "min_cost": conf_probe["cost"]["min"],
                "max_cost": conf_probe["cost"]["max"],
                "realistic_calendar_days": conf_probe["timeline"]["realistic_calendar_days"],
                "timeline_classification": conf_probe["timeline"]["classification"],
                "deal_score": conf_probe["deal_score"],
                "suggested_budget": max(offered_budget, conf_probe["cost"]["min"]),
                "suggested_deadline_days": max(deadline_days, conf_probe["timeline"]["realistic_calendar_days"]),
            }
        )

    return alternatives
