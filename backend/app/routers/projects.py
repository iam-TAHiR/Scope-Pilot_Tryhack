"""Project workspace, AI extraction, clarification, simulator, brief, and scope guardian routes."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Project, Requirement, ScopeBaseline, ScopeChangeRecord, User
from app.schemas import (
    AnalyzeRequest,
    BriefUpdateRequest,
    ClarificationAnswerRequest,
    LockBaselineRequest,
    ProjectCreate,
    ProjectDetailOut,
    ProjectSummaryOut,
    ProjectUpdate,
    RequirementCreate,
    RequirementOut,
    RequirementUpdate,
    ScopeBaselineOut,
    ScopeChangeAnalyzeRequest,
    ScopeChangeDecisionRequest,
    ScopeChangeOut,
    SimulationRequest,
)
from app.security import get_current_user, get_owned_project
from app.services.feasibility import calculate_feasibility, format_currency
from app.services.llm_service import LLMServiceError, analyze_scope_change, extract_requirements
from app.services.samples import get_sample_by_key

router = APIRouter(prefix="/api/projects", tags=["projects"])

DEFAULT_EXCLUSIONS = [
    "Custom native iOS/Android mobile apps unless explicitly listed in Confirmed Deliverables",
    "Commercial copywriting, brand logo design, or stock/product photography",
    "Third-party SaaS, API messaging, and cloud hosting fees (billed directly to client)",
    "Post-launch feature additions beyond 2 consolidated rounds of minor UI revisions",
]


def _compute_project_feasibility(project: Project, include_alternatives: bool = True) -> Dict[str, Any]:
    return calculate_feasibility(
        requirements=project.requirements,
        offered_budget=project.offered_budget,
        currency=project.currency,
        deadline_days=project.deadline_days,
        experience_tier=project.experience_tier,
        available_hours_per_day=project.available_hours_per_day,
        custom_hourly_rate=project.custom_hourly_rate,
        include_alternatives=include_alternatives,
    )


def _req_to_out(req: Requirement) -> RequirementOut:
    return RequirementOut(
        id=req.id,
        project_id=req.project_id,
        title=req.title,
        description=req.description,
        category=req.category,
        quote=req.quote,
        quote_verified=req.quote_verified,
        status=req.status,
        base_hours=req.base_hours,
        dep_buffer=req.dep_buffer,
        included=req.included,
        dependency_note=req.dependency_note,
        clarification_question=req.clarification_question,
        clarification_priority=req.clarification_priority,
        client_answer=req.client_answer,
        answer_applied=req.answer_applied,
        sort_order=req.sort_order,
    )


def _baseline_to_out(b: ScopeBaseline) -> ScopeBaselineOut:
    return ScopeBaselineOut(
        id=b.id,
        project_id=b.project_id,
        version=b.version,
        locked_at=b.locked_at,
        deliverables_json=b.deliverables_json,
        exclusions_json=b.exclusions_json,
        min_hours=b.min_hours,
        expected_hours=b.expected_hours,
        max_hours=b.max_hours,
        min_cost=b.min_cost,
        expected_cost=b.expected_cost,
        max_cost=b.max_cost,
        realistic_calendar_days=b.realistic_calendar_days,
        currency=b.currency,
        notes=b.notes,
    )


def _change_to_out(c: ScopeChangeRecord) -> ScopeChangeOut:
    return ScopeChangeOut(
        id=c.id,
        project_id=c.project_id,
        baseline_id=c.baseline_id,
        request_text=c.request_text,
        classification=c.classification,
        explanation=c.explanation,
        detected_items_json=c.detected_items_json,
        extra_hours=c.extra_hours,
        extra_min_cost=c.extra_min_cost,
        extra_max_cost=c.extra_max_cost,
        extra_days=c.extra_days,
        suggested_reply=c.suggested_reply,
        analysis_source=c.analysis_source,
        approval_status=c.approval_status,
        decision_note=c.decision_note,
        decided_at=c.decided_at,
        created_at=c.created_at,
    )


def _project_to_detail(project: Project) -> ProjectDetailOut:
    feasibility = _compute_project_feasibility(project)
    return ProjectDetailOut(
        id=project.id,
        owner_id=project.owner_id,
        title=project.title,
        client_name=project.client_name,
        project_context=project.project_context,
        raw_text=project.raw_text,
        offered_budget=project.offered_budget,
        currency=project.currency,
        deadline_days=project.deadline_days,
        experience_tier=project.experience_tier,
        available_hours_per_day=project.available_hours_per_day,
        custom_hourly_rate=project.custom_hourly_rate,
        constraints=project.constraints_json or [],
        exclusions=project.exclusions_json or [],
        brief_summary=project.brief_summary or "",
        responsibilities=project.responsibilities_json or {"client": [], "developer": []},
        acceptance_criteria=project.acceptance_criteria_json or [],
        extraction_source=project.extraction_source,
        extraction_notes=project.extraction_notes,
        baseline_locked=project.baseline_locked,
        created_at=project.created_at,
        updated_at=project.updated_at,
        requirements=[_req_to_out(r) for r in project.requirements],
        baselines=[_baseline_to_out(b) for b in project.baselines],
        scope_changes=[_change_to_out(c) for c in project.scope_changes],
        feasibility=feasibility,
    )


def _create_baseline_snapshot(db: Session, project: Project, notes: str = "") -> ScopeBaseline:
    feasibility = _compute_project_feasibility(project, include_alternatives=False)
    confirmed_included = [r for r in project.requirements if r.included and r.status == "confirmed"]
    if not confirmed_included:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mark at least one included requirement as Confirmed before locking the scope baseline.",
        )

    next_version = (max((b.version for b in project.baselines), default=0)) + 1
    deliverables = [
        {
            "id": r.id,
            "title": r.title,
            "total_hours": round(r.base_hours + r.dep_buffer, 1),
            "dependency_note": r.dependency_note,
        }
        for r in confirmed_included
    ]

    deferred_exclusions = [
        f"Deferred to Phase 2: {r.title}" for r in project.requirements if not r.included
    ]
    unconfirmed_exclusions = [
        f"Excluded (Unconfirmed): {r.title}"
        for r in project.requirements
        if r.included and r.status != "confirmed"
    ]
    full_exclusions = deferred_exclusions + unconfirmed_exclusions + (project.exclusions_json or [])

    baseline = ScopeBaseline(
        project_id=project.id,
        version=next_version,
        deliverables_json=deliverables,
        exclusions_json=full_exclusions,
        min_hours=feasibility["hours"]["min"],
        expected_hours=feasibility["hours"]["expected"],
        max_hours=feasibility["hours"]["max"],
        min_cost=feasibility["cost"]["min"],
        expected_cost=feasibility["cost"]["expected"],
        max_cost=feasibility["cost"]["max"],
        realistic_calendar_days=feasibility["timeline"]["realistic_calendar_days"],
        currency=project.currency,
        notes=notes.strip(),
    )
    project.baseline_locked = True
    db.add(baseline)
    return baseline


def _build_brief_markdown(project: Project) -> str:
    f = _compute_project_feasibility(project, include_alternatives=False)
    curr = project.currency
    confirmed = [r for r in project.requirements if r.included and r.status == "confirmed"]
    unresolved = [r for r in project.requirements if r.status != "confirmed"]
    deferred = [r for r in project.requirements if not r.included and r.status == "confirmed"]
    resp = project.responsibilities_json or {"client": [], "developer": []}

    lines = [
        f"# Project Scope Brief: {project.title}",
        f"**Client:** {project.client_name}",
        f"**Context:** {project.project_context}",
        f"**Status:** {'LOCKED BASELINE' if project.baseline_locked else 'DRAFT EVALUATION'}",
        f"**Estimated Effort:** {f['hours']['min']}–{f['hours']['max']} hrs (Expected: {f['hours']['expected']} hrs)",
        f"**Illustrative Cost Range:** {format_currency(f['cost']['min'], curr)} – {format_currency(f['cost']['max'], curr)} (Client Offered: {format_currency(project.offered_budget, curr)})",
        f"**Estimated Timeline:** ~{f['timeline']['realistic_calendar_days']} calendar days ({f['timeline']['classification']})",
        "",
        "## Overview",
        project.brief_summary or f"Scope evaluation for {project.client_name}.",
        "",
        "## 1. Confirmed v1 Deliverables (In-Scope)",
    ]
    if confirmed:
        for r in confirmed:
            lines.append(f"- [x] **{r.title}** ({r.base_hours:g}h + {r.dep_buffer:g}h dep) — {r.dependency_note}")
    else:
        lines.append("- _No confirmed deliverables selected yet._")

    lines.append("")
    lines.append("## 2. Unresolved Items (Excluded Until Clarified)")
    if unresolved:
        for r in unresolved:
            lines.append(f"- [ ] **{r.title}** [{r.status.upper()}] — {r.clarification_question}")
    else:
        lines.append("- None")

    lines.append("")
    lines.append("## 3. Exclusions & Deferred Scope")
    for r in deferred:
        lines.append(f"- Deferred to Phase 2: {r.title}")
    for ex in project.exclusions_json or []:
        lines.append(f"- {ex}")

    lines.append("")
    lines.append("## 4. Constraints & Dependencies")
    for c in project.constraints_json or ["Standard web responsiveness & browser support"]:
        lines.append(f"- {c}")

    lines.append("")
    lines.append("## 5. Responsibilities")
    lines.append("**Client Responsibilities:**")
    for item in resp.get("client", []):
        lines.append(f"- {item}")
    lines.append("**Developer Responsibilities:**")
    for item in resp.get("developer", []):
        lines.append(f"- {item}")

    lines.append("")
    lines.append("## 6. Acceptance Criteria")
    for ac in project.acceptance_criteria_json or []:
        lines.append(f"- {ac}")

    return "\n".join(lines)


@router.get("", response_model=List[ProjectSummaryOut])
def list_projects(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[ProjectSummaryOut]:
    projects = (
        db.query(Project)
        .filter(Project.owner_id == current_user.id)
        .order_by(Project.updated_at.desc())
        .all()
    )
    summaries: List[ProjectSummaryOut] = []
    for p in projects:
        f = _compute_project_feasibility(p, include_alternatives=False)
        summaries.append(
            ProjectSummaryOut(
                id=p.id,
                title=p.title,
                client_name=p.client_name,
                project_context=p.project_context,
                currency=p.currency,
                offered_budget=p.offered_budget,
                deadline_days=p.deadline_days,
                experience_tier=p.experience_tier,
                baseline_locked=p.baseline_locked,
                extraction_source=p.extraction_source,
                requirement_count=len(p.requirements),
                deal_score=f["deal_score"],
                updated_at=p.updated_at,
            )
        )
    return summaries


@router.post("", response_model=ProjectDetailOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = Project(
        owner_id=current_user.id,
        title=payload.title.strip(),
        client_name=payload.client_name.strip(),
        project_context=payload.project_context.strip() or "Web Application",
        raw_text=payload.raw_text.strip(),
        offered_budget=payload.offered_budget,
        currency=payload.currency,
        deadline_days=payload.deadline_days,
        experience_tier=payload.experience_tier,
        available_hours_per_day=payload.available_hours_per_day,
        custom_hourly_rate=payload.custom_hourly_rate,
        exclusions_json=list(DEFAULT_EXCLUSIONS),
        brief_summary=f"Scope evaluation for {payload.client_name.strip()} ({payload.project_context.strip()}).",
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/from-sample/{sample_key}", response_model=ProjectDetailOut, status_code=status.HTTP_201_CREATED)
def clone_sample_to_workspace(
    sample_key: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    sample = get_sample_by_key(sample_key)
    if not sample:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sample project not found")

    project = Project(
        owner_id=current_user.id,
        title=sample["title"],
        client_name=sample["client_name"],
        project_context=sample["project_context"],
        raw_text=sample["raw_text"],
        offered_budget=sample["offered_budget"],
        currency=sample["currency"],
        deadline_days=sample["deadline_days"],
        experience_tier=sample["experience_tier"],
        available_hours_per_day=sample["available_hours_per_day"],
        constraints_json=list(sample.get("constraints", [])),
        exclusions_json=list(sample.get("exclusions", DEFAULT_EXCLUSIONS)),
        brief_summary=f"Cloned from ScopePilot Demo Sample ({sample['title']}).",
        extraction_source="Demo Sample Baseline (Editable Copy)",
    )
    db.add(project)
    db.flush()

    for idx, req_data in enumerate(sample["requirements"]):
        db.add(
            Requirement(
                project_id=project.id,
                title=req_data["title"],
                description=req_data.get("description", ""),
                category=req_data.get("category", "feature"),
                quote=req_data["quote"],
                quote_verified=bool(req_data.get("quote_verified", False)),
                status=req_data["status"],
                base_hours=req_data["base_hours"],
                dep_buffer=req_data["dep_buffer"],
                included=bool(req_data.get("included", True)),
                dependency_note=req_data["dependency_note"],
                clarification_question=req_data["clarification_question"],
                clarification_priority=req_data.get("clarification_priority", "medium"),
                sort_order=idx,
            )
        )

    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.get("/{project_id}", response_model=ProjectDetailOut)
def get_project(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    return _project_to_detail(project)


@router.patch("/{project_id}", response_model=ProjectDetailOut)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    data = payload.model_dump(exclude_unset=True)
    for key, val in data.items():
        setattr(project, key, val)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    project = get_owned_project(db, project_id, current_user)
    db.delete(project)
    db.commit()


@router.post("/{project_id}/analyze", response_model=ProjectDetailOut)
async def analyze_project_requirements(
    project_id: str,
    payload: AnalyzeRequest = AnalyzeRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    try:
        extraction = await extract_requirements(
            settings=settings,
            client_name=project.client_name,
            project_context=project.project_context,
            raw_text=project.raw_text,
            prefer_live_ai=payload.prefer_live_ai,
        )
    except LLMServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    if payload.replace_existing:
        for existing in list(project.requirements):
            db.delete(existing)
        db.flush()

    start_order = len(project.requirements)
    for idx, item in enumerate(extraction["requirements"]):
        db.add(
            Requirement(
                project_id=project.id,
                title=item["title"],
                description=item.get("description", ""),
                category=item.get("category", "feature"),
                quote=item.get("quote", "Not mentioned in client message"),
                quote_verified=bool(item.get("quote_verified", False)),
                status=item["status"],
                base_hours=float(item["base_hours"]),
                dep_buffer=float(item["dep_buffer"]),
                included=item["status"] != "missing",
                dependency_note=item.get("dependency_note", ""),
                clarification_question=item.get("clarification_question", ""),
                clarification_priority=item.get("clarification_priority", "medium"),
                sort_order=start_order + idx,
            )
        )

    if extraction.get("brief_summary"):
        project.brief_summary = extraction["brief_summary"]
    if extraction.get("constraints"):
        project.constraints_json = extraction["constraints"]
    project.extraction_source = extraction["source"]
    project.extraction_notes = (
        "Heuristic keyword parser used because server LLM_API_KEY is not configured."
        if extraction.get("used_fallback")
        else "Structured extraction via server-side LLM with quote verification."
    )
    project.baseline_locked = False
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/{project_id}/requirements", response_model=ProjectDetailOut, status_code=status.HTTP_201_CREATED)
def add_requirement(
    project_id: str,
    payload: RequirementCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    next_order = max((r.sort_order for r in project.requirements), default=-1) + 1
    req = Requirement(
        project_id=project.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
        quote=payload.quote.strip(),
        quote_verified=False,
        status=payload.status,
        base_hours=payload.base_hours,
        dep_buffer=payload.dep_buffer,
        included=payload.included,
        dependency_note=payload.dependency_note.strip(),
        clarification_question=payload.clarification_question.strip()
        or f"Please confirm exact acceptance criteria for: {payload.title.strip()}",
        clarification_priority=payload.clarification_priority,
        sort_order=next_order,
    )
    db.add(req)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.patch("/{project_id}/requirements/{req_id}", response_model=ProjectDetailOut)
def update_requirement(
    project_id: str,
    req_id: str,
    payload: RequirementUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    req = next((r for r in project.requirements if r.id == req_id), None)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found")

    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(req, k, v)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.delete("/{project_id}/requirements/{req_id}", response_model=ProjectDetailOut)
def delete_requirement(
    project_id: str,
    req_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    req = next((r for r in project.requirements if r.id == req_id), None)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found")
    db.delete(req)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/{project_id}/requirements/{req_id}/answer", response_model=ProjectDetailOut)
def answer_clarification(
    project_id: str,
    req_id: str,
    payload: ClarificationAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    req = next((r for r in project.requirements if r.id == req_id), None)
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requirement not found")

    req.client_answer = payload.client_answer.strip()
    req.answer_applied = True
    if payload.mark_status:
        req.status = payload.mark_status
    if payload.adjusted_base_hours is not None:
        req.base_hours = payload.adjusted_base_hours
    if payload.updated_dependency_note is not None:
        req.dependency_note = payload.updated_dependency_note.strip()
    if payload.include_in_scope is not None:
        req.included = payload.include_in_scope

    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/{project_id}/simulate")
def simulate_project(
    project_id: str,
    payload: SimulationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    project = get_owned_project(db, project_id, current_user)

    budget = payload.offered_budget if payload.offered_budget is not None else project.offered_budget
    deadline = payload.deadline_days if payload.deadline_days is not None else project.deadline_days
    tier = payload.experience_tier if payload.experience_tier is not None else project.experience_tier
    daily_hours = (
        payload.available_hours_per_day
        if payload.available_hours_per_day is not None
        else project.available_hours_per_day
    )
    custom_rate = None if payload.clear_custom_rate else (
        payload.custom_hourly_rate if payload.custom_hourly_rate is not None else project.custom_hourly_rate
    )

    if payload.included_requirement_ids is not None:
        included_set = set(payload.included_requirement_ids)
        sim_reqs = [
            {
                "id": r.id,
                "title": r.title,
                "status": r.status,
                "base_hours": r.base_hours,
                "dep_buffer": r.dep_buffer,
                "included": r.id in included_set,
            }
            for r in project.requirements
        ]
    else:
        sim_reqs = project.requirements

    if payload.persist:
        project.offered_budget = budget
        project.deadline_days = deadline
        project.experience_tier = tier
        project.available_hours_per_day = daily_hours
        project.custom_hourly_rate = custom_rate
        if payload.included_requirement_ids is not None:
            included_set = set(payload.included_requirement_ids)
            for r in project.requirements:
                r.included = r.id in included_set
        db.commit()
        db.refresh(project)
        return {"persisted": True, "project": _project_to_detail(project).model_dump()}

    feasibility = calculate_feasibility(
        requirements=sim_reqs,
        offered_budget=budget,
        currency=project.currency,
        deadline_days=deadline,
        experience_tier=tier,
        available_hours_per_day=daily_hours,
        custom_hourly_rate=custom_rate,
        include_alternatives=True,
    )
    return {"persisted": False, "feasibility": feasibility}


@router.patch("/{project_id}/brief", response_model=ProjectDetailOut)
def update_project_brief(
    project_id: str,
    payload: BriefUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    if payload.brief_summary is not None:
        project.brief_summary = payload.brief_summary.strip()
    if payload.constraints is not None:
        project.constraints_json = [c.strip() for c in payload.constraints if c.strip()]
    if payload.exclusions is not None:
        project.exclusions_json = [e.strip() for e in payload.exclusions if e.strip()]
    if payload.responsibilities is not None:
        project.responsibilities_json = {
            "client": [x.strip() for x in payload.responsibilities.get("client", []) if x.strip()],
            "developer": [x.strip() for x in payload.responsibilities.get("developer", []) if x.strip()],
        }
    if payload.acceptance_criteria is not None:
        project.acceptance_criteria_json = [a.strip() for a in payload.acceptance_criteria if a.strip()]
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.get("/{project_id}/brief/export")
def export_project_brief(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Dict[str, Any]:
    project = get_owned_project(db, project_id, current_user)
    return {
        "filename": f"scopepilot-brief-{project.id[:8]}.md",
        "markdown": _build_brief_markdown(project),
        "json_brief": _project_to_detail(project).model_dump(mode="json"),
    }


@router.post("/{project_id}/lock", response_model=ProjectDetailOut)
def lock_project_baseline(
    project_id: str,
    payload: LockBaselineRequest = LockBaselineRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    _create_baseline_snapshot(db, project, notes=payload.notes)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/{project_id}/scope-changes", response_model=ProjectDetailOut)
async def check_scope_change(
    project_id: str,
    payload: ScopeChangeAnalyzeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    if not project.baseline_locked or not project.baselines:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Lock an approved project brief baseline before running Scope Change Guardian.",
        )

    latest_baseline = project.baselines[-1]
    feasibility = _compute_project_feasibility(project, include_alternatives=False)
    hourly_rate = feasibility["assumptions"]["hourly_rate"]
    daily_hours = feasibility["assumptions"]["available_hours_per_day"]

    try:
        analysis = await analyze_scope_change(
            settings=settings,
            baseline_deliverables=latest_baseline.deliverables_json,
            exclusions=latest_baseline.exclusions_json,
            new_request_text=payload.request_text.strip(),
            hourly_rate=hourly_rate,
            daily_hours=daily_hours,
        )
    except LLMServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    record = ScopeChangeRecord(
        project_id=project.id,
        baseline_id=latest_baseline.id,
        request_text=payload.request_text.strip(),
        classification=analysis["classification"],
        explanation=analysis["explanation"],
        detected_items_json=analysis["detected_items"],
        extra_hours=analysis["extra_hours"],
        extra_min_cost=analysis["extra_min_cost"],
        extra_max_cost=analysis["extra_max_cost"],
        extra_days=analysis["extra_days"],
        suggested_reply=analysis["suggested_reply"],
        analysis_source=analysis["analysis_source"],
        approval_status="pending",
    )
    db.add(record)
    db.commit()
    db.refresh(project)
    return _project_to_detail(project)


@router.post("/{project_id}/scope-changes/{change_id}/decision", response_model=ProjectDetailOut)
def decide_scope_change(
    project_id: str,
    change_id: str,
    payload: ScopeChangeDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ProjectDetailOut:
    project = get_owned_project(db, project_id, current_user)
    record = next((c for c in project.scope_changes if c.id == change_id), None)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scope change record not found")
    if record.approval_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This change request was already marked '{record.approval_status}'.",
        )

    record.approval_status = payload.decision
    record.decision_note = payload.decision_note.strip()
    record.decided_at = datetime.now(timezone.utc)

    # Human approval required before modifying the locked baseline
    if payload.decision == "approved" and record.classification != "Already Included":
        next_order = max((r.sort_order for r in project.requirements), default=-1) + 1
        items = record.detected_items_json or []
        if items and any(float(i.get("extra_hours", 0)) > 0 for i in items):
            for idx, item in enumerate(items):
                hrs = max(1.0, float(item.get("extra_hours", 4.0)))
                db.add(
                    Requirement(
                        project_id=project.id,
                        title=f"[CR] {item.get('feature', 'Approved Change Request')}",
                        description=item.get("rationale", ""),
                        category="feature",
                        quote=f'"{record.request_text[:200]}"',
                        quote_verified=True,
                        status="confirmed",
                        base_hours=round(hrs * 0.8, 1),
                        dep_buffer=round(hrs * 0.2, 1),
                        included=True,
                        dependency_note=f"Approved Change Request: {item.get('rationale', 'Baseline updated')}",
                        clarification_question="Confirmed via Change Request approval.",
                        clarification_priority="low",
                        sort_order=next_order + idx,
                    )
                )
            db.flush()
            db.refresh(project)
            _create_baseline_snapshot(
                db,
                project,
                notes=f"Updated after approving Change Request ({record.classification}). {payload.decision_note}".strip(),
            )
    elif payload.decision == "deferred":
        for item in record.detected_items_json or []:
            feature = item.get("feature")
            if feature:
                project.exclusions_json = (project.exclusions_json or []) + [
                    f"Deferred Phase 2 (Change Request): {feature}"
                ]

    db.commit()
    db.refresh(project)
    return _project_to_detail(project)
