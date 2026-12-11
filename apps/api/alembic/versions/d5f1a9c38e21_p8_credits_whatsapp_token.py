"""p8 credits and whatsapp token

Revision ID: d5f1a9c38e21
Revises: c4a8e1b27d90
Create Date: 2026-12-08 00:40:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d5f1a9c38e21"
down_revision: str | None = "c4a8e1b27d90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "businesses",
        sa.Column("whatsapp_api_token", sa.String(length=1024), nullable=True),
    )
    with op.batch_alter_table("employees") as batch:
        batch.alter_column(
            "photo_url",
            existing_type=sa.String(length=500),
            type_=sa.Text(),
            existing_nullable=True,
        )
    with op.batch_alter_table("products") as batch:
        batch.alter_column(
            "photo_url",
            existing_type=sa.String(length=500),
            type_=sa.Text(),
            existing_nullable=True,
        )
    op.create_table(
        "credits",
        sa.Column("business_id", sa.Uuid(), nullable=False),
        sa.Column("stall_id", sa.Uuid(), nullable=True),
        sa.Column("customer_name", sa.String(length=120), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="pending", nullable=False),
        sa.Column("note", sa.String(length=500), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.CheckConstraint("status IN ('pending', 'paid')", name=op.f("ck_credits_status_valid")),
        sa.CheckConstraint("amount_cents > 0", name=op.f("ck_credits_amount_positive")),
        sa.ForeignKeyConstraint(
            ["business_id"],
            ["businesses.id"],
            name=op.f("fk_credits_business_id_businesses"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["stall_id"],
            ["stalls.id"],
            name=op.f("fk_credits_stall_id_stalls"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_credits")),
    )
    op.create_index(
        "ix_credits_business_status",
        "credits",
        ["business_id", "status", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_credits_business_status", table_name="credits")
    op.drop_table("credits")
    with op.batch_alter_table("products") as batch:
        batch.alter_column(
            "photo_url",
            existing_type=sa.Text(),
            type_=sa.String(length=500),
            existing_nullable=True,
        )
    with op.batch_alter_table("employees") as batch:
        batch.alter_column(
            "photo_url",
            existing_type=sa.Text(),
            type_=sa.String(length=500),
            existing_nullable=True,
        )
    op.drop_column("businesses", "whatsapp_api_token")
