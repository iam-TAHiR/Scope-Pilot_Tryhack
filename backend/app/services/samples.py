"""Separated realistic sample projects for Demo Mode (never mixed into user DB tables)."""

from __future__ import annotations

from typing import Any, Dict, List

from app.services.feasibility import calculate_feasibility


RAW_SAMPLES: List[Dict[str, Any]] = [
    {
        "sample_key": "ecommerce",
        "title": "UrbanWeave E-Commerce Storefront",
        "client_name": "Aarav (UrbanWeave Apparel)",
        "project_context": "D2C Apparel E-Commerce Web App",
        "raw_text": (
            "Hi! Need a modern, simple e-commerce website for our clothing brand with UPI/card "
            "payments, admin panel, order tracking, and WhatsApp notifications. Budget is ₹45,000 "
            "and we need it live in 10 days. Like the usual."
        ),
        "offered_budget": 45000,
        "currency": "INR",
        "deadline_days": 10,
        "experience_tier": "mid",
        "available_hours_per_day": 6.5,
        "constraints": [
            "Requested launch in 10 calendar days",
            "Stated client budget cap of ₹45,000",
        ],
        "exclusions": [
            "Native iOS/Android mobile apps (responsive web storefront only)",
            "Product photography, copywriting, and brand logo creation",
            "Third-party WhatsApp Business API & cloud hosting fees (paid directly by client)",
        ],
        "requirements": [
            {
                "id": "sample-ec-1",
                "title": "Storefront UI & Product Catalog",
                "description": "Responsive product listing, category filters, and product detail pages.",
                "category": "feature",
                "quote": '"modern, simple e-commerce website for our clothing brand"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 20,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Apparel catalog needs clarity on size/color variant matrix and initial SKU count.",
                "clarification_question": "How many products/categories will launch initially, and do items require size/color variants?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-ec-2",
                "title": "UPI & Card Payment Gateway Integration",
                "description": "Checkout payment flow supporting UPI and debit/credit cards.",
                "category": "feature",
                "quote": '"with UPI/card payments"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 10,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Requires Razorpay/Cashfree webhook verification, order state sync, and failure handling.",
                "clarification_question": "Do you already have an approved Razorpay/Stripe merchant account with KYC completed?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-ec-3",
                "title": "Admin Dashboard & Inventory Management",
                "description": "Internal dashboard to manage products, stock, and customer orders.",
                "category": "feature",
                "quote": '"admin panel"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 16,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Scope of admin controls (coupons, returns, CSV export, role permissions) is unspecified.",
                "clarification_question": "Which exact actions are required in the admin panel (order status, stock edits, coupons, reports)?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-ec-4",
                "title": "Customer Order Tracking Flow",
                "description": "Order status visibility for buyers after checkout.",
                "category": "feature",
                "quote": '"order tracking"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 10,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Unclear whether tracking uses manual admin milestones or live Shiprocket/Delhivery API sync.",
                "clarification_question": "Should order tracking use manual status updates or live courier API integration?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-ec-5",
                "title": "Automated WhatsApp Order Notifications",
                "description": "Automated WhatsApp alerts for order confirmation and shipping.",
                "category": "deliverable",
                "quote": '"and WhatsApp notifications"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 8,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Depends on Meta WhatsApp Cloud API / Interakt template approval before go-live.",
                "clarification_question": "Will the client provide and fund the WhatsApp Business API account?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-ec-6",
                "title": "Hosting, Domain, SSL & Legal Policy Pages",
                "description": "Production deployment infrastructure, domain DNS, SSL, and refund/privacy pages.",
                "category": "dependency",
                "quote": "Not mentioned in client message",
                "quote_verified": False,
                "status": "missing",
                "base_hours": 6,
                "dep_buffer": 2,
                "included": True,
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
        "raw_text": (
            "Looking for a developer to build our B2B SaaS MVP: multi-tenant login, Stripe "
            "subscriptions, CSV data uploader with AI insights dashboard, and team invites. "
            "We have a demo to investors in 12 days! Budget around $2,200."
        ),
        "offered_budget": 2200,
        "currency": "USD",
        "deadline_days": 12,
        "experience_tier": "senior",
        "available_hours_per_day": 6.5,
        "constraints": [
            "Hard investor demo deadline in 12 calendar days",
            "Budget target around $2,200 USD",
        ],
        "exclusions": [
            "SOC2 compliance certification and enterprise SAML SSO",
            "LLM token usage billing (client API key / usage billed directly)",
        ],
        "requirements": [
            {
                "id": "sample-saas-1",
                "title": "Multi-Tenant Auth & Team Invites",
                "description": "Workspace-isolated authentication with email team invitations and roles.",
                "category": "feature",
                "quote": '"multi-tenant login... and team invites"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 18,
                "dep_buffer": 5,
                "included": True,
                "dependency_note": "Requires organization isolation, RBAC (Admin/Member), and secure invite token expiry.",
                "clarification_question": "Do you need Google OAuth in addition to email/password, and which user roles are required?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-saas-2",
                "title": "Stripe Subscription Billing & Webhooks",
                "description": "Recurring SaaS subscription checkout, billing portal, and plan gating.",
                "category": "feature",
                "quote": '"Stripe subscriptions"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 14,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Requires webhook signature verification, upgrade/downgrade sync, and feature gating.",
                "clarification_question": "How many pricing plans and is there a free trial period?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-saas-3",
                "title": "CSV Uploader & Validation Pipeline",
                "description": "Upload, validate, and store tabular business CSV datasets.",
                "category": "feature",
                "quote": '"CSV data uploader"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 12,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Fixed schema vs. arbitrary column mapping significantly changes parser effort.",
                "clarification_question": "Is the CSV column structure fixed or must users map arbitrary columns on upload?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-saas-4",
                "title": "AI Insights & Interactive Charts Dashboard",
                "description": "Charts plus AI-generated executive summaries from uploaded CSV data.",
                "category": "feature",
                "quote": '"with AI insights dashboard"',
                "quote_verified": True,
                "status": "unclear",
                "base_hours": 20,
                "dep_buffer": 6,
                "included": True,
                "dependency_note": "Needs exact chart KPIs, prompt guardrails, and token/file size limits.",
                "clarification_question": "Which 3–4 KPIs/charts are required on the dashboard and what should the AI insight output contain?",
                "clarification_priority": "high",
            },
            {
                "id": "sample-saas-5",
                "title": "Data Deletion Controls & Export",
                "description": "Tenant data purge and PDF/CSV summary export.",
                "category": "dependency",
                "quote": "Not mentioned in client message",
                "quote_verified": False,
                "status": "missing",
                "base_hours": 8,
                "dep_buffer": 2,
                "included": False,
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
        "exclusions": [
            "Native mobile patient apps",
            "Electronic medical records (EMR) or prescription storage",
        ],
        "requirements": [
            {
                "id": "sample-hp-1",
                "title": "Clinic Services & Doctor Profiles Pages",
                "description": "Informational service catalog and physiotherapist profile pages.",
                "category": "deliverable",
                "quote": '"service list, doctor profiles... Content and logo are ready"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 10,
                "dep_buffer": 2,
                "included": True,
                "dependency_note": "Content and brand logo already prepared by client.",
                "clarification_question": "Confirm total number of doctor profiles and service categories.",
                "clarification_priority": "low",
            },
            {
                "id": "sample-hp-2",
                "title": "Clinic-Wise Slot Booking Calendar",
                "description": "Branch selector and real-time slot availability calendar.",
                "category": "feature",
                "quote": '"slot booking calendar... for our 2 physiotherapy clinics"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 14,
                "dep_buffer": 4,
                "included": True,
                "dependency_note": "Requires database concurrency lock to prevent double-booking same slot.",
                "clarification_question": "What are clinic operating hours and slot duration (e.g., 30 or 45 mins)?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-hp-3",
                "title": "Razorpay Advance Booking Fee Checkout",
                "description": "₹500 online advance collection prior to confirming appointment.",
                "category": "feature",
                "quote": '"Razorpay advance booking fee (₹500)"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 8,
                "dep_buffer": 2,
                "included": True,
                "dependency_note": "Payment webhook confirmation locks slot reservation.",
                "clarification_question": "What is the refund/reschedule cutoff policy for paid slots?",
                "clarification_priority": "medium",
            },
            {
                "id": "sample-hp-4",
                "title": "Automated Email Confirmation & Clinic Alert",
                "description": "Transactional email receipt and calendar invite on confirmed booking.",
                "category": "deliverable",
                "quote": '"and email confirmation"',
                "quote_verified": True,
                "status": "confirmed",
                "base_hours": 5,
                "dep_buffer": 1,
                "included": True,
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
        feasibility = calculate_feasibility(
            requirements=sample["requirements"],
            offered_budget=sample["offered_budget"],
            currency=sample["currency"],
            deadline_days=sample["deadline_days"],
            experience_tier=sample["experience_tier"],
            available_hours_per_day=sample["available_hours_per_day"],
        )
        enriched.append({**sample, "is_sample": True, "feasibility": feasibility})
    return enriched


def get_sample_by_key(sample_key: str) -> Dict[str, Any] | None:
    for item in get_sample_projects():
        if item["sample_key"] == sample_key:
            return item
    return None
