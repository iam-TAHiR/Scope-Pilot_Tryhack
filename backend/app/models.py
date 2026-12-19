"""SQLAlchemy ORM models for ScopePilot persistence."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    projects: Mapped[List["Project"]] = relationship(
        "Project", back_populates="owner", cascade="all, delete-orphan"
    )


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    client_name: Mapped[str] = mapped_column(String(160), nullable=False)
    project_context: Mapped[str] = mapped_column(String(500), default="Web Application", nullable=False)
    project_category: Mapped[str] = mapped_column(String(40), default="web_app", nullable=False)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    offered_budget: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    currency: Mapped[str] = mapped_column(String(8), nullable=False, default="INR")
    developer_location: Mapped[str] = mapped_column(String(8), nullable=False, default="IN")
    client_location: Mapped[str] = mapped_column(String(16), nullable=False, default="IN")
    market_segment: Mapped[str] = mapped_column(String(24), nullable=False, default="domestic")
    pricing_mode: Mapped[str] = mapped_column(String(24), nullable=False, default="multi_role_team")
    deadline_days: Mapped[int] = mapped_column(Integer, nullable=False, default=14)
    experience_tier: Mapped[str] = mapped_column(String(16), nullable=False, default="mid")
    available_hours_per_day: Mapped[float] = mapped_column(Float, nullable=False, default=6.5)
    custom_hourly_rate: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    revision_limit: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    revision_buffer_pct: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    contingency_buffer_pct: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)

    constraints_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    contradictions_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    exclusions_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    brief_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    responsibilities_json: Mapped[Dict[str, List[str]]] = mapped_column(
        JSON,
        default=lambda: {
            "client": [
                "Provide brand assets, domain access, and third-party API accounts/keys on time",
                "Review staging builds and submit consolidated feedback within 48 hours",
            ],
            "developer": [
                "Deliver all confirmed v1 requirements with responsive layout and baseline QA",
                "Provide deployment handover notes and source repository access upon milestone completion",
            ],
        },
        nullable=False,
    )
    acceptance_criteria_json: Mapped[List[str]] = mapped_column(
        JSON,
        default=lambda: [
            "All Confirmed v1 deliverables function end-to-end on agreed desktop and mobile viewports",
            "Critical payment/auth flows pass staging verification before production release",
            "Up to 2 consolidated rounds of minor UI/copy revisions included within agreed scope",
        ],
        nullable=False,
    )

    extraction_source: Mapped[str] = mapped_column(String(160), default="Not Yet Analyzed", nullable=False)
    extraction_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    baseline_locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    owner: Mapped["User"] = relationship("User", back_populates="projects")
    requirements: Mapped[List["Requirement"]] = relationship(
        "Requirement",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="Requirement.sort_order",
    )
    baselines: Mapped[List["ScopeBaseline"]] = relationship(
        "ScopeBaseline",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ScopeBaseline.version",
    )
    scope_changes: Mapped[List["ScopeChangeRecord"]] = relationship(
        "ScopeChangeRecord",
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ScopeChangeRecord.created_at.desc()",
    )


class Requirement(Base):
    __tablename__ = "requirements"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False
    )
    req_code: Mapped[str] = mapped_column(String(24), default="REQ-01", nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    category: Mapped[str] = mapped_column(String(32), default="functional", nullable=False)
    quote: Mapped[str] = mapped_column(Text, default="Not mentioned in client message", nullable=False)
    quote_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="unclear", nullable=False)  # confirmed|unclear|missing
    complexity: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)  # low|medium|high|very_high
    confidence: Mapped[float] = mapped_column(Float, default=0.6, nullable=False)
    evidence_strength: Mapped[str] = mapped_column(String(16), default="moderate", nullable=False)  # strong|moderate|weak|none

    base_hours: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    dep_buffer: Mapped[float] = mapped_column(Float, default=2.0, nullable=False)
    effort_breakdown_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    dependencies_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    history_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)

    included: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    dependency_note: Mapped[str] = mapped_column(Text, default="", nullable=False)
    clarification_question: Mapped[str] = mapped_column(Text, default="", nullable=False)
    clarification_priority: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)
    client_answer: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    answer_applied: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    project: Mapped["Project"] = relationship("Project", back_populates="requirements")


class ScopeBaseline(Base):
    __tablename__ = "scope_baselines"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    locked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    requirements_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    deliverables_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    exclusions_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    assumptions_json: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    dependencies_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    acceptance_criteria_json: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    revision_limit: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    offered_budget: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    requested_deadline_days: Mapped[int] = mapped_column(Integer, default=14, nullable=False)
    realistic_working_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    min_hours: Mapped[float] = mapped_column(Float, nullable=False)
    expected_hours: Mapped[float] = mapped_column(Float, nullable=False)
    max_hours: Mapped[float] = mapped_column(Float, nullable=False)
    min_cost: Mapped[float] = mapped_column(Float, nullable=False)
    expected_cost: Mapped[float] = mapped_column(Float, nullable=False)
    max_cost: Mapped[float] = mapped_column(Float, nullable=False)
    realistic_calendar_days: Mapped[int] = mapped_column(Integer, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="baselines")


class ScopeChangeRecord(Base):
    __tablename__ = "scope_change_records"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), index=True, nullable=False
    )
    baseline_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("scope_baselines.id", ondelete="SET NULL"), nullable=True
    )
    baseline_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    resulting_baseline_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    request_text: Mapped[str] = mapped_column(Text, nullable=False)
    classification: Mapped[str] = mapped_column(String(32), nullable=False)
    related_baseline_requirement: Mapped[str] = mapped_column(Text, default="", nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_evidence: Mapped[str] = mapped_column(Text, default="", nullable=False)
    uncertainty: Mapped[str] = mapped_column(Text, default="", nullable=False)
    detected_items_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    extra_hours: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    extra_min_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    extra_max_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    extra_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    revised_total_hours: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    revised_min_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    revised_max_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    revised_working_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    revised_calendar_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    suggested_reply: Mapped[str] = mapped_column(Text, default="", nullable=False)
    revised_proposal_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    clarification_request_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    analysis_source: Mapped[str] = mapped_column(String(120), default="Deterministic Matcher", nullable=False)
    approval_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    decision_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    project: Mapped["Project"] = relationship("Project", back_populates="scope_changes")
