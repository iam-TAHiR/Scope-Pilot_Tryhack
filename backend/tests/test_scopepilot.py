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
