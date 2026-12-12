"""Initial ScopePilot schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-12
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "projects",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner_id", sa.String(length=36), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("client_name", sa.String(length=160), nullable=False),
        sa.Column("project_context", sa.String(length=500), nullable=False),
        sa.Column("raw_text", sa.Text(), nullable=False),
        sa.Column("offered_budget", sa.Float(), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False),
        sa.Column("deadline_days", sa.Integer(), nullable=False),
        sa.Column("experience_tier", sa.String(length=16), nullable=False),
        sa.Column("available_hours_per_day", sa.Float(), nullable=False),
        sa.Column("custom_hourly_rate", sa.Float(), nullable=True),
        sa.Column("constraints_json", sa.JSON(), nullable=False),
        sa.Column("exclusions_json", sa.JSON(), nullable=False),
        sa.Column("brief_summary", sa.Text(), nullable=False),
        sa.Column("responsibilities_json", sa.JSON(), nullable=False),
        sa.Column("acceptance_criteria_json", sa.JSON(), nullable=False),
        sa.Column("extraction_source", sa.String(length=160), nullable=False),
        sa.Column("extraction_notes", sa.Text(), nullable=True),
        sa.Column("baseline_locked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_projects_owner_id", "projects", ["owner_id"], unique=False)

    op.create_table(
        "requirements",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("title", sa.String(length=240), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=32), nullable=False),
        sa.Column("quote", sa.Text(), nullable=False),
        sa.Column("quote_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("base_hours", sa.Float(), nullable=False),
        sa.Column("dep_buffer", sa.Float(), nullable=False),
        sa.Column("included", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("dependency_note", sa.Text(), nullable=False),
        sa.Column("clarification_question", sa.Text(), nullable=False),
        sa.Column("clarification_priority", sa.String(length=16), nullable=False),
        sa.Column("client_answer", sa.Text(), nullable=True),
        sa.Column("answer_applied", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_requirements_project_id", "requirements", ["project_id"], unique=False)

    op.create_table(
        "scope_baselines",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deliverables_json", sa.JSON(), nullable=False),
        sa.Column("exclusions_json", sa.JSON(), nullable=False),
        sa.Column("min_hours", sa.Float(), nullable=False),
        sa.Column("expected_hours", sa.Float(), nullable=False),
        sa.Column("max_hours", sa.Float(), nullable=False),
        sa.Column("min_cost", sa.Float(), nullable=False),
        sa.Column("expected_cost", sa.Float(), nullable=False),
        sa.Column("max_cost", sa.Float(), nullable=False),
        sa.Column("realistic_calendar_days", sa.Integer(), nullable=False),
        sa.Column("currency", sa.String(length=8), nullable=False),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scope_baselines_project_id", "scope_baselines", ["project_id"], unique=False)

    op.create_table(
        "scope_change_records",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("project_id", sa.String(length=36), nullable=False),
        sa.Column("baseline_id", sa.String(length=36), nullable=True),
        sa.Column("request_text", sa.Text(), nullable=False),
        sa.Column("classification", sa.String(length=32), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("detected_items_json", sa.JSON(), nullable=False),
        sa.Column("extra_hours", sa.Float(), nullable=False),
        sa.Column("extra_min_cost", sa.Float(), nullable=False),
        sa.Column("extra_max_cost", sa.Float(), nullable=False),
        sa.Column("extra_days", sa.Integer(), nullable=False),
        sa.Column("suggested_reply", sa.Text(), nullable=False),
        sa.Column("analysis_source", sa.String(length=120), nullable=False),
        sa.Column("approval_status", sa.String(length=24), nullable=False),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["baseline_id"], ["scope_baselines.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_scope_change_records_project_id", "scope_change_records", ["project_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_scope_change_records_project_id", table_name="scope_change_records")
    op.drop_table("scope_change_records")
    op.drop_index("ix_scope_baselines_project_id", table_name="scope_baselines")
    op.drop_table("scope_baselines")
    op.drop_index("ix_requirements_project_id", table_name="requirements")
    op.drop_table("requirements")
    op.drop_index("ix_projects_owner_id", table_name="projects")
    op.drop_table("projects")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
