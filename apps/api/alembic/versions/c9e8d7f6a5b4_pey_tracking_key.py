"""Add Banxico tracking_key on payment_intents

Revision ID: c9e8d7f6a5b4
Revises: a1b2c3d4e5f6
Create Date: 2026-12-11 18:55:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c9e8d7f6a5b4"
down_revision: str | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "payment_intents",
        sa.Column("tracking_key", sa.String(length=128), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("payment_intents", "tracking_key")
