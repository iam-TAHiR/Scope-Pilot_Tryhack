"""Public read-only sample projects, benchmark metadata, and system capability status."""

from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status

from app.config import Settings, get_settings
from app.routers.auth import DEMO_EMAIL, DEMO_PASSWORD
from app.schemas import SimulationRequest
from app.services.feasibility import (
    BENCHMARK_DATA,
    CATEGORY_MULTIPLIERS,
    calculate_feasibility,
    get_benchmark_catalog,
    infer_market_segment,
)
from app.services.market_benchmarks import infer_default_developer_location
from app.services.samples import get_sample_by_key, get_sample_projects

router = APIRouter(prefix="/api", tags=["public"])


@router.get("/system/status")
def system_status(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "app": settings.app_name,
        "environment": settings.app_env,
        "llm_configured": settings.is_llm_configured,
        "llm_provider": settings.llm_provider if settings.is_llm_configured else "heuristic_fallback",
        "llm_model": settings.llm_model if settings.is_llm_configured else None,
        "demo_account_enabled": settings.enable_demo_account,
    }
    if settings.enable_demo_account:
        data["demo_credentials"] = {"email": DEMO_EMAIL, "password": DEMO_PASSWORD}
    return data


@router.get("/benchmarks")
def get_benchmarks() -> Dict[str, Any]:
    catalog = get_benchmark_catalog()
    fx_meta = catalog.get("billing_fx_metadata", {})
    return {
        "version": catalog.get("schema_version", "2026.2"),
        "last_verified_date": catalog.get("last_verified_date", "2026-12-19"),
        "currencies": BENCHMARK_DATA,
        "categories": CATEGORY_MULTIPLIERS,
        "countries": catalog.get("countries", {}),
        "client_locations": catalog.get("client_locations", {}),
        "markets": catalog.get("markets", {}),
        "billing_fx_from_usd": catalog.get("billing_fx_from_usd", {}),
        "billing_fx_metadata": fx_meta,
        "pricing_modes": [
            {
                "key": "multi_role_team",
                "label": "Multi-Role Development Team",
                "description": "Applies country-specific specialist hourly rates across UI/UX, Frontend, Backend, Integration, and QA.",
            },
            {
                "key": "solo_fullstack",
                "label": "Solo Full-Stack Freelancer",
                "description": "Applies the country-specific Full-Stack Developer market hourly rate uniformly across delivery hours.",
            },
        ],
        **BENCHMARK_DATA,
    }


@router.get("/samples")
def list_samples() -> List[Dict[str, Any]]:
    return get_sample_projects()


@router.get("/samples/{sample_key}")
def get_sample(sample_key: str) -> Dict[str, Any]:
    sample = get_sample_by_key(sample_key)
    if not sample:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sample project not found")
    return sample


@router.post("/samples/{sample_key}/simulate")
def simulate_sample(sample_key: str, payload: SimulationRequest) -> Dict[str, Any]:
    """Run the exact backend feasibility engine for read-only sample previews."""
    sample = get_sample_by_key(sample_key)
    if not sample:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sample project not found")

    override_map = {ov.id: ov for ov in (payload.feature_overrides or [])}
    included_set = set(payload.included_requirement_ids) if payload.included_requirement_ids is not None else None
    comp_mult = {"low": 0.75, "medium": 1.0, "high": 1.35, "very_high": 1.75}

    sim_reqs: List[Dict[str, Any]] = []
    for r in sample["requirements"]:
        item = dict(r)
        ov = override_map.get(r["id"])
        if included_set is not None:
            item["included"] = r["id"] in included_set
        if ov:
            if ov.included is not None:
                item["included"] = ov.included
            if ov.base_hours is not None:
                item["base_hours"] = ov.base_hours
            if ov.complexity is not None and ov.complexity != item.get("complexity"):
                orig_f = comp_mult.get(item.get("complexity", "medium"), 1.0)
                new_f = comp_mult.get(ov.complexity, 1.0)
                item["_sim_complexity_multiplier"] = round(new_f / orig_f, 3)
                item["complexity"] = ov.complexity
        sim_reqs.append(item)

    for idx, temp in enumerate(payload.added_features or []):
        sim_reqs.append(
            {
                "id": f"sim-added-{idx+1}",
                "req_code": f"SIM-{idx+1:02d}",
                "title": temp.title,
                "status": temp.status,
                "complexity": temp.complexity,
                "base_hours": temp.base_hours,
                "dep_buffer": temp.dep_buffer,
                "included": True,
            }
        )

    curr = payload.currency or sample["currency"]
    dev_loc = payload.developer_location or sample.get("developer_location") or infer_default_developer_location(curr)
    cli_loc = payload.client_location or sample.get("client_location") or dev_loc
    mkt_seg = payload.market_segment or (
        infer_market_segment(dev_loc, cli_loc)
        if (payload.developer_location or payload.client_location)
        else sample.get("market_segment", infer_market_segment(dev_loc, cli_loc))
    )
    feasibility = calculate_feasibility(
        requirements=sim_reqs,
        offered_budget=payload.offered_budget if payload.offered_budget is not None else sample["offered_budget"],
        currency=curr,
        deadline_days=payload.deadline_days if payload.deadline_days is not None else sample["deadline_days"],
        experience_tier=payload.experience_tier or sample["experience_tier"],
        available_hours_per_day=(
            payload.available_hours_per_day
            if payload.available_hours_per_day is not None
            else sample["available_hours_per_day"]
        ),
        custom_hourly_rate=None if payload.clear_custom_rate else payload.custom_hourly_rate,
        project_category=payload.project_category or sample.get("project_category", "web_app"),
        developer_location=dev_loc,
        client_location=cli_loc,
        market_segment=mkt_seg,
        pricing_mode=payload.pricing_mode or sample.get("pricing_mode", "multi_role_team"),
        revision_buffer_pct=payload.revision_buffer_pct if payload.revision_buffer_pct is not None else 10.0,
        contingency_buffer_pct=payload.contingency_buffer_pct if payload.contingency_buffer_pct is not None else 0.0,
        include_alternatives=True,
    )
    return {
        "persisted": False,
        "original_feasibility": sample["feasibility"],
        "feasibility": feasibility,
    }
