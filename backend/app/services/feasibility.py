"""Deterministic Market-Reference Pricing, Timeline, Simulator, and Scope-Impact Engine.

Zero AI guesswork: all feature-level hours, buffers, quotations, timeline
classifications, simulator comparisons, and scope-change impacts are computed
through this single Python module.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional


COMPLEXITY_MULTIPLIERS: Dict[str, float] = {
    "low": 0.75,
    "medium": 1.0,
    "high": 1.35,
    "very_high": 1.75,
}

CATEGORY_MULTIPLIERS: Dict[str, Dict[str, Any]] = {
    "web_app": {"label": "Web Application", "factor": 1.0},
    "ecommerce": {"label": "E-Commerce Storefront", "factor": 1.05},
    "saas": {"label": "B2B / B2C SaaS Platform", "factor": 1.12},
    "booking_portal": {"label": "Booking & Scheduling Portal", "factor": 1.0},
    "mobile_app": {"label": "Mobile Application", "factor": 1.18},
    "internal_tool": {"label": "Internal Operations Tool", "factor": 0.95},
    "ai_automation": {"label": "AI / Workflow Automation", "factor": 1.15},
}

# Explicit illustrative conversion rates relative to 1 USD (configurable/illustrative only)
ILLUSTRATIVE_FX_FROM_USD: Dict[str, float] = {
    "USD": 1.0,
    "INR": 84.0,
    "EUR": 0.92,
    "GBP": 0.79,
}

BENCHMARK_DATA: Dict[str, Dict[str, Any]] = {
    "INR": {
        "symbol": "₹",
        "code": "INR",
        "region": "India (Illustrative Freelance & Boutique Agency Index)",
        "source": "ScopePilot Illustrative Benchmark (INR) — configurable",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
        "fx_note": "Illustrative regional reference rates (not live marketplace quotes). Override with your actual hourly rate anytime.",
        "note": "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
        "tiers": {
            "junior": {"label": "Junior Developer (1–2 yrs)", "rate": 900, "speed_factor": 1.25, "default_daily_hours": 6.0},
            "mid": {"label": "Mid-Level Full-Stack (3–5 yrs)", "rate": 1600, "speed_factor": 1.0, "default_daily_hours": 6.5},
            "senior": {"label": "Senior / Lead Architect (6+ yrs)", "rate": 2800, "speed_factor": 0.82, "default_daily_hours": 6.5},
        },
    },
    "USD": {
        "symbol": "$",
        "code": "USD",
        "region": "Global / North America & EU Remote Reference",
        "source": "ScopePilot Illustrative Benchmark (USD) — configurable",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
        "fx_note": "Illustrative regional reference rates (not live marketplace quotes). Override with your actual hourly rate anytime.",
        "note": "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
        "tiers": {
            "junior": {"label": "Junior Developer (1–2 yrs)", "rate": 30, "speed_factor": 1.25, "default_daily_hours": 6.0},
            "mid": {"label": "Mid-Level Full-Stack (3–5 yrs)", "rate": 60, "speed_factor": 1.0, "default_daily_hours": 6.5},
            "senior": {"label": "Senior / Lead Architect (6+ yrs)", "rate": 105, "speed_factor": 0.82, "default_daily_hours": 6.5},
        },
    },
    "EUR": {
        "symbol": "€",
        "code": "EUR",
        "region": "Europe Remote Reference (Derived Illustrative Rate)",
        "source": "ScopePilot Illustrative Benchmark (EUR via 0.92 USD FX) — configurable",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
        "fx_note": "Converted from USD reference using illustrative rate 1 USD = 0.92 EUR. Override with your real rate anytime.",
        "note": "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
        "tiers": {
            "junior": {"label": "Junior Developer (1–2 yrs)", "rate": 28, "speed_factor": 1.25, "default_daily_hours": 6.0},
            "mid": {"label": "Mid-Level Full-Stack (3–5 yrs)", "rate": 55, "speed_factor": 1.0, "default_daily_hours": 6.5},
            "senior": {"label": "Senior / Lead Architect (6+ yrs)", "rate": 96, "speed_factor": 0.82, "default_daily_hours": 6.5},
        },
    },
    "GBP": {
        "symbol": "£",
        "code": "GBP",
        "region": "UK Remote Reference (Derived Illustrative Rate)",
        "source": "ScopePilot Illustrative Benchmark (GBP via 0.79 USD FX) — configurable",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
        "fx_note": "Converted from USD reference using illustrative rate 1 USD = 0.79 GBP. Override with your real rate anytime.",
        "note": "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
        "tiers": {
            "junior": {"label": "Junior Developer (1–2 yrs)", "rate": 24, "speed_factor": 1.25, "default_daily_hours": 6.0},
            "mid": {"label": "Mid-Level Full-Stack (3–5 yrs)", "rate": 48, "speed_factor": 1.0, "default_daily_hours": 6.5},
            "senior": {"label": "Senior / Lead Architect (6+ yrs)", "rate": 83, "speed_factor": 0.82, "default_daily_hours": 6.5},
        },
    },
}


def format_currency(amount: float, currency: str) -> str:
    symbol = BENCHMARK_DATA.get(currency, BENCHMARK_DATA["USD"])["symbol"]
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
    revision_buffer_pct: float = 10.0,
    contingency_buffer_pct: float = 0.0,
    include_alternatives: bool = True,
) -> Dict[str, Any]:
    curr = currency if currency in BENCHMARK_DATA else "INR"
    bench = BENCHMARK_DATA[curr]
    tier_key = experience_tier if experience_tier in bench["tiers"] else "mid"
    tier_info = bench["tiers"][tier_key]

    cat_key = project_category if project_category in CATEGORY_MULTIPLIERS else "web_app"
    cat_info = CATEGORY_MULTIPLIERS[cat_key]
    category_factor = float(cat_info["factor"])

    hourly_rate = float(custom_hourly_rate) if custom_hourly_rate and custom_hourly_rate > 0 else float(tier_info["rate"])
    rate_source = "Custom Hourly Rate Override" if (custom_hourly_rate and custom_hourly_rate > 0) else bench["source"]
    daily_hours = max(1.0, min(16.0, float(available_hours_per_day or tier_info["default_daily_hours"])))
    weekly_hours = round(daily_hours * 5.0, 1)
    speed_factor = float(tier_info["speed_factor"])

    rev_pct = max(0.0, min(50.0, float(revision_buffer_pct if revision_buffer_pct is not None else 10.0)))
    cont_pct = max(0.0, min(50.0, float(contingency_buffer_pct if contingency_buffer_pct is not None else 0.0)))

    confirmed_count = 0
    unclear_count = 0
    missing_count = 0
    active_reqs: List[Any] = []

    for r in requirements:
        st = _req_field(r, "status", "unclear")
        if st == "confirmed":
            confirmed_count += 1
        elif st == "missing":
            missing_count += 1
        else:
            unclear_count += 1
        if bool(_req_field(r, "included", True)):
            active_reqs.append(r)

    active_count = len(active_reqs)

    # Feature-level calculation avoiding shared infrastructure double-counting
    feature_contributions: List[Dict[str, Any]] = []
    raw_dev_sum = 0.0
    raw_integration_sum = 0.0

    for idx, r in enumerate(active_reqs):
        base_h = max(0.0, float(_req_field(r, "base_hours", 0.0)))
        dep_h = max(0.0, float(_req_field(r, "dep_buffer", 0.0)))
        comp = str(_req_field(r, "complexity", "medium"))
        # Apply complexity adjustment only when user/simulator explicitly altered complexity away from default
        comp_override = _req_field(r, "_sim_complexity_multiplier", 1.0)
        adj_base_h = round(base_h * float(comp_override), 1)
        raw_dev_sum += adj_base_h
        raw_integration_sum += dep_h

        breakdown = _req_field(r, "effort_breakdown", None) or _req_field(r, "effort_breakdown_json", None) or {}
        feature_contributions.append(
            {
                "id": _req_field(r, "id", f"item-{idx+1}"),
                "req_code": _req_field(r, "req_code", f"REQ-{idx+1:02d}"),
                "title": _req_field(r, "title", f"Requirement {idx+1}"),
                "status": _req_field(r, "status", "unclear"),
                "complexity": comp,
                "dev_hours": adj_base_h,
                "integration_hours": round(dep_h, 1),
                "total_feature_hours": round(adj_base_h + dep_h, 1),
                "breakdown": breakdown,
            }
        )

    # Shared infrastructure deduplication: when >= 3 active items each carry setup buffer,
    # deduct overlapping boilerplate setup once (1.5h per extra integration item beyond 2, capped at 25%)
    shared_infra_deduction = 0.0
    if active_count >= 3 and raw_integration_sum > 4.0:
        shared_infra_deduction = round(min(raw_integration_sum * 0.25, (active_count - 2) * 1.5), 1)

    base_dev_hours = round(raw_dev_sum, 1)
    integration_buffer_hours = round(max(0.0, raw_integration_sum - shared_infra_deduction), 1)

    testing_qa_hours = round((base_dev_hours + integration_buffer_hours) * 0.15, 1) if active_count > 0 else 0.0
    deployment_handover_hours = (6.0 if active_count >= 5 else 4.0) if active_count > 0 else 0.0
    documentation_hours = (4.0 if active_count >= 5 else 2.0) if active_count > 0 else 0.0
    revision_buffer_hours = round(base_dev_hours * (rev_pct / 100.0), 1) if active_count > 0 else 0.0

    pre_contingency_subtotal = (
        base_dev_hours
        + integration_buffer_hours
        + testing_qa_hours
        + deployment_handover_hours
        + documentation_hours
        + revision_buffer_hours
    )
    contingency_buffer_hours = round(pre_contingency_subtotal * (cont_pct / 100.0), 1) if active_count > 0 else 0.0
    subtotal_hours = round(pre_contingency_subtotal + contingency_buffer_hours, 1)

    active_unconfirmed = sum(1 for r in active_reqs if _req_field(r, "status", "unclear") != "confirmed")
    ambiguity_multiplier = round(1.0 + (active_unconfirmed * 0.06), 2)

    if active_count > 0:
        expected_hours = max(4, round(subtotal_hours * speed_factor * category_factor * ambiguity_multiplier))
        min_hours = max(4, round(expected_hours * 0.88))
        max_hours = max(min_hours + 2, round(expected_hours * 1.18))
    else:
        expected_hours = 0
        min_hours = 0
        max_hours = 0

    min_cost = round(min_hours * hourly_rate)
    expected_cost = round(expected_hours * hourly_rate)
    max_cost = round(max_hours * hourly_rate)

    # Enrich each feature's cost share transparently
    total_raw_feature = sum(fc["total_feature_hours"] for fc in feature_contributions) or 1.0
    for fc in feature_contributions:
        share = fc["total_feature_hours"] / total_raw_feature
        fc["share_pct"] = round(share * 100, 1)
        fc["estimated_cost_share"] = round(expected_cost * share)

    dev_working_days = math.ceil(expected_hours / daily_hours) if expected_hours > 0 else 0
    if active_count == 0:
        feedback_qa_days = 0
    else:
        feedback_qa_days = 1 if expected_hours <= 35 else (2 if expected_hours <= 85 else 3)
        if active_unconfirmed >= 2:
            feedback_qa_days += 1

    total_working_days = dev_working_days + feedback_qa_days
    realistic_calendar_days = max(2, math.ceil(total_working_days * (7.0 / 5.0))) if total_working_days > 0 else 0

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
                f"the minimum viable estimate ({format_currency(min_cost, curr)})."
            ),
        }
    elif budget_ratio < 1.0:
        budget_status = {
            "label": "Tight Budget Margin",
            "tone": "amber",
            "desc": (
                f"Offered budget is {format_currency(abs(budget_difference), curr)} below the minimum estimate; "
                "requires strict v1 scope boundaries or phasing."
            ),
        }
    else:
        budget_status = {
            "label": "Healthy Budget",
            "tone": "emerald",
            "desc": f"Offered budget exceeds minimum estimate by {format_currency(budget_difference, curr)} and fits the quotation range.",
        }

    if active_count == 0:
        timeline_classification = "Realistic"
        timeline_tone = "amber"
        timeline_reason = "No active deliverables selected in v1 scope."
    elif timeline_ratio < 0.72:
        timeline_classification = "Unrealistic"
        timeline_tone = "rose"
        timeline_reason = (
            f"Needs ~{total_working_days} working days ({dev_working_days} build + {feedback_qa_days} QA/review days "
            f"at {daily_hours:g}h/day, ~{realistic_calendar_days} calendar days) vs. {deadline_days} calendar days requested."
        )
    elif timeline_ratio < 0.95:
        timeline_classification = "Aggressive"
        timeline_tone = "amber"
        timeline_reason = (
            f"Tight margin: needs ~{total_working_days} working days (~{realistic_calendar_days} calendar days) "
            f"vs. {deadline_days} calendar days requested, leaving minimal buffer for client review delays."
        )
    else:
        timeline_classification = "Realistic"
        timeline_tone = "emerald"
        timeline_reason = (
            f"{deadline_days} calendar days adequately covers ~{total_working_days} working days "
            f"({dev_working_days} build + {feedback_qa_days} QA/review days at {daily_hours:g}h/day)."
        )

    clamped_budget_score = min(50, round(budget_ratio * 45))
    clamped_time_score = min(35, round(timeline_ratio * 32))
    clarity_score = max(0, 15 - (active_unconfirmed * 4))
    deal_score = min(100, max(10, clamped_budget_score + clamped_time_score + clarity_score)) if active_count > 0 else 0

    # Cost breakdown in currency
    effective_scale = (expected_hours / subtotal_hours) if subtotal_hours > 0 else 1.0
    cost_breakdown = {
        "development": round(base_dev_hours * effective_scale * hourly_rate),
        "integration": round(integration_buffer_hours * effective_scale * hourly_rate),
        "testing_qa": round(testing_qa_hours * effective_scale * hourly_rate),
        "deployment_docs": round((deployment_handover_hours + documentation_hours) * effective_scale * hourly_rate),
        "revisions_contingency": round((revision_buffer_hours + contingency_buffer_hours) * effective_scale * hourly_rate),
    }

    if budget_difference < 0:
        under_budget_impact = (
            f"Client budget is short by {format_currency(abs(budget_difference), curr)}. "
            "Accepting as-is cuts testing/revision buffers or compresses your effective rate below target; "
            "use the Simulator to defer non-essential features or negotiate a phased quote."
        )
    else:
        under_budget_impact = (
            f"Client budget meets or exceeds the minimum viable quotation ({format_currency(min_cost, curr)}), "
            "leaving room for full testing, documentation, and agreed revisions."
        )

    explanation = {
        "contributing_features": [
            f"{fc['req_code']} {fc['title']} ({fc['dev_hours']}h dev + {fc['integration_hours']}h integration = {fc['share_pct']}%)"
            for fc in feature_contributions
        ],
        "assumptions_used": [
            f"Rate basis: {rate_source} at {format_currency(hourly_rate, curr)}/hr ({tier_info['label']})",
            f"Project category multiplier: {cat_info['label']} (×{category_factor})",
            f"Developer capacity: {daily_hours:g} working hrs/day ({weekly_hours:g} hrs/week, 5-day workweek)",
            f"Buffers: 15% Testing/QA, {rev_pct:g}% Revisions, {cont_pct:g}% Contingency, +{round((ambiguity_multiplier - 1)*100)}% Ambiguity risk",
        ],
        "integration_and_testing_impact": (
            f"Integrations add {integration_buffer_hours}h (after deducting {shared_infra_deduction}h of shared setup boilerplate), "
            f"and Testing/QA adds {testing_qa_hours}h."
        ),
        "timeline_reasoning": timeline_reason,
        "under_budget_impact": under_budget_impact,
    }

    result: Dict[str, Any] = {
        "currency": curr,
        "currency_symbol": bench["symbol"],
        "project_category": cat_key,
        "project_category_label": cat_info["label"],
        "benchmark": {
            "region": bench["region"],
            "source": rate_source,
            "benchmark_kind": "custom_override" if (custom_hourly_rate and custom_hourly_rate > 0) else bench["benchmark_kind"],
            "updated": bench["updated"],
            "note": bench["fx_note"],
            "tiers": bench["tiers"],
        },
        "assumptions": {
            "experience_tier": tier_key,
            "tier_label": tier_info["label"],
            "hourly_rate": hourly_rate,
            "speed_factor": speed_factor,
            "category_factor": category_factor,
            "available_hours_per_day": daily_hours,
            "available_hours_per_week": weekly_hours,
            "testing_qa_pct": 15,
            "revision_buffer_pct": rev_pct,
            "contingency_buffer_pct": cont_pct,
            "deployment_handover_hours": deployment_handover_hours,
            "documentation_hours": documentation_hours,
            "shared_infra_deduction_hours": shared_infra_deduction,
            "ambiguity_pct_per_unconfirmed": 6,
            "workweek_ratio": "5 working days per 7 calendar days",
        },
        "counts": {
            "total": len(requirements),
            "active": active_count,
            "deferred": len(requirements) - active_count,
            "confirmed": confirmed_count,
            "unclear": unclear_count,
            "missing": missing_count,
            "active_unconfirmed": active_unconfirmed,
        },
        "feature_contributions": feature_contributions,
        "hours": {
            "base_dev": base_dev_hours,
            "integration_buffer": integration_buffer_hours,
            "shared_infra_deduction": shared_infra_deduction,
            "testing_qa": testing_qa_hours,
            "deployment_handover": deployment_handover_hours,
            "documentation": documentation_hours,
            "revision_buffer": revision_buffer_hours,
            "contingency_buffer": contingency_buffer_hours,
            "subtotal": subtotal_hours,
            "ambiguity_multiplier": ambiguity_multiplier,
            "min": min_hours,
            "expected": expected_hours,
            "max": max_hours,
        },
        "cost": {
            "offered_budget": offered_budget,
            "minimum_viable_quotation": min_cost,
            "min": min_cost,
            "expected": expected_cost,
            "max": max_cost,
            "budget_difference": budget_difference,
            "breakdown": cost_breakdown,
            "estimate_kind": "custom_rate" if (custom_hourly_rate and custom_hourly_rate > 0) else "illustrative_benchmark",
        },
        "timeline": {
            "requested_days": deadline_days,
            "dev_working_days": dev_working_days,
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
        revision_buffer_pct=revision_buffer_pct,
        contingency_buffer_pct=contingency_buffer_pct,
        include_alternatives=False,
    )
    included_ids_fit = [x["id"] for x in sim_reqs if x["included"]]
    deferred_titles_fit = [x["title"] for x in sim_reqs if not x["included"]]
    alternatives.append(
        {
            "key": "fit_budget_mvp",
            "title": "Option A: Phase 1 MVP Within Budget",
            "summary": (
                f"Include {len(included_ids_fit)} priority deliverables and defer {len(deferred_titles_fit)} "
                "item(s) to Phase 2."
            ),
            "included_requirement_ids": included_ids_fit,
            "deferred_titles": deferred_titles_fit,
            "min_cost": fit_probe["cost"]["min"],
            "max_cost": fit_probe["cost"]["max"],
            "realistic_calendar_days": fit_probe["timeline"]["realistic_calendar_days"],
            "timeline_classification": fit_probe["timeline"]["classification"],
            "deal_score": fit_probe["deal_score"],
            "suggested_budget": offered_budget,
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
