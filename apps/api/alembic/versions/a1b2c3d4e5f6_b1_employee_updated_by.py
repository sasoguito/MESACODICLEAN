"""b1 employee updated_by_user_id for audit

Revision ID: a1b2c3d4e5f6
Revises: f1a2b3c4d5e6
Create Date: 2026-12-11 06:10:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a1b2c3d4e5f6"
down_revision: str | None = "f1a2b3c4d5e6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "employees",
        sa.Column("updated_by_user_id", sa.Uuid(), nullable=True),
    )
    with op.batch_alter_table("employees") as batch:
        batch.create_foreign_key(
            "fk_employees_updated_by_user_id_users",
            "users",
            ["updated_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("employees") as batch:
        batch.drop_constraint(
            "fk_employees_updated_by_user_id_users", type_="foreignkey"
        )
    op.drop_column("employees", "updated_by_user_id")
