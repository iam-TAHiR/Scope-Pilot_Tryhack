"""End-to-end integration tests for ScopePilot FastAPI backend."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from typing import Any, Dict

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


def test_public_health_benchmarks_and_samples(test_env):
    client, _ = test_env
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    status_res = client.get("/api/system/status")
    assert status_res.status_code == 200
    assert status_res.json()["llm_configured"] is False

    bench = client.get("/api/benchmarks")
    assert bench.status_code == 200
    assert "INR" in bench.json() and "USD" in bench.json()

    samples = client.get("/api/samples")
    assert samples.status_code == 200
    assert len(samples.json()) == 3
    assert all(s["is_sample"] is True for s in samples.json())


def test_auth_and_cross_user_isolation(test_env):
    client, _ = test_env

    # Unauthenticated blocked
    assert client.get("/api/projects").status_code == 401

    headers_a = _register_and_headers(client, "alice@example.com", "Alice")
    headers_b = _register_and_headers(client, "bob@example.com", "Bob")

    # Duplicate email rejected
    dup = client.post(
        "/api/auth/register",
        json={"name": "Alice2", "email": "alice@example.com", "password": "StrongPassword123"},
    )
    assert dup.status_code == 409

    # Demo session works
    demo = client.post("/api/auth/demo-session")
    assert demo.status_code == 200
    assert demo.json()["user"]["is_demo"] is True

    # Alice creates a project
    create_res = client.post(
        "/api/projects",
        headers=headers_a,
        json={
            "title": "Alice Portal",
            "client_name": "Acme Corp",
            "project_context": "Web Portal",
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


def test_full_lifecycle_heuristic_clarification_simulator_brief_and_guardian(test_env):
    client, _ = test_env
    headers = _register_and_headers(client, "dev@example.com")

    # 1. Create project
    proj = client.post(
        "/api/projects",
        headers=headers,
        json={
            "title": "UrbanWeave Storefront",
            "client_name": "Aarav",
            "project_context": "E-Commerce Web App",
            "raw_text": "Need a modern e-commerce website with UPI/card payments, admin panel, and WhatsApp notifications. Budget ₹45,000 in 10 days.",
            "offered_budget": 45000,
            "currency": "INR",
            "deadline_days": 10,
            "experience_tier": "mid",
            "available_hours_per_day": 6.5,
        },
    ).json()
    pid = proj["id"]

    # 2. Heuristic extraction (since LLM disabled in this test)
    analyzed = client.post(f"/api/projects/{pid}/analyze", headers=headers).json()
    assert "Heuristic Fallback" in analyzed["extraction_source"]
    assert len(analyzed["requirements"]) >= 3
    # Ensure explicit buffers and timeline classification exist
    f = analyzed["feasibility"]
    assert f["hours"]["testing_qa"] > 0
    assert f["hours"]["deployment_handover"] > 0
    assert f["hours"]["revision_buffer"] > 0
    assert f["timeline"]["classification"] in ("Realistic", "Aggressive", "Unrealistic")
    assert len(f["alternatives"]) >= 2

    # 3. Answer a clarification question to promote an item to confirmed
    unclear_req = next(r for r in analyzed["requirements"] if r["status"] != "confirmed")
    answered = client.post(
        f"/api/projects/{pid}/requirements/{unclear_req['id']}/answer",
        headers=headers,
        json={
            "client_answer": "15 products with S/M/L/XL variants; we have logo and photos ready.",
            "mark_status": "confirmed",
            "adjusted_base_hours": 14,
            "include_in_scope": True,
        },
    ).json()
    updated_req = next(r for r in answered["requirements"] if r["id"] == unclear_req["id"])
    assert updated_req["status"] == "confirmed"
    assert updated_req["answer_applied"] is True
    assert "15 products" in updated_req["client_answer"]

    # 4. Simulator non-persistent vs persistent
    expected_cost = answered["feasibility"]["cost"]["expected"]
    healthy_budget = int(expected_cost * 1.15)
    sim_preview = client.post(
        f"/api/projects/{pid}/simulate",
        headers=headers,
        json={"offered_budget": healthy_budget, "deadline_days": 45, "available_hours_per_day": 8.0, "persist": False},
    ).json()
    assert sim_preview["persisted"] is False
    assert sim_preview["feasibility"]["budget_status"]["label"] == "Healthy Budget"
    assert sim_preview["feasibility"]["timeline"]["classification"] == "Realistic"

    sim_saved = client.post(
        f"/api/projects/{pid}/simulate",
        headers=headers,
        json={"offered_budget": healthy_budget, "deadline_days": 45, "available_hours_per_day": 8.0, "persist": True},
    ).json()
    assert sim_saved["persisted"] is True
    assert sim_saved["project"]["offered_budget"] == healthy_budget

    # 5. Scope Change Guardian blocked before locking baseline
    blocked_sc = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Can we also add a multi-vendor marketplace?"},
    )
    assert blocked_sc.status_code == 400

    # 6. Edit Brief & Export
    brief_updated = client.patch(
        f"/api/projects/{pid}/brief",
        headers=headers,
        json={
            "brief_summary": "Confirmed v1 storefront for UrbanWeave.",
            "exclusions": ["Native iOS/Android apps", "Multi-vendor seller onboarding"],
            "acceptance_criteria": ["UPI checkout works end-to-end on staging"],
        },
    ).json()
    assert brief_updated["brief_summary"] == "Confirmed v1 storefront for UrbanWeave."

    exported = client.get(f"/api/projects/{pid}/brief/export", headers=headers).json()
    assert "# Project Scope Brief: UrbanWeave Storefront" in exported["markdown"]

    # 7. Lock Baseline v1
    locked = client.post(f"/api/projects/{pid}/lock", headers=headers, json={"notes": "Signed off"}).json()
    assert locked["baseline_locked"] is True
    assert len(locked["baselines"]) == 1
    assert locked["baselines"][0]["version"] == 1

    # 8. Submit Scope Change Request (Additional Scope)
    sc_res = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Can we also allow local boutiques as marketplace sellers and add a loyalty wallet?"},
    ).json()
    latest_sc = sc_res["scope_changes"][0]
    assert latest_sc["classification"] == "Additional Scope"
    assert latest_sc["approval_status"] == "pending"
    assert latest_sc["extra_hours"] > 0
    # Baseline must NOT have changed prior to human approval
    assert len(sc_res["baselines"]) == 1

    # 9. Human approves Change Request -> creates Baseline v2
    decided = client.post(
        f"/api/projects/{pid}/scope-changes/{latest_sc['id']}/decision",
        headers=headers,
        json={"decision": "approved", "decision_note": "Client agreed to CR quote"},
    ).json()
    assert decided["scope_changes"][0]["approval_status"] == "approved"
    assert len(decided["baselines"]) == 2
    assert decided["baselines"][1]["version"] == 2


def test_live_llm_mocked_success_quote_verification_and_failure_handling(test_env, monkeypatch):
    client, settings = test_env
    settings.llm_provider = "groq"
    settings.llm_api_key = "gsk_mocked_server_side_test_key"
    settings.llm_model = "llama-3.3-70b-versatile"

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

    # Mock httpx.AsyncClient.post to simulate a valid LLM JSON response where AI tried to mark an unverified quote confirmed
    mock_llm_payload = {
        "brief_summary": "Appointment booking portal with Razorpay.",
        "constraints": ["Supports Razorpay checkout"],
        "requirements": [
            {
                "title": "Slot Booking Calendar",
                "description": "Booking slots for clinic visits.",
                "category": "feature",
                "quote": "slot booking calendar",
                "status": "confirmed",
                "base_hours": 14,
                "dep_buffer": 3,
                "dependency_note": "Concurrency lock for slots",
                "clarification_question": "What are clinic hours?",
                "clarification_priority": "medium",
            },
            {
                "title": "Hallucinated Mobile App",
                "description": "iOS app",
                "category": "feature",
                "quote": "iOS and Android native app",  # NOT in raw_text!
                "status": "confirmed",  # AI tried to mark confirmed, server MUST downgrade to unclear!
                "base_hours": 40,
                "dep_buffer": 5,
                "dependency_note": "Mobile build",
                "clarification_question": "Is mobile app needed?",
                "clarification_priority": "high",
            },
        ],
    }

    async def fake_post_success(self, url, headers=None, json=None):
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": __import__("json").dumps(mock_llm_payload)}}]},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_success)
    analyzed = client.post(f"/api/projects/{pid}/analyze", headers=headers).json()
    assert "Live AI (groq/llama-3.3-70b-versatile)" == analyzed["extraction_source"]
    slot_req = next(r for r in analyzed["requirements"] if r["title"] == "Slot Booking Calendar")
    hallucinated_req = next(r for r in analyzed["requirements"] if r["title"] == "Hallucinated Mobile App")
    assert slot_req["quote_verified"] is True
    assert slot_req["status"] == "confirmed"
    assert hallucinated_req["quote_verified"] is False
    assert hallucinated_req["status"] == "unclear"  # Conservative guardrail prevented silent confirmation

    # Now simulate LLM timeout -> must return structured 504 error cleanly
    async def fake_post_timeout(self, url, headers=None, json=None):
        raise httpx.ReadTimeout("Timed out")

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_timeout)
    err_res = client.post(f"/api/projects/{pid}/analyze", headers=headers)
    assert err_res.status_code == 504
    assert "timed out" in err_res.json()["error"]["message"].lower()

    # Simulate malformed JSON from LLM -> structured 502 error
    async def fake_post_bad_json(self, url, headers=None, json=None):
        return httpx.Response(200, json={"choices": [{"message": {"content": "NOT JSON"}}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post_bad_json)
    bad_json_res = client.post(f"/api/projects/{pid}/analyze", headers=headers)
    assert bad_json_res.status_code == 502
    assert "invalid json" in bad_json_res.json()["error"]["message"].lower()


def test_production_readiness_guards_and_postgres_url_normalization():
    # Normalize postgres:// and postgresql:// URLs to psycopg3
    s_pg = Settings(
        app_env="production",
        secret_key="x" * 48,
        database_url="postgresql://user:pass@ep-demo.neon.tech/scopepilot?sslmode=require",
    )
    assert s_pg.normalized_database_url.startswith("postgresql+psycopg://")
    s_pg.validate_production_readiness()

    s_legacy = Settings(
        app_env="production",
        secret_key="y" * 48,
        database_url="postgres://user:pass@ep-demo.neon.tech/scopepilot?sslmode=require",
    )
    assert s_legacy.normalized_database_url.startswith("postgresql+psycopg://")
    s_legacy.validate_production_readiness()

    # Reject insecure default secret key in production
    s_bad_key = Settings(
        app_env="production",
        secret_key="dev-insecure-change-me-in-production-32chars",
        database_url="postgresql://user:pass@ep-demo.neon.tech/scopepilot?sslmode=require",
    )
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        s_bad_key.validate_production_readiness()

    # Reject SQLite in production
    s_sqlite = Settings(
        app_env="production",
        secret_key="z" * 48,
        database_url="sqlite:///./scopepilot.db",
    )
    with pytest.raises(RuntimeError, match="PostgreSQL"):
        s_sqlite.validate_production_readiness()


def test_scope_change_classifications_and_defer_reject_decisions(test_env, monkeypatch):
    client, settings = test_env
    headers = _register_and_headers(client, "guardian@example.com")

    cloned = client.post("/api/projects/from-sample/healthy", headers=headers).json()
    pid = cloned["id"]
    locked = client.post(f"/api/projects/{pid}/lock", headers=headers, json={"notes": "v1"}).json()
    assert locked["baseline_locked"] is True

    # Heuristic Clarification
    clar = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Please change the button color and font copy on the clinic page."},
    ).json()
    assert clar["scope_changes"][0]["classification"] == "Clarification"

    # Reject decision keeps baseline unchanged
    rejected = client.post(
        f"/api/projects/{pid}/scope-changes/{clar['scope_changes'][0]['id']}/decision",
        headers=headers,
        json={"decision": "rejected", "decision_note": "Out of style guide"},
    ).json()
    assert rejected["scope_changes"][0]["approval_status"] == "rejected"
    assert len(rejected["baselines"]) == 1

    # Heuristic Needs Review -> Defer to Phase 2 keeps baseline unchanged & adds exclusion
    review = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Can we revisit the patient onboarding workflow structure?"},
    ).json()
    assert review["scope_changes"][0]["classification"] == "Needs Review"
    deferred = client.post(
        f"/api/projects/{pid}/scope-changes/{review['scope_changes'][0]['id']}/decision",
        headers=headers,
        json={"decision": "deferred", "decision_note": "Move to v2"},
    ).json()
    assert deferred["scope_changes"][0]["approval_status"] == "deferred"
    assert len(deferred["baselines"]) == 1
    assert any("Deferred Phase 2" in ex for ex in deferred["exclusions"])

    # Mocked Live LLM Already Included classification
    settings.llm_provider = "groq"
    settings.llm_api_key = "gsk_mocked_scope_change_key"

    async def fake_scope_llm(self, url, headers=None, json=None):
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": __import__("json").dumps(
                                {
                                    "classification": "Already Included",
                                    "explanation": "Slot booking calendar is already part of v1.",
                                    "detected_items": [
                                        {
                                            "feature": "Clinic slot calendar",
                                            "extra_hours": 0,
                                            "rationale": "Covered by Deliverable #2",
                                        }
                                    ],
                                    "suggested_reply": "Confirmed—this is already included in v1.",
                                }
                            )
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_scope_llm)
    inc = client.post(
        f"/api/projects/{pid}/scope-changes",
        headers=headers,
        json={"request_text": "Confirming that patients can pick a 30-minute clinic slot."},
    ).json()
    assert inc["scope_changes"][0]["classification"] == "Already Included"
    assert inc["scope_changes"][0]["extra_hours"] == 0.0
    assert inc["scope_changes"][0]["extra_min_cost"] == 0.0
