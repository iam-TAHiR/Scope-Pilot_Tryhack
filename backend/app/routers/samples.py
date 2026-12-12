"""Public read-only sample projects, benchmark metadata, and system capability status."""

from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status

from app.config import Settings, get_settings
from app.services.feasibility import BENCHMARK_DATA
from app.services.samples import get_sample_by_key, get_sample_projects

router = APIRouter(prefix="/api", tags=["public"])


@router.get("/system/status")
def system_status(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    return {
        "app": settings.app_name,
        "environment": settings.app_env,
        "llm_configured": settings.is_llm_configured,
        "llm_provider": settings.llm_provider if settings.is_llm_configured else "heuristic_fallback",
        "llm_model": settings.llm_model if settings.is_llm_configured else None,
        "demo_account_enabled": settings.enable_demo_account,
    }


@router.get("/benchmarks")
def get_benchmarks() -> Dict[str, Any]:
    return BENCHMARK_DATA


@router.get("/samples")
def list_samples() -> List[Dict[str, Any]]:
    return get_sample_projects()


@router.get("/samples/{sample_key}")
def get_sample(sample_key: str) -> Dict[str, Any]:
    sample = get_sample_by_key(sample_key)
    if not sample:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sample project not found")
    return sample
