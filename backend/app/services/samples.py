"""Separated realistic sample projects for Demo Mode and judge demo workspace seeding."""

from __future__ import annotations

from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models import Project, Requirement, ScopeBaseline, User
from app.services.feasibility import calculate_feasibility, infer_market_segment
from app.services.market_benchmarks import infer_default_developer_location


RAW_SAMPLES: List[Dict[str, Any]] = [
    {
        "sample_key": "ecommerce",
        "title": "UrbanWeave E-Commerce Storefront",
        "client_name": "Aarav (UrbanWeave Apparel)",
        "project_context": "D2C Apparel E-Commerce Web App",
        "project_category": "ecommerce",
        "raw_text": (
            "Hi! Need a modern, simple e-commerce website for our clothing brand with UPI/card "
            "payments, admin panel, real-time order tracking, and WhatsApp notifications. Budget is ₹45,000 "
            "and we need it live in 10 days. Like the usual."
        ),
        "offered_budget": 45000,
        "currency": "INR",
        "developer_location": "IN",
        "client_location": "IN",
        "market_segment": "domestic",
        "pricing_mode": "multi_role_team",
        "deadline_days": 10,
        "experience_tier": "mid",
        "available_hours_per_day": 6.5,
        "constraints": [
            "Requested launch in 10 calendar days",
            "Stated client budget cap of ₹45,000",
        ],
        "contradictions": [
            {
                "id": "ctr-1",
                "title": "Unspecified Payment Gateway Provider",
                "description": "Client asks for UPI/card payments without naming a gateway (Razorpay/Cashfree/Stripe) or confirming KYC status.",
                "quote_a": '"with UPI/card payments"',
                "quote_b": "No gateway provider named",
                "severity": "high",
                "clarification_question": "Which payment gateway (e.g., Razorpay or Cashfree) will be used and is merchant KYC already approved?",
            },
            {
                "id": "ctr-2",
                "title": "Undefined Real-Time Order Tracking",
                "description": "Requests real-time order tracking without clarifying manual milestone updates vs. live courier webhook sync.",
                "quote_a": '"real-time order tracking"',
                "quote_b": '"simple e-commerce website... Like the usual"',
                "severity": "medium",
                "clarification_question": "Should order tracking use manual admin status steps or live Shiprocket/Delhivery courier API sync?",
            },
        ],
        "exclusions": [
            "Native iOS/Android mobile apps (responsive web storefront only)",
            "Product photography, copywriting, and brand logo creation",
            "Third-party WhatsApp Business API & cloud hosting fees (paid directly by client)",
        ],
        "requirements": [
            {
                "id": "sample-ec-1",
                "req_code": "REQ-01",
                "title": "Storefront UI & Product Catalog",
                "description": "Responsive product listing, category filters, and product detail pages.",
                "category": "deliverable",
                "complexity": "medium",
                "confidence": 0.65,
                "evidence_strength": "moderate",
                "quote": '"modern, simple e-commerce website for our clothing brand"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 20,
                "dep_buffer": 4,
                "dependencies": [],
                "dependency_note": "Apparel catalog needs clarity on size/color variant matrix and initial SKU count.",
                "clarification_question": "How many products/categories will launch initially, and do items require size/color variants?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-ec-2",
                "req_code": "REQ-02",
                "title": "UPI & Card Payment Gateway Integration",
                "description": "Checkout payment flow supporting UPI and debit/credit cards.",
                "category": "integration",
                "complexity": "high",
                "confidence": 0.85,
                "evidence_strength": "strong",
                "quote": '"with UPI/card payments"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 10,
                "dep_buffer": 4,
                "dependencies": ["Storefront UI & Product Catalog"],
                "dependency_note": "Requires Razorpay/Cashfree webhook verification, order state sync, and failure handling.",
                "clarification_question": "Do you already have an approved Razorpay/Stripe merchant account with KYC completed?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-ec-3",
                "req_code": "REQ-03",
                "title": "Admin Dashboard & Inventory Management",
                "description": "Internal dashboard to manage products, stock, and customer orders.",
                "category": "functional",
                "complexity": "high",
                "confidence": 0.6,
                "evidence_strength": "moderate",
                "quote": '"admin panel"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 16,
                "dep_buffer": 4,
                "dependencies": ["Storefront UI & Product Catalog"],
                "dependency_note": "Scope of admin controls (coupons, returns, CSV export, role permissions) is unspecified.",
                "clarification_question": "Which exact actions are required in the admin panel (order status, stock edits, coupons, reports)?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-ec-4",
                "req_code": "REQ-04",
                "title": "Customer Order Tracking Flow",
                "description": "Order status visibility for buyers after checkout.",
                "category": "functional",
                "complexity": "medium",
                "confidence": 0.55,
                "evidence_strength": "moderate",
                "quote": '"real-time order tracking"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 10,
                "dep_buffer": 4,
                "dependencies": ["UPI & Card Payment Gateway Integration", "Admin Dashboard & Inventory Management"],
                "dependency_note": "Unclear whether tracking uses manual admin milestones or live Shiprocket/Delhivery API sync.",
                "clarification_question": "Should order tracking use manual status updates or live courier API integration?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-ec-5",
                "req_code": "REQ-05",
                "title": "Automated WhatsApp Order Notifications",
                "description": "Automated WhatsApp alerts for order confirmation and shipping.",
                "category": "integration",
                "complexity": "medium",
                "confidence": 0.85,
                "evidence_strength": "strong",
                "quote": '"and WhatsApp notifications"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 8,
                "dep_buffer": 4,
                "dependencies": ["UPI & Card Payment Gateway Integration"],
                "dependency_note": "Depends on Meta WhatsApp Cloud API / Interakt template approval before go-live.",
                "clarification_question": "Will the client provide and fund the WhatsApp Business API account?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-ec-6",
                "req_code": "REQ-06",
                "title": "Hosting, Domain, SSL & Legal Policy Pages",
                "description": "Production deployment infrastructure, domain DNS, SSL, and refund/privacy pages.",
                "category": "dependency",
                "complexity": "low",
                "confidence": 0.35,
                "evidence_strength": "none",
                "quote": "Not mentioned in client message",
                "quote_verified": False,
                "status": "missing",
                "base_hours": 6,
                "dep_buffer": 2,
                "dependencies": [],
                "dependency_note": "Payment gateways require live privacy, terms, and refund policy URLs for verification.",
                "clarification_question": "Who provides the domain, cloud hosting account, product images, and legal policy copy?",
                "clarification_priority": "high",
            },
        ],
        "scope_creep_sample": (
            "Hey! Quick thing before we launch—can we also allow local boutiques to register as "
            "sellers on our site and add a loyalty points wallet for repeat buyers? Shouldn't take long right?"
        ),
    },
    {
        "sample_key": "saas",
        "title": "FinPulse B2B SaaS Investor MVP",
        "client_name": "Meera (FinPulse Analytics)",
        "project_context": "B2B Analytics SaaS MVP",
        "project_category": "saas",
        "raw_text": (
            "Looking for a developer to build our B2B SaaS MVP: multi-tenant login, Stripe "
            "subscriptions, CSV data uploader with AI insights dashboard, and team invites. "
            "We have a demo to investors in 12 days! Budget around $2,200."
        ),
        "offered_budget": 2200,
        "currency": "USD",
        "developer_location": "US",
        "client_location": "US",
        "market_segment": "domestic",
        "pricing_mode": "multi_role_team",
        "deadline_days": 12,
        "experience_tier": "senior",
        "available_hours_per_day": 6.5,
        "constraints": [
            "Hard investor demo deadline in 12 calendar days",
            "Budget target around $2,200 USD",
        ],
        "contradictions": [
            {
                "id": "ctr-s1",
                "title": "Admin / AI Dashboard Metrics Unspecified",
                "description": "Requests an AI insights dashboard without defining target KPIs, chart types, or token cost limits.",
                "quote_a": '"with AI insights dashboard"',
                "quote_b": "No KPIs or chart specs listed",
                "severity": "medium",
                "clarification_question": "Which 3–4 KPIs and charts must appear on the dashboard for the investor demo?",
            }
        ],
        "exclusions": [
            "SOC2 compliance certification and enterprise SAML SSO",
            "LLM token usage billing (client API key / usage billed directly)",
        ],
        "requirements": [
            {
                "id": "sample-saas-1",
                "req_code": "REQ-01",
                "title": "Multi-Tenant Auth & Team Invites",
                "description": "Workspace-isolated authentication with email team invitations and roles.",
                "category": "functional",
                "complexity": "high",
                "confidence": 0.9,
                "evidence_strength": "strong",
                "quote": '"multi-tenant login... and team invites"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 18,
                "dep_buffer": 5,
                "dependencies": [],
                "dependency_note": "Requires organization isolation, RBAC (Admin/Member), and secure invite token expiry.",
                "clarification_question": "Do you need Google OAuth in addition to email/password, and which user roles are required?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-saas-2",
                "req_code": "REQ-02",
                "title": "Stripe Subscription Billing & Webhooks",
                "description": "Recurring SaaS subscription checkout, billing portal, and plan gating.",
                "category": "integration",
                "complexity": "high",
                "confidence": 0.9,
                "evidence_strength": "strong",
                "quote": '"Stripe subscriptions"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 14,
                "dep_buffer": 4,
                "dependencies": ["Multi-Tenant Auth & Team Invites"],
                "dependency_note": "Requires webhook signature verification, upgrade/downgrade sync, and feature gating.",
                "clarification_question": "How many pricing plans and is there a free trial period?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-saas-3",
                "req_code": "REQ-03",
                "title": "CSV Uploader & Validation Pipeline",
                "description": "Upload, validate, and store tabular business CSV datasets.",
                "category": "functional",
                "complexity": "medium",
                "confidence": 0.6,
                "evidence_strength": "moderate",
                "quote": '"CSV data uploader"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 12,
                "dep_buffer": 4,
                "dependencies": ["Multi-Tenant Auth & Team Invites"],
                "dependency_note": "Fixed schema vs. arbitrary column mapping significantly changes parser effort.",
                "clarification_question": "Is the CSV column structure fixed or must users map arbitrary columns on upload?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-saas-4",
                "req_code": "REQ-04",
                "title": "AI Insights & Interactive Charts Dashboard",
                "description": "Charts plus AI-generated executive summaries from uploaded CSV data.",
                "category": "feature",
                "complexity": "very_high",
                "confidence": 0.55,
                "evidence_strength": "moderate",
                "quote": '"with AI insights dashboard"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 20,
                "dep_buffer": 6,
                "dependencies": ["CSV Uploader & Validation Pipeline"],
                "dependency_note": "Needs exact chart KPIs, prompt guardrails, and token/file size limits.",
                "clarification_question": "Which 3–4 KPIs/charts are required on the dashboard and what should the AI insight output contain?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-saas-5",
                "req_code": "REQ-05",
                "title": "Data Deletion Controls & Export",
                "description": "Tenant data purge and PDF/CSV summary export.",
                "category": "non_functional",
                "complexity": "low",
                "confidence": 0.35,
                "evidence_strength": "none",
                "quote": "Not mentioned in client message",
                "quote_verified": False,
                "status": "missing",
                "base_hours": 8,
                "dep_buffer": 2,
                "dependencies": ["CSV Uploader & Validation Pipeline"],
                "dependency_note": "B2B financial uploads normally require delete controls and exportable reports.",
                "clarification_question": "Do investors expect downloadable PDF reports or dataset deletion controls in the demo?",
                "clarification_priority": "low",
            },
        ],
        "scope_creep_sample": (
            "Investors loved the mockup! Can we also add a QuickBooks live sync and a custom "
            "white-label domain feature before Friday's pitch?"
        ),
    },
    {
        "sample_key": "healthy",
        "title": "ZenPhysio Clinic Booking Portal",
        "client_name": "Rohan (ZenPhysio Clinic)",
        "project_context": "Clinic Appointment Booking Web App",
        "project_category": "booking_portal",
        "raw_text": (
            "Hi, we need a clean appointment booking website for our 2 physiotherapy clinics. "
            "Features: service list, doctor profiles, slot booking calendar, Razorpay advance "
            "booking fee (₹500), and email confirmation. Content and logo are ready. "
            "Budget ₹1,10,000, timeline 21 days."
        ),
        "offered_budget": 110000,
        "currency": "INR",
        "deadline_days": 21,
        "experience_tier": "mid",
        "available_hours_per_day": 6.5,
        "constraints": [
            "Supports 2 physical clinic branches",
            "Fixed ₹500 advance booking fee via Razorpay",
            "Target delivery within 21 calendar days",
        ],
        "contradictions": [],
        "exclusions": [
            "Native mobile patient apps",
            "Electronic medical records (EMR) or prescription storage",
        ],
        "requirements": [
            {
                "id": "sample-hp-1",
                "req_code": "REQ-01",
                "title": "Clinic Services & Doctor Profiles Pages",
                "description": "Informational service catalog and physiotherapist profile pages.",
                "category": "deliverable",
                "complexity": "low",
                "confidence": 0.92,
                "evidence_strength": "strong",
                "quote": '"service list, doctor profiles... Content and logo are ready"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 10,
                "dep_buffer": 2,
                "dependencies": [],
                "dependency_note": "Content and brand logo already prepared by client.",
                "clarification_question": "Confirm total number of doctor profiles and service categories.",
                "clarification_priority": "low",
            },
            {
                "id": "sample-hp-2",
                "req_code": "REQ-02",
                "title": "Clinic-Wise Slot Booking Calendar",
                "description": "Branch selector and real-time slot availability calendar.",
                "category": "functional",
                "complexity": "high",
                "confidence": 0.9,
                "evidence_strength": "strong",
                "quote": '"slot booking calendar... for our 2 physiotherapy clinics"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 14,
                "dep_buffer": 4,
                "dependencies": ["Clinic Services & Doctor Profiles Pages"],
                "dependency_note": "Requires database concurrency lock to prevent double-booking same slot.",
                "clarification_question": "What are clinic operating hours and slot duration (e.g., 30 or 45 mins)?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-hp-3",
                "req_code": "REQ-03",
                "title": "Razorpay Advance Booking Fee Checkout",
                "description": "₹500 online advance collection prior to confirming appointment.",
                "category": "integration",
                "complexity": "medium",
                "confidence": 0.92,
                "evidence_strength": "strong",
                "quote": '"Razorpay advance booking fee (₹500)"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 8,
                "dep_buffer": 2,
                "dependencies": ["Clinic-Wise Slot Booking Calendar"],
                "dependency_note": "Payment webhook confirmation locks slot reservation.",
                "clarification_question": "What is the refund/reschedule cutoff policy for paid slots?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-hp-4",
                "req_code": "REQ-04",
                "title": "Automated Email Confirmation & Clinic Alert",
                "description": "Transactional email receipt and calendar invite on confirmed booking.",
                "category": "deliverable",
                "complexity": "low",
                "confidence": 0.9,
                "evidence_strength": "strong",
                "quote": '"and email confirmation"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 5,
                "dep_buffer": 1,
                "dependencies": ["Razorpay Advance Booking Fee Checkout"],
                "dependency_note": "Transactional email via Resend/SendGrid with .ics calendar invite.",
                "clarification_question": "Which clinic email addresses should receive new booking alerts?",
                "clarification_priority": "low",
            },
        ],
        "scope_creep_sample": (
            "Can we also build a mobile app on iOS and Android for patients to track daily exercise videos?"
        ),
    },
]


def get_sample_projects() -> List[Dict[str, Any]]:
    enriched: List[Dict[str, Any]] = []
    for sample in RAW_SAMPLES:
        dev_loc = sample.get("developer_location") or infer_default_developer_location(sample["currency"])
        cli_loc = sample.get("client_location") or dev_loc
        mkt_seg = sample.get("market_segment") or infer_market_segment(dev_loc, cli_loc)
        p_mode = sample.get("pricing_mode") or "multi_role_team"
        feasibility = calculate_feasibility(
            requirements=sample["requirements"],
            offered_budget=sample["offered_budget"],
            currency=sample["currency"],
            deadline_days=sample["deadline_days"],
            experience_tier=sample["experience_tier"],
            available_hours_per_day=sample["available_hours_per_day"],
            project_category=sample.get("project_category", "web_app"),
            developer_location=dev_loc,
            client_location=cli_loc,
            market_segment=mkt_seg,
            pricing_mode=p_mode,
        )
        enriched.append(
            {
                **sample,
                "developer_location": dev_loc,
                "client_location": cli_loc,
                "market_segment": mkt_seg,
                "pricing_mode": p_mode,
                "is_sample": True,
                "feasibility": feasibility,
            }
        )
    return enriched


def get_sample_by_key(sample_key: str) -> Dict[str, Any] | None:
    for item in get_sample_projects():
        if item["sample_key"] == sample_key:
            return item
    return None


def seed_demo_projects_for_user(db: Session, user: User) -> None:
    """Ensure the evaluator demo account starts with preloaded realistic projects."""
    existing = db.query(Project).filter(Project.owner_id == user.id).count()
    if existing > 0:
        return

    for sample_key, lock_baseline in (("ecommerce", False), ("healthy", True)):
        sample = get_sample_by_key(sample_key)
        if not sample:
            continue
        project = Project(
            owner_id=user.id,
            title=sample["title"],
            client_name=sample["client_name"],
            project_context=sample["project_context"],
            project_category=sample.get("project_category", "web_app"),
            raw_text=sample["raw_text"],
            offered_budget=sample["offered_budget"],
            currency=sample["currency"],
            developer_location=sample.get("developer_location", "IN"),
            client_location=sample.get("client_location", "IN"),
            market_segment=sample.get("market_segment", "domestic"),
            pricing_mode=sample.get("pricing_mode", "multi_role_team"),
            deadline_days=sample["deadline_days"],
            experience_tier=sample["experience_tier"],
            available_hours_per_day=sample["available_hours_per_day"],
            constraints_json=list(sample.get("constraints", [])),
            contradictions_json=list(sample.get("contradictions", [])),
            exclusions_json=list(sample.get("exclusions", [])),
            brief_summary=f"Preloaded demo evaluation for {sample['client_name']}.",
            extraction_source="Demo Workspace Preloaded Sample",
            baseline_locked=lock_baseline,
        )
        db.add(project)
        db.flush()

        created_reqs: List[Requirement] = []
        for idx, r in enumerate(sample["requirements"]):
            req = Requirement(
                project_id=project.id,
                req_code=r.get("req_code", f"REQ-{idx+1:02d}"),
                title=r["title"],
                description=r.get("description", ""),
                category=r.get("category", "functional"),
                quote=r["quote"],
                quote_verified=bool(r.get("quote_verified", False)),
                status=r["status"],
                complexity=r.get("complexity", "medium"),
                confidence=float(r.get("confidence", 0.7)),
                evidence_strength=r.get("evidence_strength", "moderate"),
                base_hours=float(r["base_hours"]),
                dep_buffer=float(r["dep_buffer"]),
                dependencies_json=list(r.get("dependencies", [])),
                included=bool(r.get("included", True)),
                dependency_note=r["dependency_note"],
                clarification_question=r["clarification_question"],
                clarification_priority=r.get("clarification_priority", "medium"),
                sort_order=idx,
            )
            db.add(req)
            created_reqs.append(req)
        db.flush()

        if lock_baseline:
            f = calculate_feasibility(
                requirements=created_reqs,
                offered_budget=project.offered_budget,
                currency=project.currency,
                deadline_days=project.deadline_days,
                experience_tier=project.experience_tier,
                available_hours_per_day=project.available_hours_per_day,
                project_category=project.project_category,
                developer_location=project.developer_location,
                client_location=project.client_location,
                market_segment=project.market_segment,
                pricing_mode=project.pricing_mode,
                include_alternatives=False,
            )
            db.add(
                ScopeBaseline(
                    project_id=project.id,
                    version=1,
                    requirements_json=[
                        {
                            "id": r.id,
                            "req_code": r.req_code,
                            "title": r.title,
                            "status": r.status,
                            "base_hours": r.base_hours,
                            "dep_buffer": r.dep_buffer,
                        }
                        for r in created_reqs
                    ],
                    deliverables_json=[
                        {
                            "id": r.id,
                            "req_code": r.req_code,
                            "title": r.title,
                            "total_hours": round(r.base_hours + r.dep_buffer, 1),
                            "dependency_note": r.dependency_note,
                        }
                        for r in created_reqs
                    ],
                    exclusions_json=list(project.exclusions_json),
                    assumptions_json=f["assumptions"],
                    dependencies_json=list(project.constraints_json),
                    acceptance_criteria_json=list(project.acceptance_criteria_json),
                    revision_limit=project.revision_limit,
                    offered_budget=project.offered_budget,
                    requested_deadline_days=project.deadline_days,
                    realistic_working_days=f["timeline"]["total_working_days"],
                    min_hours=f["hours"]["min"],
                    expected_hours=f["hours"]["expected"],
                    max_hours=f["hours"]["max"],
                    min_cost=f["cost"]["min"],
                    expected_cost=f["cost"]["expected"],
                    max_cost=f["cost"]["max"],
                    realistic_calendar_days=f["timeline"]["realistic_calendar_days"],
                    currency=project.currency,
                    notes="Preloaded locked baseline v1 for Scope Monitor demonstration",
                )
            )

    db.commit()
