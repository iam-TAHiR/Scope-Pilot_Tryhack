"""Deterministic Financial, Timeline, and Reality Simulator Engine.

Zero AI guesswork: all hours, buffers, costs, timeline classifications, and
simulator alternatives are computed strictly from transparent formulas and
explicitly labeled illustrative reference rate benchmarks.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional


BENCHMARK_DATA: Dict[str, Dict[str, Any]] = {
    "INR": {
        "symbol": "₹",
        "code": "INR",
        "region": "India (Freelance & Boutique Agency Reference)",
        "source": "ScopePilot Illustrative Reference Rates (INR)",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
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
        "source": "ScopePilot Illustrative Reference Rates (USD)",
        "benchmark_kind": "illustrative_reference",
        "updated": "2026-11-15",
        "note": "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
        "tiers": {
            "junior": {"label": "Junior Developer (1–2 yrs)", "rate": 30, "speed_factor": 1.25, "default_daily_hours": 6.0},
            "mid": {"label": "Mid-Level Full-Stack (3–5 yrs)", "rate": 60, "speed_factor": 1.0, "default_daily_hours": 6.5},
            "senior": {"label": "Senior / Lead Architect (6+ yrs)", "rate": 105, "speed_factor": 0.82, "default_daily_hours": 6.5},
        },
    },
}


def format_currency(amount: float, currency: str) -> str:
    symbol = "₹" if currency == "INR" else "$"
    rounded = int(round(amount))
    if currency == "INR":
        # Standard Indian comma grouping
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
    return f"{symbol}{rounded:,}"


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
    include_alternatives: bool = True,
) -> Dict[str, Any]:
    curr = currency if currency in BENCHMARK_DATA else "INR"
    bench = BENCHMARK_DATA[curr]
    tier_key = experience_tier if experience_tier in bench["tiers"] else "mid"
    tier_info = bench["tiers"][tier_key]

    hourly_rate = float(custom_hourly_rate) if custom_hourly_rate and custom_hourly_rate > 0 else float(tier_info["rate"])
    rate_source = "Custom Hourly Rate Override" if (custom_hourly_rate and custom_hourly_rate > 0) else bench["source"]
    daily_hours = max(1.0, min(16.0, float(available_hours_per_day or tier_info["default_daily_hours"])))
    speed_factor = float(tier_info["speed_factor"])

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

    base_dev_hours = round(sum(max(0.0, float(_req_field(r, "base_hours", 0.0))) for r in active_reqs), 1)
    integration_buffer_hours = round(sum(max(0.0, float(_req_field(r, "dep_buffer", 0.0))) for r in active_reqs), 1)

    active_count = len(active_reqs)
    testing_qa_hours = round((base_dev_hours + integration_buffer_hours) * 0.15, 1) if active_count > 0 else 0.0
    deployment_handover_hours = (6.0 if active_count >= 5 else 4.0) if active_count > 0 else 0.0
    revision_buffer_hours = round(base_dev_hours * 0.10, 1) if active_count > 0 else 0.0

    subtotal_hours = (
        base_dev_hours
        + integration_buffer_hours
        + testing_qa_hours
        + deployment_handover_hours
        + revision_buffer_hours
    )

    active_unconfirmed = sum(1 for r in active_reqs if _req_field(r, "status", "unclear") != "confirmed")
    ambiguity_multiplier = round(1.0 + (active_unconfirmed * 0.06), 2)

    if active_count > 0:
        expected_hours = max(4, round(subtotal_hours * speed_factor * ambiguity_multiplier))
        min_hours = max(4, round(expected_hours * 0.88))
        max_hours = max(min_hours + 2, round(expected_hours * 1.18))
    else:
        expected_hours = 0
        min_hours = 0
        max_hours = 0

    min_cost = round(min_hours * hourly_rate)
    expected_cost = round(expected_hours * hourly_rate)
    max_cost = round(max_hours * hourly_rate)

    dev_working_days = math.ceil(expected_hours / daily_hours) if expected_hours > 0 else 0
    if active_count == 0:
        feedback_qa_days = 0
    else:
        feedback_qa_days = 1 if expected_hours <= 35 else (2 if expected_hours <= 85 else 3)
        if active_unconfirmed >= 2:
            feedback_qa_days += 1

    total_working_days = dev_working_days + feedback_qa_days
    realistic_calendar_days = max(2, math.ceil(total_working_days * (7.0 / 5.0))) if total_working_days > 0 else 0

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
            "desc": f"Offered budget is {shortfall_pct}% below minimum illustrative estimate ({format_currency(min_cost, curr)}).",
        }
    elif budget_ratio < 1.0:
        budget_status = {
            "label": "Tight Budget Margin",
            "tone": "amber",
            "desc": "Slightly below minimum estimate; requires strict v1 scope boundaries or phasing.",
        }
    else:
        budget_status = {
            "label": "Healthy Budget",
            "tone": "emerald",
            "desc": "Offered budget falls within or above the illustrative cost range.",
        }

    if active_count == 0:
        timeline_classification = "Realistic"
        timeline_tone = "amber"
        timeline_reason = "No active deliverables selected in v1 scope."
    elif timeline_ratio < 0.72:
        timeline_classification = "Unrealistic"
        timeline_tone = "rose"
        timeline_reason = (
            f"Needs ~{realistic_calendar_days} calendar days ({dev_working_days} dev days + "
            f"{feedback_qa_days} QA/feedback buffer days at {daily_hours:g}h/day) vs. {deadline_days} days requested."
        )
    elif timeline_ratio < 0.95:
        timeline_classification = "Aggressive"
        timeline_tone = "amber"
        timeline_reason = (
            f"Tight margin: requires ~{realistic_calendar_days} calendar days ({total_working_days} working days) "
            f"vs. {deadline_days} days requested, leaving minimal buffer for client review delays."
        )
    else:
        timeline_classification = "Realistic"
        timeline_tone = "emerald"
        timeline_reason = (
            f"{deadline_days} requested days adequately cover ~{realistic_calendar_days} calendar days "
            f"({dev_working_days} dev days + {feedback_qa_days} QA/feedback days at {daily_hours:g}h/day)."
        )

    clamped_budget_score = min(50, round(budget_ratio * 45))
    clamped_time_score = min(35, round(timeline_ratio * 32))
    clarity_score = max(0, 15 - (active_unconfirmed * 4))
    deal_score = min(100, max(10, clamped_budget_score + clamped_time_score + clarity_score)) if active_count > 0 else 0

    result: Dict[str, Any] = {
        "currency": curr,
        "currency_symbol": bench["symbol"],
        "benchmark": {
            "region": bench["region"],
            "source": rate_source,
            "benchmark_kind": "custom_override" if (custom_hourly_rate and custom_hourly_rate > 0) else bench["benchmark_kind"],
            "updated": bench["updated"],
            "note": bench["note"],
            "tiers": bench["tiers"],
        },
        "assumptions": {
            "experience_tier": tier_key,
            "tier_label": tier_info["label"],
            "hourly_rate": hourly_rate,
            "speed_factor": speed_factor,
            "available_hours_per_day": daily_hours,
            "testing_qa_pct": 15,
            "revision_buffer_pct": 10,
            "deployment_handover_hours": deployment_handover_hours,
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
        "hours": {
            "base_dev": base_dev_hours,
            "integration_buffer": integration_buffer_hours,
            "testing_qa": testing_qa_hours,
            "deployment_handover": deployment_handover_hours,
            "revision_buffer": revision_buffer_hours,
            "subtotal": round(subtotal_hours, 1),
            "ambiguity_multiplier": ambiguity_multiplier,
            "min": min_hours,
            "expected": expected_hours,
            "max": max_hours,
        },
        "cost": {
            "offered_budget": offered_budget,
            "min": min_cost,
            "expected": expected_cost,
            "max": max_cost,
            "estimate_kind": "illustrative_estimate",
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
            full_calc=result,
        )

    return result


def _build_alternatives(
    *,
    requirements: List[Any],
    offered_budget: float,
    currency: str,
    deadline_days: int,
    experience_tier: str,
    available_hours_per_day: float,
    custom_hourly_rate: Optional[float],
    full_calc: Dict[str, Any],
) -> List[Dict[str, Any]]:
    if not requirements:
        return []

    alternatives: List[Dict[str, Any]] = []

    # Option A: Fit within client's offered budget by trimming unconfirmed/largest items
    sim_reqs = [
        {
            "id": _req_field(r, "id"),
            "title": _req_field(r, "title"),
            "status": _req_field(r, "status", "unclear"),
            "base_hours": _req_field(r, "base_hours", 8.0),
            "dep_buffer": _req_field(r, "dep_buffer", 2.0),
            "included": True,
        }
        for r in requirements
    ]
    # Trim order: missing/unclear largest hours first, then confirmed largest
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
                f"item(s) to Phase 2."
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

    # Option B: Full scope at realistic budget & timeline
    all_reqs_enabled = [{**x, "included": True} for x in sim_reqs]
    all_probe = calculate_feasibility(
        requirements=all_reqs_enabled,
        offered_budget=offered_budget,
        currency=currency,
        deadline_days=deadline_days,
        experience_tier=experience_tier,
        available_hours_per_day=available_hours_per_day,
        custom_hourly_rate=custom_hourly_rate,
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

    # Option C: Confirmed items only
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
