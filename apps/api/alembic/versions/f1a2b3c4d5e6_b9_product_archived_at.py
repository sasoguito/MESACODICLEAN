"""b9 soft-delete products with archived_at

Revision ID: f1a2b3c4d5e6
Revises: d5f1a9c38e21
Create Date: 2026-12-11 05:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f1a2b3c4d5e6"
down_revision: str | None = "d5f1a9c38e21"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "products",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
    )
    with op.batch_alter_table("products") as batch:
        batch.create_index(
            "ix_products_business_archived",
            ["business_id", "archived_at"],
            unique=False,
        )


def downgrade() -> None:
    with op.batch_alter_table("products") as batch:
        batch.drop_index("ix_products_business_archived")
    op.drop_column("products", "archived_at")
