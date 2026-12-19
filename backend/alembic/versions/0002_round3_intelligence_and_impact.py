"""Round 3 intelligence, effort breakdown, baseline snapshots, and impact history.

Revision ID: 0002_round3_intelligence
Revises: 0001_initial_schema
Create Date: 2026-12-19
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_round3_intelligence"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Projects
    op.add_column("projects", sa.Column("project_category", sa.String(length=40), nullable=False, server_default="web_app"))
    op.add_column("projects", sa.Column("revision_limit", sa.Integer(), nullable=False, server_default="2"))
    op.add_column("projects", sa.Column("revision_buffer_pct", sa.Float(), nullable=False, server_default="10.0"))
    op.add_column("projects", sa.Column("contingency_buffer_pct", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("projects", sa.Column("contradictions_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))

    # Requirements
    op.add_column("requirements", sa.Column("req_code", sa.String(length=24), nullable=False, server_default="REQ-01"))
    op.add_column("requirements", sa.Column("complexity", sa.String(length=16), nullable=False, server_default="medium"))
    op.add_column("requirements", sa.Column("confidence", sa.Float(), nullable=False, server_default="0.6"))
    op.add_column("requirements", sa.Column("evidence_strength", sa.String(length=16), nullable=False, server_default="moderate"))
    op.add_column("requirements", sa.Column("effort_breakdown_json", sa.JSON(), nullable=False, server_default=sa.text("'{}'")))
    op.add_column("requirements", sa.Column("dependencies_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
    op.add_column("requirements", sa.Column("history_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))

    # Scope baselines
    op.add_column("scope_baselines", sa.Column("requirements_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
    op.add_column("scope_baselines", sa.Column("assumptions_json", sa.JSON(), nullable=False, server_default=sa.text("'{}'")))
    op.add_column("scope_baselines", sa.Column("dependencies_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
    op.add_column("scope_baselines", sa.Column("acceptance_criteria_json", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
    op.add_column("scope_baselines", sa.Column("revision_limit", sa.Integer(), nullable=False, server_default="2"))
    op.add_column("scope_baselines", sa.Column("offered_budget", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("scope_baselines", sa.Column("requested_deadline_days", sa.Integer(), nullable=False, server_default="14"))
    op.add_column("scope_baselines", sa.Column("realistic_working_days", sa.Integer(), nullable=False, server_default="0"))

    # Scope change records
    op.add_column("scope_change_records", sa.Column("baseline_version", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("scope_change_records", sa.Column("resulting_baseline_version", sa.Integer(), nullable=True))
    op.add_column("scope_change_records", sa.Column("related_baseline_requirement", sa.Text(), nullable=False, server_default=""))
    op.add_column("scope_change_records", sa.Column("supporting_evidence", sa.Text(), nullable=False, server_default=""))
    op.add_column("scope_change_records", sa.Column("uncertainty", sa.Text(), nullable=False, server_default=""))
    op.add_column("scope_change_records", sa.Column("revised_total_hours", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("scope_change_records", sa.Column("revised_min_cost", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("scope_change_records", sa.Column("revised_max_cost", sa.Float(), nullable=False, server_default="0.0"))
    op.add_column("scope_change_records", sa.Column("revised_working_days", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("scope_change_records", sa.Column("revised_calendar_days", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("scope_change_records", sa.Column("revised_proposal_text", sa.Text(), nullable=False, server_default=""))
    op.add_column("scope_change_records", sa.Column("clarification_request_text", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("scope_change_records", "clarification_request_text")
    op.drop_column("scope_change_records", "revised_proposal_text")
    op.drop_column("scope_change_records", "revised_calendar_days")
    op.drop_column("scope_change_records", "revised_working_days")
    op.drop_column("scope_change_records", "revised_max_cost")
    op.drop_column("scope_change_records", "revised_min_cost")
    op.drop_column("scope_change_records", "revised_total_hours")
    op.drop_column("scope_change_records", "uncertainty")
    op.drop_column("scope_change_records", "supporting_evidence")
    op.drop_column("scope_change_records", "related_baseline_requirement")
    op.drop_column("scope_change_records", "resulting_baseline_version")
    op.drop_column("scope_change_records", "baseline_version")

    op.drop_column("scope_baselines", "realistic_working_days")
    op.drop_column("scope_baselines", "requested_deadline_days")
    op.drop_column("scope_baselines", "offered_budget")
    op.drop_column("scope_baselines", "revision_limit")
    op.drop_column("scope_baselines", "acceptance_criteria_json")
    op.drop_column("scope_baselines", "dependencies_json")
    op.drop_column("scope_baselines", "assumptions_json")
    op.drop_column("scope_baselines", "requirements_json")

    op.drop_column("requirements", "history_json")
    op.drop_column("requirements", "dependencies_json")
    op.drop_column("requirements", "effort_breakdown_json")
    op.drop_column("requirements", "evidence_strength")
    op.drop_column("requirements", "confidence")
    op.drop_column("requirements", "complexity")
    op.drop_column("requirements", "req_code")

    op.drop_column("projects", "contradictions_json")
    op.drop_column("projects", "contingency_buffer_pct")
    op.drop_column("projects", "revision_buffer_pct")
    op.drop_column("projects", "revision_limit")
    op.drop_column("projects", "project_category")
