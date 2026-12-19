"""Pydantic v2 request and response schemas for ScopePilot API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


CurrencyCode = Literal["INR", "USD", "EUR", "GBP"]
ExperienceTier = Literal["junior", "mid", "senior"]
DeveloperLocation = Literal["IN", "US", "GB"]
ClientLocation = Literal["IN", "US", "GB", "GLOBAL"]
MarketSegment = Literal["domestic", "international"]
PricingMode = Literal["solo_fullstack", "multi_role_team"]
ProjectCategory = Literal[
    "web_app",
    "ecommerce",
    "saas",
    "booking_portal",
    "mobile_app",
    "internal_tool",
    "ai_automation",
]
RequirementStatus = Literal["confirmed", "unclear", "missing"]
RequirementCategory = Literal[
    "functional",
    "non_functional",
    "feature",
    "subfeature",
    "deliverable",
    "constraint",
    "integration",
    "dependency",
]
ComplexityLevel = Literal["low", "medium", "high", "very_high"]
EvidenceStrength = Literal["strong", "moderate", "weak", "none"]
ClarificationPriority = Literal["high", "medium", "low"]
ScopeChangeClassification = Literal[
    "Already Included",
    "Clarification",
    "Additional Scope",
    "Needs Review",
]
ApprovalStatus = Literal["pending", "approved", "deferred", "rejected", "clarification_requested"]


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
    category: RequirementCategory = "functional"
    quote: str = Field(default='"Added manually during scope review"', max_length=1000)
    status: RequirementStatus = "unclear"
    complexity: ComplexityLevel = "medium"
    base_hours: float = Field(default=8.0, ge=1.0, le=500.0)
    dep_buffer: float = Field(default=2.0, ge=0.0, le=120.0)
    effort_breakdown: Optional[Dict[str, Any]] = None
    dependencies: List[str] = Field(default_factory=list)
    included: bool = True
    dependency_note: str = Field(default="Standard integration & QA requirement", max_length=1000)
    clarification_question: str = Field(default="", max_length=1000)
    clarification_priority: ClarificationPriority = "medium"


class RequirementUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=240)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[RequirementCategory] = None
    status: Optional[RequirementStatus] = None
    complexity: Optional[ComplexityLevel] = None
    base_hours: Optional[float] = Field(default=None, ge=1.0, le=500.0)
    dep_buffer: Optional[float] = Field(default=None, ge=0.0, le=120.0)
    effort_breakdown: Optional[Dict[str, Any]] = None
    dependencies: Optional[List[str]] = None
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
    adjusted_complexity: Optional[ComplexityLevel] = None
    updated_dependency_note: Optional[str] = Field(default=None, max_length=1000)
    include_in_scope: Optional[bool] = None


class RequirementOut(BaseModel):
    id: str
    project_id: str
    req_code: str
    title: str
    description: str
    category: str
    quote: str
    quote_verified: bool
    status: str
    complexity: str
    confidence: float
    evidence_strength: str
    base_hours: float
    dep_buffer: float
    effort_breakdown: Dict[str, Any]
    dependencies: List[str]
    history: List[Dict[str, Any]]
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
    project_category: ProjectCategory = "web_app"
    raw_text: str = Field(min_length=15, max_length=15000)
    offered_budget: float = Field(ge=0.0, le=100_000_000.0)
    currency: CurrencyCode = "INR"
    developer_location: Optional[DeveloperLocation] = None
    client_location: Optional[ClientLocation] = None
    market_segment: Optional[MarketSegment] = None
    pricing_mode: PricingMode = "multi_role_team"
    deadline_days: int = Field(ge=1, le=730)
    experience_tier: ExperienceTier = "mid"
    available_hours_per_day: float = Field(default=6.5, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)
    revision_limit: int = Field(default=2, ge=0, le=10)
    revision_buffer_pct: float = Field(default=10.0, ge=0.0, le=50.0)
    contingency_buffer_pct: float = Field(default=0.0, ge=0.0, le=50.0)


class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    client_name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    project_context: Optional[str] = Field(default=None, max_length=500)
    project_category: Optional[ProjectCategory] = None
    raw_text: Optional[str] = Field(default=None, min_length=15, max_length=15000)
    offered_budget: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    currency: Optional[CurrencyCode] = None
    developer_location: Optional[DeveloperLocation] = None
    client_location: Optional[ClientLocation] = None
    market_segment: Optional[MarketSegment] = None
    pricing_mode: Optional[PricingMode] = None
    deadline_days: Optional[int] = Field(default=None, ge=1, le=730)
    experience_tier: Optional[ExperienceTier] = None
    available_hours_per_day: Optional[float] = Field(default=None, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)
    revision_limit: Optional[int] = Field(default=None, ge=0, le=10)
    revision_buffer_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    contingency_buffer_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0)


class BriefUpdateRequest(BaseModel):
    brief_summary: Optional[str] = Field(default=None, max_length=5000)
    constraints: Optional[List[str]] = None
    exclusions: Optional[List[str]] = None
    responsibilities: Optional[Dict[str, List[str]]] = None
    acceptance_criteria: Optional[List[str]] = None
    revision_limit: Optional[int] = Field(default=None, ge=0, le=10)


class SimulationFeatureOverride(BaseModel):
    id: str
    included: Optional[bool] = None
    complexity: Optional[ComplexityLevel] = None
    base_hours: Optional[float] = Field(default=None, ge=1.0, le=500.0)


class SimulationTempFeature(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    complexity: ComplexityLevel = "medium"
    base_hours: float = Field(default=10.0, ge=1.0, le=500.0)
    dep_buffer: float = Field(default=2.0, ge=0.0, le=120.0)
    status: RequirementStatus = "confirmed"


class SimulationRequest(BaseModel):
    offered_budget: Optional[float] = Field(default=None, ge=0.0, le=100_000_000.0)
    deadline_days: Optional[int] = Field(default=None, ge=1, le=730)
    experience_tier: Optional[ExperienceTier] = None
    developer_location: Optional[DeveloperLocation] = None
    client_location: Optional[ClientLocation] = None
    market_segment: Optional[MarketSegment] = None
    pricing_mode: Optional[PricingMode] = None
    currency: Optional[CurrencyCode] = None
    project_category: Optional[ProjectCategory] = None
    available_hours_per_day: Optional[float] = Field(default=None, ge=1.0, le=16.0)
    custom_hourly_rate: Optional[float] = Field(default=None, ge=1.0, le=100000.0)
    clear_custom_rate: bool = False
    revision_buffer_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    contingency_buffer_pct: Optional[float] = Field(default=None, ge=0.0, le=50.0)
    included_requirement_ids: Optional[List[str]] = None
    feature_overrides: Optional[List[SimulationFeatureOverride]] = None
    added_features: Optional[List[SimulationTempFeature]] = None
    persist: bool = True


class AnalyzeRequest(BaseModel):
    replace_existing: bool = True
    prefer_live_ai: bool = True


class LockBaselineRequest(BaseModel):
    notes: str = Field(default="", max_length=1000)


class ScopeChangeAnalyzeRequest(BaseModel):
    request_text: str = Field(min_length=5, max_length=5000)


class ScopeChangeDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected", "deferred", "clarification_requested"]
    decision_note: str = Field(default="", max_length=1000)
    clarification_question: Optional[str] = Field(default=None, max_length=1000)


class ScopeBaselineOut(BaseModel):
    id: str
    project_id: str
    version: int
    locked_at: datetime
    requirements_json: List[Dict[str, Any]]
    deliverables_json: List[Dict[str, Any]]
    exclusions_json: List[str]
    assumptions_json: Dict[str, Any]
    dependencies_json: List[str]
    acceptance_criteria_json: List[str]
    revision_limit: int
    offered_budget: float
    requested_deadline_days: int
    realistic_working_days: int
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
    baseline_version: int
    resulting_baseline_version: Optional[int]
    request_text: str
    classification: str
    related_baseline_requirement: str
    explanation: str
    supporting_evidence: str
    uncertainty: str
    detected_items_json: List[Dict[str, Any]]
    extra_hours: float
    extra_min_cost: float
    extra_max_cost: float
    extra_days: int
    revised_total_hours: float
    revised_min_cost: float
    revised_max_cost: float
    revised_working_days: int
    revised_calendar_days: int
    suggested_reply: str
    revised_proposal_text: str
    clarification_request_text: Optional[str]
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
    project_category: str
    currency: str
    developer_location: str = "IN"
    client_location: str = "IN"
    market_segment: str = "domestic"
    pricing_mode: str = "multi_role_team"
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
    project_category: str
    raw_text: str
    offered_budget: float
    currency: str
    developer_location: str = "IN"
    client_location: str = "IN"
    market_segment: str = "domestic"
    pricing_mode: str = "multi_role_team"
    deadline_days: int
    experience_tier: str
    available_hours_per_day: float
    custom_hourly_rate: Optional[float]
    revision_limit: int
    revision_buffer_pct: float
    contingency_buffer_pct: float
    constraints: List[str]
    contradictions: List[Dict[str, Any]]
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
