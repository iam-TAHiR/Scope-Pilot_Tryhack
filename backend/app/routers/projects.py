"""Project workspace, evidence-grounded extraction, clarification, simulator, brief, and scope guardian routes."""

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
from app.services.feasibility import (
    COMPLEXITY_MULTIPLIERS,
    calculate_feasibility,
    calculate_scope_change_impact,
    format_currency,
    infer_market_segment,
)
from app.services.market_benchmarks import infer_default_developer_location
from app.services.llm_service import LLMServiceError, analyze_scope_change, extract_requirements
from app.services.samples import get_sample_by_key

router = APIRouter(prefix="/api/projects", tags=["projects"])

DEFAULT_EXCLUSIONS = [
    "Custom native iOS/Android mobile apps unless explicitly listed in Confirmed Deliverables",
    "Commercial copywriting, brand logo design, or stock/product photography",
    "Third-party SaaS, API messaging, and cloud hosting fees (billed directly to client)",
    "Post-launch feature additions beyond agreed rounds of minor UI revisions",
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
        project_category=project.project_category,
        developer_location=getattr(project, "developer_location", None),
        client_location=getattr(project, "client_location", None),
        market_segment=getattr(project, "market_segment", None),
        pricing_mode=getattr(project, "pricing_mode", "multi_role_team") or "multi_role_team",
        revision_buffer_pct=project.revision_buffer_pct,
        contingency_buffer_pct=project.contingency_buffer_pct,
        include_alternatives=include_alternatives,
    )


def _req_to_out(req: Requirement) -> RequirementOut:
    return RequirementOut(
        id=req.id,
        project_id=req.project_id,
        req_code=req.req_code or "REQ-01",
        title=req.title,
        description=req.description,
        category=req.category,
        quote=req.quote,
        quote_verified=req.quote_verified,
        status=req.status,
        complexity=req.complexity or "medium",
        confidence=float(req.confidence if req.confidence is not None else 0.6),
        evidence_strength=req.evidence_strength or "moderate",
        base_hours=req.base_hours,
        dep_buffer=req.dep_buffer,
        effort_breakdown=req.effort_breakdown_json or {},
        dependencies=req.dependencies_json or [],
        history=req.history_json or [],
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
        requirements_json=b.requirements_json or [],
        deliverables_json=b.deliverables_json or [],
        exclusions_json=b.exclusions_json or [],
        assumptions_json=b.assumptions_json or {},
        dependencies_json=b.dependencies_json or [],
        acceptance_criteria_json=b.acceptance_criteria_json or [],
        revision_limit=int(b.revision_limit if b.revision_limit is not None else 2),
        offered_budget=float(b.offered_budget or 0.0),
        requested_deadline_days=int(b.requested_deadline_days or 14),
        realistic_working_days=int(b.realistic_working_days or 0),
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
        baseline_version=int(c.baseline_version or 1),
        resulting_baseline_version=c.resulting_baseline_version,
        request_text=c.request_text,
        classification=c.classification,
        related_baseline_requirement=c.related_baseline_requirement or "",
        explanation=c.explanation,
        supporting_evidence=c.supporting_evidence or "",
        uncertainty=c.uncertainty or "",
        detected_items_json=c.detected_items_json or [],
        extra_hours=c.extra_hours,
        extra_min_cost=c.extra_min_cost,
        extra_max_cost=c.extra_max_cost,
        extra_days=c.extra_days,
        revised_total_hours=float(c.revised_total_hours or 0.0),
        revised_min_cost=float(c.revised_min_cost or 0.0),
        revised_max_cost=float(c.revised_max_cost or 0.0),
        revised_working_days=int(c.revised_working_days or 0),
        revised_calendar_days=int(c.revised_calendar_days or 0),
        suggested_reply=c.suggested_reply,
        revised_proposal_text=c.revised_proposal_text or "",
        clarification_request_text=c.clarification_request_text,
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
        project_category=project.project_category or "web_app",
        raw_text=project.raw_text,
        offered_budget=project.offered_budget,
        currency=project.currency,
        developer_location=getattr(project, "developer_location", "IN") or "IN",
        client_location=getattr(project, "client_location", "IN") or "IN",
        market_segment=getattr(project, "market_segment", "domestic") or "domestic",
        pricing_mode=getattr(project, "pricing_mode", "multi_role_team") or "multi_role_team",
        deadline_days=project.deadline_days,
        experience_tier=project.experience_tier,
        available_hours_per_day=project.available_hours_per_day,
        custom_hourly_rate=project.custom_hourly_rate,
        revision_limit=int(project.revision_limit if project.revision_limit is not None else 2),
        revision_buffer_pct=float(project.revision_buffer_pct if project.revision_buffer_pct is not None else 10.0),
        contingency_buffer_pct=float(project.contingency_buffer_pct if project.contingency_buffer_pct is not None else 0.0),
        constraints=project.constraints_json or [],
        contradictions=project.contradictions_json or [],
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
    requirements_snapshot = [
        {
            "id": r.id,
            "req_code": r.req_code,
            "title": r.title,
            "category": r.category,
            "quote": r.quote,
            "status": r.status,
            "complexity": r.complexity,
            "base_hours": r.base_hours,
            "dep_buffer": r.dep_buffer,
            "dependencies": r.dependencies_json or [],
        }
        for r in confirmed_included
    ]
    deliverables = [
        {
            "id": r.id,
            "req_code": r.req_code,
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

    all_dependencies = list(project.constraints_json or [])
    for r in confirmed_included:
        for d in (r.dependencies_json or []):
            if d not in all_dependencies:
                all_dependencies.append(d)

    baseline = ScopeBaseline(
        project_id=project.id,
        version=next_version,
        requirements_json=requirements_snapshot,
        deliverables_json=deliverables,
        exclusions_json=full_exclusions,
        assumptions_json=feasibility["assumptions"],
        dependencies_json=all_dependencies,
        acceptance_criteria_json=list(project.acceptance_criteria_json or []),
        revision_limit=int(project.revision_limit if project.revision_limit is not None else 2),
        offered_budget=project.offered_budget,
        requested_deadline_days=project.deadline_days,
        realistic_working_days=feasibility["timeline"]["total_working_days"],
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
        f"**Category / Context:** {f['project_category_label']} — {project.project_context}",
        f"**Status:** {'LOCKED BASELINE' if project.baseline_locked else 'DRAFT EVALUATION'}",
        f"**Estimated Effort:** {f['hours']['min']}–{f['hours']['max']} hrs (Expected: {f['hours']['expected']} hrs)",
        f"**Suggested Quotation Range:** {format_currency(f['cost']['min'], curr)} – {format_currency(f['cost']['max'], curr)} (Client Offered: {format_currency(project.offered_budget, curr)})",
        f"**Estimated Delivery:** ~{f['timeline']['total_working_days']} working days (~{f['timeline']['realistic_calendar_days']} calendar days, {f['timeline']['classification']})",
        f"**Included Revision Rounds:** Up to {project.revision_limit} consolidated rounds",
        "",
        "## Overview",
        project.brief_summary or f"Scope evaluation for {project.client_name}.",
        "",
        "## 1. Confirmed v1 Deliverables (In-Scope)",
    ]
    if confirmed:
        for r in confirmed:
            lines.append(f"- [x] **{r.req_code} {r.title}** ({r.base_hours:g}h + {r.dep_buffer:g}h integration) — {r.dependency_note}")
    else:
        lines.append("- _No confirmed deliverables selected yet._")

    lines.append("")
    lines.append("## 2. Unresolved Items (Excluded Until Clarified)")
    if unresolved:
        for r in unresolved:
            lines.append(f"- [ ] **{r.req_code} {r.title}** [{r.status.upper()}] — {r.clarification_question}")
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

    mp = f.get("market_profile", {})
    bench = f.get("benchmark", {})
    lines.append("")
    lines.append("## 7. Market Pricing, FX & Benchmark Provenance")
    lines.append(
        f"- **Selected Market:** {mp.get('developer_location_label', 'India')} Developer "
        f"({mp.get('market_segment_label', 'Domestic')}) -> Client: {mp.get('client_location_label', 'India')}"
    )
    lines.append(
        f"- **Pricing Mode & Experience:** {mp.get('pricing_mode_label', 'Multi-Role Development Team')} "
        f"| {f['assumptions'].get('tier_label', project.experience_tier)}"
    )
    lines.append(
        f"- **Base Hourly Rate Range:** {format_currency(f['assumptions'].get('base_low_rate', f['assumptions']['hourly_rate']), curr)}–"
        f"{format_currency(f['assumptions'].get('base_high_rate', f['assumptions']['hourly_rate']), curr)}/hr "
        f"(Median {format_currency(f['assumptions']['hourly_rate'], curr)}/hr; Effective Blended {format_currency(f['assumptions']['effective_blended_rate'], curr)}/hr)"
    )
    if mp.get("billing_fx_applied"):
        lines.append(
            f"- **Static Billing Currency FX:** Underlying rates resolved in {mp.get('native_currency')} and translated to {curr} "
            f"using static reference FX {mp.get('fx_rate')} (updated {mp.get('billing_fx_updated_date', '2026-12-19')}; NOT a live market exchange rate)."
        )
    else:
        lines.append(
            f"- **Billing Currency Alignment:** Native market currency ({mp.get('native_currency', curr)}) matches billing currency ({curr}) with zero FX distortion."
        )
    lines.append(
        f"- **Primary Benchmark Source:** {mp.get('primary_source_name', bench.get('source', 'Configurable Benchmark'))} "
        f"(Published: {mp.get('primary_publication_date', '')} | Last Verified: {mp.get('last_verified_date', '')})"
    )
    if mp.get("parity_note"):
        lines.append(f"- **Market Segment Note:** {mp.get('parity_note')}")
    lines.append(f"- **Disclaimer:** {mp.get('salary_disclaimer', bench.get('salary_disclaimer', ''))}")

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
                project_category=p.project_category or "web_app",
                currency=p.currency,
                developer_location=getattr(p, "developer_location", "IN") or "IN",
                client_location=getattr(p, "client_location", "IN") or "IN",
                market_segment=getattr(p, "market_segment", "domestic") or "domestic",
                pricing_mode=getattr(p, "pricing_mode", "multi_role_team") or "multi_role_team",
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
    dev_loc = payload.developer_location or infer_default_developer_location(payload.currency)
    cli_loc = payload.client_location or dev_loc
    mkt_seg = payload.market_segment or infer_market_segment(dev_loc, cli_loc)
    project = Project(
        owner_id=current_user.id,
        title=payload.title.strip(),
        client_name=payload.client_name.strip(),
        project_context=payload.project_context.strip() or "Web Application",
        project_category=payload.project_category,
        raw_text=payload.raw_text.strip(),
        offered_budget=payload.offered_budget,
        currency=payload.currency,
        developer_location=dev_loc,
        client_location=cli_loc,
        market_segment=mkt_seg,
        pricing_mode=payload.pricing_mode or "multi_role_team",
        deadline_days=payload.deadline_days,
        experience_tier=payload.experience_tier,
        available_hours_per_day=payload.available_hours_per_day,
        custom_hourly_rate=payload.custom_hourly_rate,
        revision_limit=payload.revision_limit,
        revision_buffer_pct=payload.revision_buffer_pct,
        contingency_buffer_pct=payload.contingency_buffer_pct,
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

    dev_loc = sample.get("developer_location") or infer_default_developer_location(sample["currency"])
    cli_loc = sample.get("client_location") or dev_loc
    mkt_seg = sample.get("market_segment") or infer_market_segment(dev_loc, cli_loc)
    project = Project(
        owner_id=current_user.id,
        title=sample["title"],
        client_name=sample["client_name"],
        project_context=sample["project_context"],
        project_category=sample.get("project_category", "web_app"),
        raw_text=sample["raw_text"],
        offered_budget=sample["offered_budget"],
        currency=sample["currency"],
        developer_location=dev_loc,
        client_location=cli_loc,
        market_segment=mkt_seg,
        pricing_mode=sample.get("pricing_mode", "multi_role_team"),
        deadline_days=sample["deadline_days"],
        experience_tier=sample["experience_tier"],
        available_hours_per_day=sample["available_hours_per_day"],
        constraints_json=list(sample.get("constraints", [])),
        contradictions_json=list(sample.get("contradictions", [])),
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
                req_code=req_data.get("req_code", f"REQ-{idx+1:02d}"),
                title=req_data["title"],
                description=req_data.get("description", ""),
                category=req_data.get("category", "functional"),
                quote=req_data["quote"],
                quote_verified=bool(req_data.get("quote_verified", False)),
                status=req_data["status"],
                complexity=req_data.get("complexity", "medium"),
                confidence=float(req_data.get("confidence", 0.7)),
                evidence_strength=req_data.get("evidence_strength", "moderate"),
                base_hours=req_data["base_hours"],
                dep_buffer=req_data["dep_buffer"],
                dependencies_json=list(req_data.get("dependencies", [])),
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
    if ("developer_location" in data or "client_location" in data) and "market_segment" not in data:
        project.market_segment = infer_market_segment(project.developer_location, project.client_location)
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

    now_iso = datetime.now(timezone.utc).isoformat()
    start_order = len(project.requirements)
    for idx, item in enumerate(extraction["requirements"]):
        db.add(
            Requirement(
                project_id=project.id,
                req_code=item.get("req_code", f"REQ-{start_order + idx + 1:02d}"),
                title=item["title"],
                description=item.get("description", ""),
                category=item.get("category", "functional"),
                quote=item.get("quote", "Not mentioned in client message"),
                quote_verified=bool(item.get("quote_verified", False)),
                status=item["status"],
                complexity=item.get("complexity", "medium"),
                confidence=float(item.get("confidence", 0.6)),
                evidence_strength=item.get("evidence_strength", "moderate"),
                base_hours=float(item["base_hours"]),
                dep_buffer=float(item["dep_buffer"]),
                effort_breakdown_json=item.get("effort_breakdown", {}),
                dependencies_json=item.get("dependencies", []),
                history_json=[
                    {
                        "timestamp": now_iso,
                        "event": "extracted",
                        "status": item["status"],
                        "base_hours": float(item["base_hours"]),
                        "evidence": item.get("quote", ""),
                    }
                ],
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
    project.contradictions_json = extraction.get("contradictions", [])
    if extraction.get("client_responsibilities") or extraction.get("developer_responsibilities"):
        existing_resp = project.responsibilities_json or {"client": [], "developer": []}
        project.responsibilities_json = {
            "client": extraction.get("client_responsibilities") or existing_resp.get("client", []),
            "developer": extraction.get("developer_responsibilities") or existing_resp.get("developer", []),
        }
    if extraction.get("acceptance_criteria"):
        project.acceptance_criteria_json = extraction["acceptance_criteria"]

    project.extraction_source = extraction["source"]
    project.extraction_notes = (
        "Heuristic keyword parser used because server LLM_API_KEY is not configured."
        if extraction.get("used_fallback")
        else "Structured extraction via server-side LLM with strict quote verification."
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
        req_code=f"REQ-{next_order + 1:02d}",
        title=payload.title.strip(),
        description=payload.description.strip(),
        category=payload.category,
        quote=payload.quote.strip(),
        quote_verified=False,
        status=payload.status,
        complexity=payload.complexity,
        confidence=0.8 if payload.status == "confirmed" else 0.5,
        evidence_strength="moderate",
        base_hours=payload.base_hours,
        dep_buffer=payload.dep_buffer,
        effort_breakdown_json=payload.effort_breakdown or {},
        dependencies_json=payload.dependencies,
        history_json=[
            {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "event": "added_manually",
                "status": payload.status,
                "base_hours": payload.base_hours,
                "evidence": payload.quote.strip(),
            }
        ],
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

    prev_status = req.status
    prev_hours = req.base_hours
    updates = payload.model_dump(exclude_unset=True)

    # Map schema fields to JSON column names
    if "effort_breakdown" in updates:
        req.effort_breakdown_json = updates.pop("effort_breakdown") or {}
    if "dependencies" in updates:
        req.dependencies_json = updates.pop("dependencies") or []

    for k, v in updates.items():
        setattr(req, k, v)

    if req.status != prev_status or req.base_hours != prev_hours:
        history = list(req.history_json or [])
        history.append(
            {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "event": "manual_review",
                "previous_status": prev_status,
                "new_status": req.status,
                "previous_hours": prev_hours,
                "new_hours": req.base_hours,
                "evidence": "Updated manually during scope review",
            }
        )
        req.history_json = history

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

    prev_status = req.status
    prev_hours = req.base_hours

    req.client_answer = payload.client_answer.strip()
    req.answer_applied = True
    if payload.mark_status:
        req.status = payload.mark_status
    if payload.adjusted_base_hours is not None:
        req.base_hours = payload.adjusted_base_hours
    if payload.adjusted_complexity is not None:
        req.complexity = payload.adjusted_complexity
    if payload.updated_dependency_note is not None:
        req.dependency_note = payload.updated_dependency_note.strip()
    if payload.include_in_scope is not None:
        req.included = payload.include_in_scope

    if req.status == "confirmed":
        req.evidence_strength = "strong"
        req.confidence = 0.95

    history = list(req.history_json or [])
    history.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event": "clarification_answered",
            "previous_status": prev_status,
            "new_status": req.status,
            "previous_hours": prev_hours,
            "new_hours": req.base_hours,
            "evidence": req.client_answer,
            "original_quote_preserved": req.quote,
        }
    )
    req.history_json = history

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
    original_feasibility = _compute_project_feasibility(project, include_alternatives=False)

    budget = payload.offered_budget if payload.offered_budget is not None else project.offered_budget
    curr = payload.currency if payload.currency is not None else project.currency
    dev_loc = payload.developer_location if payload.developer_location is not None else getattr(project, "developer_location", "IN")
    cli_loc = payload.client_location if payload.client_location is not None else getattr(project, "client_location", dev_loc)
    mkt_seg = payload.market_segment if payload.market_segment is not None else (
        infer_market_segment(dev_loc, cli_loc)
        if (payload.developer_location is not None or payload.client_location is not None)
        else getattr(project, "market_segment", infer_market_segment(dev_loc, cli_loc))
    )
    p_mode = payload.pricing_mode if payload.pricing_mode is not None else getattr(project, "pricing_mode", "multi_role_team")
    deadline = payload.deadline_days if payload.deadline_days is not None else project.deadline_days
    tier = payload.experience_tier if payload.experience_tier is not None else project.experience_tier
    category = payload.project_category if payload.project_category is not None else project.project_category
    daily_hours = (
        payload.available_hours_per_day
        if payload.available_hours_per_day is not None
        else project.available_hours_per_day
    )
    custom_rate = None if payload.clear_custom_rate else (
        payload.custom_hourly_rate if payload.custom_hourly_rate is not None else project.custom_hourly_rate
    )
    rev_pct = (
        payload.revision_buffer_pct
        if payload.revision_buffer_pct is not None
        else project.revision_buffer_pct
    )
    cont_pct = (
        payload.contingency_buffer_pct
        if payload.contingency_buffer_pct is not None
        else project.contingency_buffer_pct
    )

    override_map = {ov.id: ov for ov in (payload.feature_overrides or [])}
    included_set = set(payload.included_requirement_ids) if payload.included_requirement_ids is not None else None

    sim_reqs: List[Dict[str, Any]] = []
    for r in project.requirements:
        ov = override_map.get(r.id)
        item_included = r.id in included_set if included_set is not None else r.included
        item_comp = r.complexity or "medium"
        item_hours = r.base_hours
        comp_mult_factor = 1.0
        if ov:
            if ov.included is not None:
                item_included = ov.included
            if ov.base_hours is not None:
                item_hours = ov.base_hours
            if ov.complexity is not None and ov.complexity != item_comp:
                orig_f = COMPLEXITY_MULTIPLIERS.get(item_comp, 1.0)
                new_f = COMPLEXITY_MULTIPLIERS.get(ov.complexity, 1.0)
                comp_mult_factor = round(new_f / orig_f, 3)
                item_comp = ov.complexity
        sim_reqs.append(
            {
                "id": r.id,
                "req_code": r.req_code,
                "title": r.title,
                "status": r.status,
                "complexity": item_comp,
                "base_hours": item_hours,
                "dep_buffer": r.dep_buffer,
                "included": item_included,
                "_sim_complexity_multiplier": comp_mult_factor,
            }
        )

    for idx, temp in enumerate(payload.added_features or []):
        sim_reqs.append(
            {
                "id": f"sim-added-{idx+1}",
                "req_code": f"NEW-{idx+1:02d}",
                "title": temp.title,
                "status": temp.status,
                "complexity": temp.complexity,
                "base_hours": temp.base_hours,
                "dep_buffer": temp.dep_buffer,
                "included": True,
                "_sim_complexity_multiplier": 1.0,
            }
        )

    if payload.persist:
        project.offered_budget = budget
        project.currency = curr
        project.developer_location = dev_loc
        project.client_location = cli_loc
        project.market_segment = mkt_seg
        project.pricing_mode = p_mode
        project.deadline_days = deadline
        project.experience_tier = tier
        project.project_category = category
        project.available_hours_per_day = daily_hours
        project.custom_hourly_rate = custom_rate
        project.revision_buffer_pct = rev_pct
        project.contingency_buffer_pct = cont_pct

        for r in project.requirements:
            if included_set is not None:
                r.included = r.id in included_set
            ov = override_map.get(r.id)
            if ov:
                if ov.included is not None:
                    r.included = ov.included
                if ov.base_hours is not None:
                    r.base_hours = ov.base_hours
                if ov.complexity is not None and ov.complexity != (r.complexity or "medium"):
                    orig_f = COMPLEXITY_MULTIPLIERS.get(r.complexity or "medium", 1.0)
                    new_f = COMPLEXITY_MULTIPLIERS.get(ov.complexity, 1.0)
                    if ov.base_hours is None:
                        r.base_hours = max(1.0, round(r.base_hours * (new_f / orig_f), 1))
                    r.complexity = ov.complexity

        next_order = max((r.sort_order for r in project.requirements), default=-1) + 1
        for idx, temp in enumerate(payload.added_features or []):
            db.add(
                Requirement(
                    project_id=project.id,
                    req_code=f"REQ-{next_order + idx + 1:02d}",
                    title=temp.title.strip(),
                    description="Added via Project Reality Simulator",
                    category="feature",
                    quote='"Added in Reality Simulator"',
                    quote_verified=False,
                    status=temp.status,
                    complexity=temp.complexity,
                    confidence=0.8 if temp.status == "confirmed" else 0.5,
                    evidence_strength="moderate",
                    base_hours=temp.base_hours,
                    dep_buffer=temp.dep_buffer,
                    included=True,
                    dependency_note="Added during scope trade-off simulation",
                    clarification_question=f"Please confirm acceptance criteria for: {temp.title.strip()}",
                    clarification_priority="medium",
                    sort_order=next_order + idx,
                )
            )

        db.commit()
        db.refresh(project)
        detail = _project_to_detail(project).model_dump()
        return {
            "persisted": True,
            "original_feasibility": original_feasibility,
            "feasibility": detail["feasibility"],
            "project": detail,
        }

    feasibility = calculate_feasibility(
        requirements=sim_reqs,
        offered_budget=budget,
        currency=curr,
        deadline_days=deadline,
        experience_tier=tier,
        available_hours_per_day=daily_hours,
        custom_hourly_rate=custom_rate,
        project_category=category,
        developer_location=dev_loc,
        client_location=cli_loc,
        market_segment=mkt_seg,
        pricing_mode=p_mode,
        revision_buffer_pct=rev_pct,
        contingency_buffer_pct=cont_pct,
        include_alternatives=True,
    )
    deltas = {
        "hours_delta": feasibility["hours"]["expected"] - original_feasibility["hours"]["expected"],
        "min_cost_delta": feasibility["cost"]["min"] - original_feasibility["cost"]["min"],
        "max_cost_delta": feasibility["cost"]["max"] - original_feasibility["cost"]["max"],
        "working_days_delta": feasibility["timeline"]["total_working_days"] - original_feasibility["timeline"]["total_working_days"],
        "calendar_days_delta": feasibility["timeline"]["realistic_calendar_days"] - original_feasibility["timeline"]["realistic_calendar_days"],
        "deal_score_delta": feasibility["deal_score"] - original_feasibility["deal_score"],
    }
    return {
        "persisted": False,
        "original_feasibility": original_feasibility,
        "feasibility": feasibility,
        "deltas": deltas,
    }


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
    if payload.revision_limit is not None:
        project.revision_limit = payload.revision_limit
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
            detail="Lock an approved project brief baseline before evaluating scope changes.",
        )

    latest_baseline = project.baselines[-1]
    feasibility = _compute_project_feasibility(project, include_alternatives=False)
    hourly_rate = feasibility["assumptions"]["hourly_rate"]
    daily_hours = feasibility["assumptions"]["available_hours_per_day"]
    speed_factor = feasibility["assumptions"]["speed_factor"]

    try:
        analysis = await analyze_scope_change(
            settings=settings,
            baseline_deliverables=latest_baseline.deliverables_json,
            exclusions=latest_baseline.exclusions_json,
            new_request_text=payload.request_text.strip(),
        )
    except LLMServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    # Use the shared deterministic estimation engine for all financial & timeline impact calculations
    impact = calculate_scope_change_impact(
        baseline_min_hours=latest_baseline.min_hours,
        baseline_expected_hours=latest_baseline.expected_hours,
        baseline_max_hours=latest_baseline.max_hours,
        baseline_min_cost=latest_baseline.min_cost,
        baseline_expected_cost=latest_baseline.expected_cost,
        baseline_max_cost=latest_baseline.max_cost,
        baseline_working_days=latest_baseline.realistic_working_days or feasibility["timeline"]["total_working_days"],
        baseline_calendar_days=latest_baseline.realistic_calendar_days,
        raw_extra_dev_hours=float(analysis["extra_hours"]),
        classification=analysis["classification"],
        hourly_rate=hourly_rate,
        daily_hours=daily_hours,
        speed_factor=speed_factor,
        revision_buffer_pct=project.revision_buffer_pct,
        currency=latest_baseline.currency,
        baseline_version=latest_baseline.version,
        request_text=payload.request_text.strip(),
    )

    record = ScopeChangeRecord(
        project_id=project.id,
        baseline_id=latest_baseline.id,
        baseline_version=latest_baseline.version,
        request_text=payload.request_text.strip(),
        classification=analysis["classification"],
        related_baseline_requirement=analysis.get("related_baseline_requirement", ""),
        explanation=analysis["explanation"],
        supporting_evidence=analysis.get("supporting_evidence", ""),
        uncertainty=analysis.get("uncertainty", ""),
        detected_items_json=analysis["detected_items"],
        extra_hours=impact["extra_hours"],
        extra_min_cost=impact["extra_min_cost"],
        extra_max_cost=impact["extra_max_cost"],
        extra_days=impact["extra_days"],
        revised_total_hours=impact["revised_total_hours"],
        revised_min_cost=impact["revised_min_cost"],
        revised_max_cost=impact["revised_max_cost"],
        revised_working_days=impact["revised_working_days"],
        revised_calendar_days=impact["revised_calendar_days"],
        suggested_reply=analysis["suggested_reply"],
        revised_proposal_text=impact["revised_proposal_text"],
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
    if record.approval_status not in ("pending", "clarification_requested"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This change request was already finalized as '{record.approval_status}'.",
        )

    record.approval_status = payload.decision
    record.decision_note = payload.decision_note.strip()
    record.decided_at = datetime.now(timezone.utc)
    if payload.decision == "clarification_requested":
        record.clarification_request_text = (
            (payload.clarification_question or "").strip()
            or f"Before estimating or accepting '{record.request_text[:120]}', could you clarify exact acceptance criteria and priority?"
        )

    # Explicit human approval is required before changing the locked baseline
    if payload.decision == "approved" and record.classification != "Already Included":
        next_order = max((r.sort_order for r in project.requirements), default=-1) + 1
        items = record.detected_items_json or []
        if items and any(float(i.get("extra_hours", 0)) > 0 for i in items):
            for idx, item in enumerate(items):
                hrs = max(1.0, float(item.get("extra_hours", 4.0)))
                db.add(
                    Requirement(
                        project_id=project.id,
                        req_code=f"CR-{next_order + idx + 1:02d}",
                        title=f"[CR] {item.get('feature', 'Approved Change Request')}",
                        description=item.get("rationale", ""),
                        category="feature",
                        quote=f'"{record.request_text[:200]}"',
                        quote_verified=True,
                        status="confirmed",
                        complexity=item.get("complexity", "medium"),
                        confidence=0.95,
                        evidence_strength="strong",
                        base_hours=round(hrs * 0.85, 1),
                        dep_buffer=round(hrs * 0.15, 1),
                        included=True,
                        dependency_note=f"Approved Change Request: {item.get('rationale', 'Baseline updated')}",
                        clarification_question="Confirmed via Change Request approval.",
                        clarification_priority="low",
                        sort_order=next_order + idx,
                    )
                )
            db.flush()
            db.refresh(project)
            new_baseline = _create_baseline_snapshot(
                db,
                project,
                notes=f"Updated after approving Change Request ({record.classification}). {payload.decision_note}".strip(),
            )
            record.resulting_baseline_version = new_baseline.version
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
