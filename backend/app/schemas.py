"""Pydantic v2 request and response schemas for ScopePilot API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


CurrencyCode = Literal["INR", "USD"]
ExperienceTier = Literal["junior", "mid", "senior"]
RequirementStatus = Literal["confirmed", "unclear", "missing"]
RequirementCategory = Literal["feature", "deliverable", "dependency", "constraint"]
ClarificationPriority = Literal["high", "medium", "low"]
ScopeChangeClassification = Literal[
    "Already Included",
    "Clarification",
    "Additional Scope",
    "Needs Review",
]
ApprovalStatus = Literal["pending", "approved", "deferred", "rejected"]


# =============================================================================
# Auth Schemas
# =============================================================================
class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
            raise ValueError("Please provide a valid email address.")
        return cleaned

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters.")
        return cleaned


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class UserOut(BaseModel):
    id: str
    email: str
    name: str
    is_demo: bool
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# =============================================================================
# Requirement & Clarification Schemas
# =============================================================================
class RequirementCreate(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    description: str = Field(default="", max_length=2000)
    category: RequirementCategory = "feature"
    quote: str = Field(default='"Added manually during scope review"', max_length=1000)
    status: RequirementStatus = "unclear"
    base_hours: float = Field(default=8.0, ge=1.0, le=500.0)
    dep_buffer: float = Field(default=2.0, ge=0.0, le=120.0)
    included: bool = True
    dependency_note: str = Field(default="Standard integration & QA requirement", max_length=1000)
    clarification_question: str = Field(default="", max_length=1000)
    clarification_priority: ClarificationPriority = "medium"


class RequirementUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=240)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[RequirementCategory] = None
    status: Optional[RequirementStatus] = None
    base_hours: Optional[float] = Field(default=None, ge=1.0, le=500.0)
    dep_buffer: Optional[float] = Field(default=None, ge=0.0, le=120.0)
    included: Optional[bool] = None
    dependency_note: Optional[str] = Field(default=None, max_length=1000)
    clarification_question: Optional[str] = Field(default=None, max_length=1000)
    clarification_priority: Optional[ClarificationPriority] = None
    client_answer: Optional[str] = Field(default=None, max_length=2000)
    answer_applied: Optional[bool] = None


class ClarificationAnswerRequest(BaseModel):
    client_answer: str = Field(min_length=1, max_length=2000)
    mark_status: Optional[RequirementStatus] = "confirmed"
    adjusted_base_hours: Optional[float] = Field(default=None, ge=1.0, le=500.0)
    updated_dependency_note: Optional[str] = Field(default=None, max_length=1000)
    include_in_scope: Optional[bool] = None


class RequirementOut(BaseModel):
    id: str
    project_id: str
    title: str
    description: str
    category: str
    quote: str
    quote_verified: bool
    status: str
    base_hours: float
    dep_buffer: float
    included: bool
    dependency_note: str
    clarification_question: str
    clarification_priority: str
    client_answer: Optional[str]
    answer_applied: bool
    sort_order: int


# =============================================================================
# Project & Brief Schemas
# =============================================================================
class ProjectCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    client_name: str = Field(min_length=2, max_length=160)
    project_context: str = Field(default="Web Application", max_length=500)
    raw_text: str = Field(min_length=15, max_length=15000)
    offered_budget: float = Field(ge=0.0, le=100_000_000.0)
    currency: CurrencyCode = "INR"
    deadline_days: int = Field(ge=1, le=730)
    experience_tier: ExperienceTier = "mid"
    available_hours_per_day: float = Field(default=6.5, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)


class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    client_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    project_context: Optional[str] = Field(default=None, max_length=500)
    raw_text: Optional[str] = Field(default=None, min_length=15, max_length=15000)
    offered_budget: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    currency: Optional[CurrencyCode] = None
    deadline_days: Optional[int] = Field(default=None, ge=1, le=730)
    experience_tier: Optional[ExperienceTier] = None
    available_hours_per_day: Optional[float] = Field(default=None, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)


class BriefUpdateRequest(BaseModel):
    brief_summary: Optional[str] = Field(default=None, max_length=5000)
    constraints: Optional[List[str]] = None
    exclusions: Optional[List[str]] = None
    responsibilities: Optional[Dict[str, List[str]]] = None
    acceptance_criteria: Optional[List[str]] = None


class SimulationRequest(BaseModel):
    offered_budget: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    deadline_days: Optional[int] = Field(default=None, ge=1, le=730)
    experience_tier: Optional[ExperienceTier] = None
    available_hours_per_day: Optional[float] = Field(default=None, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)
    clear_custom_rate: bool = False
    included_requirement_ids: Optional[List[str]] = None
    persist: bool = True


class AnalyzeRequest(BaseModel):
    replace_existing: bool = True
    prefer_live_ai: bool = True


class LockBaselineRequest(BaseModel):
    notes: str = Field(default="", max_length=1000)


class ScopeChangeAnalyzeRequest(BaseModel):
    request_text: str = Field(min_length=5, max_length=5000)


class ScopeChangeDecisionRequest(BaseModel):
    decision: Literal["approved", "deferred", "rejected"]
    decision_note: str = Field(default="", max_length=1000)


class ScopeBaselineOut(BaseModel):
    id: str
    project_id: str
    version: int
    locked_at: datetime
    deliverables_json: List[Dict[str, Any]]
    exclusions_json: List[str]
    min_hours: float
    expected_hours: float
    max_hours: float
    min_cost: float
    expected_cost: float
    max_cost: float
    realistic_calendar_days: int
    currency: str
    notes: str


class ScopeChangeOut(BaseModel):
    id: str
    project_id: str
    baseline_id: Optional[str]
    request_text: str
    classification: str
    explanation: str
    detected_items_json: List[Dict[str, Any]]
    extra_hours: float
    extra_min_cost: float
    extra_max_cost: float
    extra_days: int
    suggested_reply: str
    analysis_source: str
    approval_status: str
    decision_note: Optional[str]
    decided_at: Optional[datetime]
    created_at: datetime


class ProjectSummaryOut(BaseModel):
    id: str
    title: str
    client_name: str
    project_context: str
    currency: str
    offered_budget: float
    deadline_days: int
    experience_tier: str
    baseline_locked: bool
    extraction_source: str
    requirement_count: int
    deal_score: int
    updated_at: datetime


class ProjectDetailOut(BaseModel):
    id: str
    owner_id: str
    title: str
    client_name: str
    project_context: str
    raw_text: str
    offered_budget: float
    currency: str
    deadline_days: int
    experience_tier: str
    available_hours_per_day: float
    custom_hourly_rate: Optional[float]
    constraints: List[str]
    exclusions: List[str]
    brief_summary: str
    responsibilities: Dict[str, List[str]]
    acceptance_criteria: List[str]
    extraction_source: str
    extraction_notes: Optional[str]
    baseline_locked: bool
    created_at: datetime
    updated_at: datetime
    requirements: List[RequirementOut]
    baselines: List[ScopeBaselineOut]
    scope_changes: List[ScopeChangeOut]
    feasibility: Dict[str, Any]
