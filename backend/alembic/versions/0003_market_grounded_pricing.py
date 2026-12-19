"""Add market-grounded pricing fields to projects table.

Revision ID: 0003_market_grounded_pricing
Revises: 0002_round3_intelligence
Create Date: 2026-12-19
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_market_grounded_pricing"
down_revision: Union[str, None] = "0002_round3_intelligence"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("projects") as batch_op:
        batch_op.add_column(
            sa.Column("developer_location", sa.String(length=8), nullable=False, server_default="IN")
        )
        batch_op.add_column(
            sa.Column("client_location", sa.String(length=16), nullable=False, server_default="IN")
        )
        batch_op.add_column(
            sa.Column("market_segment", sa.String(length=24), nullable=False, server_default="domestic")
        )
        batch_op.add_column(
            sa.Column("pricing_mode", sa.String(length=24), nullable=False, server_default="multi_role_team")
        )

    # Backfill existing pre-0003 projects consistently based on their legacy currency
    op.execute(
        sa.text(
            "UPDATE projects SET developer_location = 'US', client_location = 'US', market_segment = 'domestic' "
            "WHERE currency = 'USD'"
        )
    )
    op.execute(
        sa.text(
            "UPDATE projects SET developer_location = 'GB', client_location = 'GB', market_segment = 'domestic' "
            "WHERE currency = 'GBP'"
        )
    )
    op.execute(
        sa.text(
            "UPDATE projects SET developer_location = 'US', client_location = 'GLOBAL', market_segment = 'international' "
            "WHERE currency = 'EUR'"
        )
    )


def downgrade() -> None:
    with op.batch_alter_table("projects") as batch_op:
        batch_op.drop_column("pricing_mode")
        batch_op.drop_column("market_segment")
        batch_op.drop_column("client_location")
        batch_op.drop_column("developer_location")
