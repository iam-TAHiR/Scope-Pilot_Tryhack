"""End-to-end integration and Round 3 feature tests for ScopePilot."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from typing import Dict

os.environ["APP_ENV"] = "test"

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import Settings, get_settings
from app.database import Base, get_db
from app.main import app
from app.routers.auth import DEMO_EMAIL, DEMO_PASSWORD


@pytest.fixture()
def test_env(tmp_path: Path):
    db_file = tmp_path / "test_scopepilot.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    test_settings = Settings(
        app_env="test",
        secret_key="test-secret-key-for-unit-tests-only-32bytes",
        database_url=f"sqlite:///{db_file.as_posix()}",
        llm_provider="disabled",
        llm_api_key="",
        enable_demo_account=True,
    )

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    def override_get_settings():
        return test_settings

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = override_get_settings

    with TestClient(app) as client:
        yield client, test_settings

    app.dependency_overrides.clear()
    engine.dispose()


def _register_and_headers(client: TestClient, email: str, name: str = "Test User") -> Dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": "StrongPassword123"},
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_public_health_benchmarks_samples_and_sample_simulator(test_env):
    client, _ = test_env
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    status_res = client.get("/api/system/status")
    assert status_res.status_code == 200
    assert status_res.json()["demo_credentials"]["email"] == DEMO_EMAIL

    bench = client.get("/api/benchmarks")
    assert bench.status_code == 200
    for curr in ("INR", "USD", "EUR", "GBP"):
        assert curr in bench.json()["currencies"]

    samples = client.get("/api/samples")
    assert samples.status_code == 200
    assert len(samples.json()) == 3

    sim_sample = client.post(
        "/api/samples/ecommerce/simulate",
        json={"offered_budget": 180000, "deadline_days": 30, "contingency_buffer_pct": 10},
    )
    assert sim_sample.status_code == 200
    assert sim_sample.json()["feasibility"]["hours"]["contingency_buffer"] > 0


def test_auth_demo_credentials_seeding_and_cross_user_isolation(test_env):
    client, _ = test_env
    assert client.get("/api/projects").status_code == 401

    headers_a = _register_and_headers(client, "alice@example.com", "Alice")
    headers_b = _register_and_headers(client, "bob@example.com", "Bob")

    dup = client.post(
        "/api/auth/register",
        json={"name": "Alice2", "email": "alice@example.com", "password": "StrongPassword123"},
    )
    assert dup.status_code == 409

    # Fixed judge demo login seeds preloaded projects isolated from Alice/Bob
    demo_login = client.post(
        "/api/auth/login",
        json={"email": DEMO_EMAIL, "password": DEMO_PASSWORD},
    )
    assert demo_login.status_code == 200
    demo_hdr = {"Authorization": f"Bearer {demo_login.json()['access_token']}"}
    demo_projects = client.get("/api/projects", headers=demo_hdr).json()
    assert len(demo_projects) == 2

    # Alice creates a project
    create_res = client.post(
        "/api/projects",
        headers=headers_a,
        json={
            "title": "Alice Portal",
            "client_name": "Acme Corp",
            "project_context": "Web Portal",
            "project_category": "saas",
            "raw_text": "Need a modern customer portal with Stripe billing and email alerts in 14 days.",
            "offered_budget": 1200,
            "currency": "USD",
            "deadline_days": 14,
            "experience_tier": "mid",
            "available_hours_per_day": 6.0,
        },
    )
    assert create_res.status_code == 201
    proj_id = create_res.json()["id"]

    # Bob cannot read, update, analyze, or delete Alice's project
    assert client.get(f"/api/projects/{proj_id}", headers=headers_b).status_code == 403
    assert client.patch(f"/api/projects/{proj_id}", headers=headers_b, json={"title": "Hacked"}).status_code == 403
    assert client.delete(f"/api/projects/{proj_id}", headers=headers_b).status_code == 403
    assert client.post(f"/api/projects/{proj_id}/analyze", headers=headers_b).status_code == 403
    assert client.get("/api/projects", headers=headers_b).json() == []


def test_input_validation_errors(test_env):
    client, _ = test_env
    headers = _register_and_headers(client, "val@example.com")

    bad = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "X",
            "client_name": "C",
            "raw_text": "Too short",
            "offered_budget": -100,
            "currency": "INR",
            "deadline_days": 0,
        },
    )
    assert bad.status_code == 422


def test_round3_evidence_contradictions_pricing_simulator_and_scope_impact(test_env):
    client, _ = test_env
    headers = _register_and_headers(client, "dev@example.com")

    # 1. Create brief with deliberate contradictions & missing details
    proj = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "UrbanWeave Storefront",
            "client_name": "Aarav",
            "project_context": "E-Commerce Web App",
            "project_category": "ecommerce",
            "raw_text": (
                "Need a modern e-commerce website with card payments, admin panel, "
                "real-time order tracking, and iOS & Android app (website only deliverable). "
                "Budget ₹45,000 in 10 days."
            ),
            "offered_budget": 45000,
            "currency": "INR",
            "deadline_days": 10,
            "experience_tier": "mid",
            "available_hours_per_day": 6.5,
        },
    ).json()
    pid = proj["id"]

    # 2. Extract requirements + contradictions + feature effort breakdown
    analyzed = client.post(f"/api/projects/{pid}/analyze", headers=headers).json()
    assert len(analyzed["requirements"]) >= 4
    assert len(analyzed["contradictions"]) >= 3  # Payment provider, real-time latency, admin permissions, web vs mobile
    req0 = analyzed["requirements"][0]
    assert req0["req_code"].startswith("REQ-")
    assert len(req0["history"]) == 1

    f = analyzed["feasibility"]
    assert f["hours"]["testing_qa"] > 0
    assert f["hours"]["deployment_handover"] > 0
    assert f["hours"]["documentation"] > 0
    assert f["hours"]["revision_buffer"] > 0
    assert f["cost"]["minimum_viable_quotation"] == f["cost"]["min"]
    assert len(f["feature_contributions"]) >= 3
    assert "assumptions_used" in f["explanation"]

    # 3. Answer clarification -> preserves original quote + appends history + recalculates
    unclear_req = next(r for r in analyzed["requirements"] if r["status"] != "confirmed")
    orig_quote = unclear_req["quote"]
    answered = client.post(
        f"/api/projects/{pid}/requirements/{unclear_req['id']}/answer",
        headers=headers,
        json={
            "client_answer": "15 products with S/M/L/XL variants; we have logo and photos ready.",
            "mark_status": "confirmed",
            "adjusted_base_hours": 14,
            "adjusted_complexity": "medium",
            "include_in_scope": True,
        },
    ).json()
    updated_req = next(r for r in answered["requirements"] if r["id"] == unclear_req["id"])
    assert updated_req["status"] == "confirmed"
    assert updated_req["quote"] == orig_quote
    assert updated_req["evidence_strength"] == "strong"
    assert len(updated_req["history"]) == 2
    assert updated_req["history"][1]["event"] == "clarification_answered"

    # 4. Simulator: change complexity, add a feature, adjust contingency buffer -> check deltas
    expected_cost = answered["feasibility"]["cost"]["expected"]
    healthy_budget = int(expected_cost * 1.25)
    sim_preview = client.post(
        f"/api/projects/{pid}/simulate",
        headers=headers,
        json={
            "offered_budget": healthy_budget,
            "deadline_days": 60,
            "available_hours_per_day": 8.0,
            "contingency_buffer_pct": 10.0,
            "feature_overrides": [{"id": updated_req["id"], "complexity": "high", "included": True}],
            "added_features": [{"title": "GST PDF Invoice Export", "complexity": "low", "base_hours": 6}],
            "persist": False,
        },
    ).json()
    assert sim_preview["persisted"] is False
    assert "deltas" in sim_preview
    assert sim_preview["feasibility"]["hours"]["contingency_buffer"] > 0

    sim_saved = client.post(
        f"/api/projects/{pid}/simulate",
        headers=headers,
        json={
            "offered_budget": healthy_budget,
            "deadline_days": 60,
            "available_hours_per_day": 8.0,
            "persist": True,
        },
    ).json()
    assert sim_saved["persisted"] is True
    assert sim_saved["project"]["offered_budget"] == healthy_budget

    # 5. Lock Baseline v1 (preserves full snapshot)
    locked = client.post(f"/api/projects/{pid}/lock", headers=headers, json={"notes": "Signed off"}).json()
    assert locked["baseline_locked"] is True
    b1 = locked["baselines"][0]
    assert b1["version"] == 1
    assert len(b1["requirements_json"]) >= 1
    assert b1["revision_limit"] == 2
    assert b1["realistic_working_days"] > 0

    # 6. Submit Scope Change Request -> uses shared estimation math for revised totals & proposal
    sc_res = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Can we also allow local boutiques as marketplace sellers and add a loyalty wallet?"},
    ).json()
    latest_sc = sc_res["scope_changes"][0]
    assert latest_sc["classification"] == "Additional Scope"
    assert latest_sc["extra_hours"] > 0
    assert latest_sc["revised_total_hours"] > b1["expected_hours"]
    assert latest_sc["revised_min_cost"] > b1["min_cost"]
    assert "REVISED SCOPE PROPOSAL" in latest_sc["revised_proposal_text"]

    # 7. Request clarification first, then approve -> creates v2 while preserving v1
    clar_req = client.post(
        f"/api/projects/{pid}/scope-changes/{latest_sc['id']}/decision",
        headers=headers,
        json={"decision": "clarification_requested", "clarification_question": "Do sellers need automated payouts?"},
    ).json()
    assert clar_req["scope_changes"][0]["approval_status"] == "clarification_requested"
    assert len(clar_req["baselines"]) == 1

    approved = client.post(
        f"/api/projects/{pid}/scope-changes/{latest_sc['id']}/decision",
        headers=headers,
        json={"decision": "approved", "decision_note": "Client approved CR"},
    ).json()
    assert approved["scope_changes"][0]["approval_status"] == "approved"
    assert approved["scope_changes"][0]["resulting_baseline_version"] == 2
    assert len(approved["baselines"]) == 2
    assert approved["baselines"][0]["version"] == 1


def test_live_llm_model_404_fallback_quote_guardrail_and_error_handling(test_env, monkeypatch):
    client, settings = test_env
    settings.llm_provider = "groq"
    settings.llm_api_key = "gsk_mocked_server_side_test_key"
    settings.llm_model = "deprecated-model-404"
    settings.llm_fallback_models = "openai/gpt-oss-120b,openai/gpt-oss-20b"

    headers = _register_and_headers(client, "llm@example.com")
    proj = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "Clinic Booking",
            "client_name": "Rohan",
            "raw_text": "Need slot booking calendar and Razorpay checkout. Make it modern and like the usual.",
            "offered_budget": 1800,
            "currency": "USD",
            "deadline_days": 20,
        },
    ).json()
    pid = proj["id"]

    mock_llm_payload = {
        "brief_summary": "Appointment booking portal with Razorpay.",
        "constraints": ["Supports Razorpay checkout"],
        "client_responsibilities": ["Provide clinic hours and logo"],
        "developer_responsibilities": ["Deliver booking calendar and Razorpay integration"],
        "acceptance_criteria": ["Bookings lock double-booked slots"],
        "contradictions": [],
        "requirements": [
            {
                "title": "Slot Booking Calendar",
                "description": "Booking slots for clinic visits.",
                "category": "functional",
                "quote": "slot booking calendar",
                "status": "confirmed",
                "complexity": "high",
                "confidence": 0.9,
                "base_hours": 14,
                "dep_buffer": 3,
                "dependencies": [],
                "dependency_note": "Concurrency lock for slots",
                "clarification_question": "What are clinic hours?",
                "clarification_priority": "medium",
            },
            {
                "title": "Hallucinated Mobile App",
                "description": "iOS app",
                "category": "deliverable",
                "quote": "iOS and Android native app",  # NOT in raw_text!
                "status": "confirmed",
                "complexity": "very_high",
                "confidence": 0.95,
                "base_hours": 40,
                "dep_buffer": 5,
                "dependencies": [],
                "dependency_note": "Mobile build",
                "clarification_question": "Is mobile app needed?",
                "clarification_priority": "high",
            },
        ],
    }

    calls = []
    captured_requests = []

    async def fake_post_404_then_ok(self, url, headers=None, json=None):
        calls.append(json["model"])
        captured_requests.append({"url": url, "json": json})
        if json["model"] == "deprecated-model-404":
            return httpx.Response(
                404,
                json={"error": {"message": "The model `deprecated-model-404` does not exist"}},
            )
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": __import__("json").dumps(mock_llm_payload)}}]},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_404_then_ok)
    analyzed = client.post(f"/api/projects/{pid}/analyze", headers=headers).json()
    assert calls == ["deprecated-model-404", "openai/gpt-oss-120b"]
    assert analyzed["extraction_source"] == "Live AI (groq/openai/gpt-oss-120b)"
    assert captured_requests[0]["url"] == "https://api.groq.com/openai/v1/chat/completions"
    assert captured_requests[0]["json"]["response_format"] == {"type": "json_object"}

    slot_req = next(r for r in analyzed["requirements"] if r["title"] == "Slot Booking Calendar")
    hallucinated_req = next(r for r in analyzed["requirements"] if r["title"] == "Hallucinated Mobile App")
    assert slot_req["quote_verified"] is True
    assert slot_req["status"] == "confirmed"
    assert hallucinated_req["quote_verified"] is False
    assert hallucinated_req["status"] == "unclear"

    # Simulate rate limit (429) -> structured 429 error (no fake success)
    async def fake_post_429(self, url, headers=None, json=None):
        return httpx.Response(429, json={"error": {"message": "Rate limit exceeded"}})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_429)
    rate_res = client.post(f"/api/projects/{pid}/analyze", headers=headers)
    assert rate_res.status_code == 429

    # Simulate timeout -> structured 504 error
    async def fake_post_timeout(self, url, headers=None, json=None):
        raise httpx.ReadTimeout("Timed out")

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_timeout)
    err_res = client.post(f"/api/projects/{pid}/analyze", headers=headers)
    assert err_res.status_code == 504

    # Simulate invalid JSON -> structured 502 error
    async def fake_post_bad_json(self, url, headers=None, json=None):
        return httpx.Response(200, json={"choices": [{"message": {"content": "NOT JSON"}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_bad_json)
    bad_json_res = client.post(f"/api/projects/{pid}/analyze", headers=headers)
    assert bad_json_res.status_code == 502


def test_groq_defaults_and_env_overrides(monkeypatch):
    from app.config import Settings

    for var in ("LLM_PROVIDER", "LLM_MODEL", "LLM_FALLBACK_MODELS", "LLM_TIMEOUT_SECONDS"):
        monkeypatch.delenv(var, raising=False)

    default_settings = Settings(_env_file=None)
    assert default_settings.llm_provider == "groq"
    assert default_settings.llm_model == "openai/gpt-oss-120b"
    assert default_settings.llm_fallback_models == "openai/gpt-oss-20b"
    assert default_settings.llm_timeout_seconds == 25
    assert default_settings.llm_candidate_models == ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]

    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("LLM_MODEL", "openai/gpt-oss-20b")
    monkeypatch.setenv("LLM_FALLBACK_MODELS", "openai/gpt-oss-120b")
    monkeypatch.setenv("LLM_TIMEOUT_SECONDS", "40")

    overridden = Settings(_env_file=None)
    assert overridden.llm_provider == "groq"
    assert overridden.llm_model == "openai/gpt-oss-20b"
    assert overridden.llm_fallback_models == "openai/gpt-oss-120b"
    assert overridden.llm_timeout_seconds == 40
    assert overridden.llm_candidate_models == ["openai/gpt-oss-20b", "openai/gpt-oss-120b"]


def test_hotel_management_three_scopes_role_math_and_preliminary_guard(test_env):
    client, _ = test_env
    headers = _register_and_headers(client, "hotel@example.com")

    def create_and_analyze(title: str, raw_text: str):
        created = client.post(
            "/api/projects",
            headers=headers,
            json={
                "title": title,
                "client_name": "Lotus Inn",
                "project_context": "Hotel Management",
                "project_category": "web_app",
                "raw_text": raw_text,
                "offered_budget": 5000,
                "currency": "INR",
                "deadline_days": 14,
                "experience_tier": "mid",
                "available_hours_per_day": 6.5,
            },
        )
        assert created.status_code == 201
        pid = created.json()["id"]
        analyzed = client.post(f"/api/projects/{pid}/analyze", headers=headers)
        assert analyzed.status_code == 200
        return analyzed.json()

    # 0. Vague brief must stay preliminary and must NOT inflate to ~₹3.4L / 70 days
    vague = create_and_analyze(
        "Hotel Management (Unspecified)",
        "We need a Hotel Management website for our property. Client budget is ₹5,000.",
    )
    vf = vague["feasibility"]
    assert vf["scope_classification"]["tier"] == "basic_mvp"
    assert vf["estimate_confidence"]["is_preliminary"] is True
    assert vf["estimate_confidence"]["level"] == "Low"
    assert vf["cost"]["expected"] < 60000
    assert vf["timeline"]["total_working_days"] < 12

    # 1. Basic MVP
    mvp = create_and_analyze(
        "Hotel Management — Basic MVP",
        "We need a Hotel Management web app with room management, basic booking management, customer records, and a simple admin dashboard.",
    )
    mf = mvp["feasibility"]
    assert mf["scope_classification"]["tier"] == "basic_mvp"
    assert mf["counts"]["active"] == 4
    assert mf["budget_status"]["tone"] == "rose"
    assert mf["cost"]["budget_difference"] < 0  # ₹5,000 gap still honestly reported

    # 2. Standard Application
    std = create_and_analyze(
        "Hotel Management — Standard",
        "We need a Hotel Management platform with room management, booking management, customer records, Razorpay payment integration, staff management, housekeeping, and operational reporting.",
    )
    sf = std["feasibility"]
    assert sf["scope_classification"]["tier"] == "standard"
    assert sf["counts"]["active"] == 7

    # 3. Enterprise Platform
    ent = create_and_analyze(
        "Hotel Management — Enterprise",
        "We need an Enterprise Hotel Management platform with multi-property management, room and booking management, Razorpay checkout, staff management, housekeeping, advanced analytics, third-party OTA channel manager integrations, complex access control (RBAC), and workflow automation.",
    )
    ef = ent["feasibility"]
    assert ef["scope_classification"]["tier"] == "enterprise"
    assert ef["timeline"]["parallel_factor"] > mf["timeline"]["parallel_factor"]
    assert ef["timeline"]["person_days"] > ef["timeline"]["total_working_days"]

    # Verify strict monotonic scaling across Basic MVP < Standard < Enterprise
    assert mf["hours"]["expected"] < sf["hours"]["expected"] < ef["hours"]["expected"]
    assert mf["cost"]["expected"] < sf["cost"]["expected"] < ef["cost"]["expected"]
    assert mf["timeline"]["total_working_days"] < sf["timeline"]["total_working_days"] < ef["timeline"]["total_working_days"]

    # Verify every dollar/rupee traces strictly to Role Hours × Role Hourly Rate
    for feas in (vf, mf, sf, ef):
        assert len(feas["role_breakdown"]) == 6
        role_sum = sum(r["cost"] for r in feas["role_breakdown"])
        assert role_sum == feas["cost"]["expected"]
        for r in feas["role_breakdown"]:
            assert r["cost"] == round(r["hours"] * r["hourly_rate"])
        assert feas["cost"]["low"] <= feas["cost"]["expected"] <= feas["cost"]["high"]
        tl = feas["timeline"]
        assert tl["dev_working_days"] + tl["integration_days"] + tl["testing_days"] + tl["deployment_days"] == tl["total_working_days"]

    # 4. Dynamic recalculation: adding an enterprise feature to Basic MVP updates effort, cost & timeline
    added = client.post(
        f"/api/projects/{mvp['id']}/requirements",
        headers=headers,
        json={
            "title": "Multi-Property Sync",
            "category": "integration",
            "complexity": "very_high",
            "base_hours": 32,
            "dep_buffer": 6,
            "status": "confirmed",
            "included": True,
        },
    ).json()
    assert added["feasibility"]["hours"]["expected"] > mf["hours"]["expected"]
    assert added["feasibility"]["cost"]["expected"] > mf["cost"]["expected"]
    assert added["feasibility"]["scope_classification"]["tier"] in ("standard", "advanced", "enterprise")


def test_market_grounded_countries_roles_modes_fx_independence_and_provenance(test_env):
    from app.services.feasibility import calculate_feasibility
    from app.services.market_benchmarks import (
        BENCHMARK_ROLES,
        VALID_DEVELOPER_LOCATIONS,
        VALID_MARKET_SEGMENTS,
        get_benchmark_catalog,
        resolve_market_pricing,
    )

    client, _ = test_env

    # 1. Verify configurable catalog structure for all 3 countries x 2 segments x 3 tiers x 6 roles
    catalog = get_benchmark_catalog()
    fx_meta = catalog["billing_fx_metadata"]
    assert fx_meta["last_updated"] == "2026-12-19"
    assert fx_meta["is_live"] is False
    assert "not live" in fx_meta["disclaimer"].lower()

    expected_currencies = {"IN_domestic": "INR", "IN_international": "USD", "US_domestic": "USD", "US_international": "USD", "GB_domestic": "GBP", "GB_international": "GBP"}
    for dev_loc in VALID_DEVELOPER_LOCATIONS:  # IN, US, GB
        for seg in VALID_MARKET_SEGMENTS:  # domestic, international
            mkt_key = f"{dev_loc}_{seg}"
            assert mkt_key in catalog["markets"]
            mkt = catalog["markets"][mkt_key]
            assert mkt["native_currency"] == expected_currencies[mkt_key]
            assert len(mkt["salary_disclaimer"].strip()) > 15
            if mkt_key in ("IN_domestic", "US_domestic"):
                assert "employee" in mkt["salary_disclaimer"].lower()
            if dev_loc == "GB":
                assert mkt["intentional_parity"] is True
                assert "gbp" in mkt["parity_note"].lower() and len(mkt["parity_note"].strip()) > 20
            for role in BENCHMARK_ROLES:  # frontend, backend, full_stack, ui_ux, integration, qa
                r_obj = mkt["roles"][role]
                assert r_obj["source_name"]
                assert r_obj["source_url"].startswith("https://")
                assert r_obj["publication_date"]
                assert r_obj["last_verified_date"]
                assert len(r_obj.get("published_anchor", "").strip()) > 10
                # All normalized 3x3 tier/band tables derive disaggregation/conversion and must be honestly labelled Derived
                assert r_obj["data_basis"] == "derived_assumption"
                assert r_obj["is_derived"] is True
                for tier in ("junior", "mid", "senior"):
                    band = r_obj[tier]
                    assert 0 < band["low"] <= band["median"] <= band["high"]

    # Ensure India domestic and India international are never accidentally mixed
    in_dom = resolve_market_pricing(developer_location="IN", client_location="IN", experience_tier="mid", billing_currency="INR")
    in_int = resolve_market_pricing(developer_location="IN", client_location="US", experience_tier="mid", billing_currency="USD")
    assert in_dom["market_segment"] == "domestic" and in_dom["native_currency"] == "INR"
    assert in_int["market_segment"] == "international" and in_int["native_currency"] == "USD"
    # Even if India domestic is billed in USD, its underlying rate remains IN_domestic (converted via static FX), NOT IN_international
    in_dom_usd = resolve_market_pricing(developer_location="IN", client_location="IN", experience_tier="mid", billing_currency="USD")
    assert in_dom_usd["market_segment"] == "domestic"
    assert in_dom_usd["native_currency"] == "INR"
    assert in_dom_usd["billing_fx_applied"] is True
    assert in_dom_usd["base_hourly_rate"] != in_int["base_hourly_rate"]

    sample_reqs = [
        {
            "id": "r-1",
            "req_code": "REQ-01",
            "title": "Responsive Portal UI & Auth",
            "status": "confirmed",
            "complexity": "medium",
            "base_hours": 14.0,
            "dep_buffer": 2.0,
            "included": True,
        },
        {
            "id": "r-2",
            "req_code": "REQ-02",
            "title": "Stripe / Razorpay Payment Webhook",
            "status": "confirmed",
            "complexity": "high",
            "base_hours": 16.0,
            "dep_buffer": 4.0,
            "included": True,
        },
    ]

    # 2. Verify all 3 countries, experience levels & pricing modes preserve hours & timeline
    for dev_loc in ("IN", "US", "GB"):
        jr = calculate_feasibility(
            requirements=sample_reqs,
            offered_budget=5000,
            currency="USD",
            deadline_days=20,
            experience_tier="junior",
            available_hours_per_day=6.5,
            developer_location=dev_loc,
            client_location="US" if dev_loc != "US" else "GB",
            pricing_mode="multi_role_team",
            include_alternatives=False,
        )
        mid_team = calculate_feasibility(
            requirements=sample_reqs,
            offered_budget=5000,
            currency="USD",
            deadline_days=20,
            experience_tier="mid",
            available_hours_per_day=6.5,
            developer_location=dev_loc,
            client_location="US" if dev_loc != "US" else "GB",
            pricing_mode="multi_role_team",
            include_alternatives=False,
        )
        mid_solo = calculate_feasibility(
            requirements=sample_reqs,
            offered_budget=5000,
            currency="USD",
            deadline_days=20,
            experience_tier="mid",
            available_hours_per_day=6.5,
            developer_location=dev_loc,
            client_location="US" if dev_loc != "US" else "GB",
            pricing_mode="solo_fullstack",
            include_alternatives=False,
        )
        sr = calculate_feasibility(
            requirements=sample_reqs,
            offered_budget=5000,
            currency="USD",
            deadline_days=20,
            experience_tier="senior",
            available_hours_per_day=6.5,
            developer_location=dev_loc,
            client_location="US" if dev_loc != "US" else "GB",
            pricing_mode="multi_role_team",
            include_alternatives=False,
        )
        assert jr["assumptions"]["hourly_rate"] < mid_team["assumptions"]["hourly_rate"] < sr["assumptions"]["hourly_rate"]
        # Pricing mode changes rates, NEVER estimated hours or working days
        assert mid_solo["hours"]["expected"] == mid_team["hours"]["expected"]
        assert mid_solo["timeline"]["total_working_days"] == mid_team["timeline"]["total_working_days"]
        # Solo Full-Stack prices every workstream at the Full-Stack rate
        fs_rate = mid_solo["benchmark"]["base_median_rate"]
        assert all(rb["hourly_rate"] == round(fs_rate) for rb in mid_solo["role_breakdown"])
        assert all(rb["benchmark_role"] == "full_stack" for rb in mid_solo["role_breakdown"])
        # Multi-Role Team differentiates roles (UI/UX != Backend or QA)
        team_rates = {rb["role"]: rb["hourly_rate"] for rb in mid_team["role_breakdown"]}
        assert team_rates["ui_ux"] != team_rates["backend"]

    # 3. Verify billing FX independence: switching billing currency (INR -> USD -> EUR -> GBP)
    # converts output totals cleanly while underlying native regional rates stay fixed!
    resolved_rates_by_curr = {}
    for bill_curr in ("INR", "USD", "GBP", "EUR"):
        res_us = resolve_market_pricing(
            developer_location="US",
            client_location="US",
            market_segment="domestic",
            pricing_mode="multi_role_team",
            experience_tier="mid",
            billing_currency=bill_curr,
        )
        resolved_rates_by_curr[bill_curr] = res_us
        assert res_us["native_currency"] == "USD"
        assert res_us["billing_currency"] == bill_curr
        assert res_us["roles"]["frontend"]["native_median_rate"] == catalog["markets"]["US_domestic"]["roles"]["frontend"]["mid"]["median"]
    assert resolved_rates_by_curr["USD"]["billing_fx_applied"] is False
    assert resolved_rates_by_curr["EUR"]["billing_fx_applied"] is True
    assert resolved_rates_by_curr["EUR"]["base_hourly_rate"] == round(
        resolved_rates_by_curr["USD"]["base_hourly_rate"] * catalog["billing_fx_from_usd"]["EUR"]
    )

    # 4. End-to-end API checks: /api/benchmarks + project persistence + PATCH pricing_mode/location + simulate
    b_res = client.get("/api/benchmarks")
    assert b_res.status_code == 200
    b_json = b_res.json()
    assert set(["IN", "US", "GB"]).issubset(set(b_json["countries"].keys()))
    assert set(["IN_domestic", "IN_international", "US_domestic", "US_international", "GB_domestic", "GB_international"]).issubset(
        set(b_json["markets"].keys())
    )

    headers = _register_and_headers(client, "market@example.com")
    created = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "UK Export Portal",
            "client_name": "London Client",
            "raw_text": "Need an authenticated booking portal with Stripe payments and email confirmations.",
            "offered_budget": 3500,
            "currency": "GBP",
            "developer_location": "IN",
            "client_location": "GB",
            "pricing_mode": "multi_role_team",
            "deadline_days": 21,
            "experience_tier": "mid",
        },
    )
    assert created.status_code == 201, created.text
    proj = created.json()
    assert proj["developer_location"] == "IN"
    assert proj["client_location"] == "GB"
    assert proj["market_segment"] == "international"  # inferred cross-border
    assert proj["pricing_mode"] == "multi_role_team"
    assert proj["feasibility"]["market_profile"]["native_currency"] == "USD"
    assert proj["feasibility"]["market_profile"]["billing_currency"] == "GBP"
    assert proj["feasibility"]["market_profile"]["billing_fx_applied"] is True

    # Switching pricing mode & market on persisted project updates cost while leaving dev_loc/segment decoupled from currency
    switched = client.patch(
        f"/api/projects/{proj['id']}",
        headers=headers,
        json={"developer_location": "GB", "client_location": "GB", "pricing_mode": "solo_fullstack"},
    )
    assert switched.status_code == 200
    s_proj = switched.json()
    assert s_proj["developer_location"] == "GB"
    assert s_proj["market_segment"] == "domestic"
    assert s_proj["pricing_mode"] == "solo_fullstack"
    assert s_proj["feasibility"]["market_profile"]["native_currency"] == "GBP"
    assert s_proj["feasibility"]["market_profile"]["billing_fx_applied"] is False
    # Project cost band includes low/median/high market rate span
    assert s_proj["feasibility"]["cost"]["rate_band_low"] <= s_proj["feasibility"]["cost"]["expected"] <= s_proj["feasibility"]["cost"]["rate_band_high"]

    # Simulate switch between solo_fullstack and multi_role_team without persisting
    sim = client.post(
        f"/api/projects/{proj['id']}/simulate",
        headers=headers,
        json={"pricing_mode": "multi_role_team", "persist": False},
    )
    assert sim.status_code == 200
    assert sim.json()["persisted"] is False
    assert sim.json()["feasibility"]["market_profile"]["pricing_mode"] == "multi_role_team"

    # 5. Export final brief -> verify market assumptions, FX disclosure, and provenance appear in quotation
    brief = client.get(f"/api/projects/{proj['id']}/brief/export", headers=headers)
    assert brief.status_code == 200
    md = brief.json()["markdown"]
    assert "Market Pricing, FX & Benchmark Provenance" in md
    assert "United Kingdom" in md
    assert "Primary Benchmark Source" in md

    # 6. Preloaded samples backwards-compatibility check
    samples_list = client.get("/api/samples").json()
    sample_map = {s["sample_key"]: s for s in samples_list}
    assert sample_map["ecommerce"]["developer_location"] == "IN" and sample_map["ecommerce"]["market_segment"] == "domestic"
    assert sample_map["saas"]["developer_location"] == "US" and sample_map["saas"]["market_segment"] == "domestic"
    assert sample_map["healthy"]["developer_location"] == "IN" and sample_map["healthy"]["market_segment"] == "domestic"

