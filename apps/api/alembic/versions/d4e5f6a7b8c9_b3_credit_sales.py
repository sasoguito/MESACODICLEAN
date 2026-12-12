"""B3 credit sales: payment_method credit + credits.sale_id

Revision ID: d4e5f6a7b8c9
Revises: c9e8d7f6a5b4
Create Date: 2026-12-12 03:20:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d4e5f6a7b8c9"
down_revision: str | None = "c9e8d7f6a5b4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("sales") as batch:
        # op.f keeps the literal name from p3 create (avoids ck_sales_ck_sales_…).
        batch.drop_constraint(op.f("ck_sales_payment_method_valid"), type_="check")
        batch.create_check_constraint(
            op.f("ck_sales_payment_method_valid"),
            "payment_method IN ('cash', 'codi', 'card', 'credit')",
        )
        batch.drop_constraint(op.f("ck_sales_change_consistent"), type_="check")
        batch.drop_constraint(op.f("ck_sales_change_non_negative"), type_="check")
        batch.create_check_constraint(
            op.f("ck_sales_change_rules"),
            "("
            "payment_method = 'credit' AND amount_received_cents = 0 AND change_cents = 0"
            ") OR ("
            "payment_method != 'credit' AND change_cents >= 0 "
            "AND change_cents = amount_received_cents - total_cents"
            ")",
        )

    with op.batch_alter_table("credits") as batch:
        batch.add_column(sa.Column("sale_id", sa.Uuid(), nullable=True))
        batch.add_column(sa.Column("customer_phone", sa.String(length=32), nullable=True))
        batch.add_column(
            sa.Column("collected_payment_method", sa.String(length=16), nullable=True)
        )
        batch.add_column(
            sa.Column("pay_idempotency_key", sa.String(length=64), nullable=True)
        )
        batch.create_foreign_key(
            op.f("fk_credits_sale_id_sales"),
            "sales",
            ["sale_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch.create_index(
            "ix_credits_business_sale",
            ["business_id", "sale_id"],
            unique=False,
        )
        batch.create_check_constraint(
            op.f("ck_credits_collected_payment_method_valid"),
            "collected_payment_method IS NULL OR "
            "collected_payment_method IN ('cash', 'codi')",
        )


def downgrade() -> None:
    with op.batch_alter_table("credits") as batch:
        batch.drop_constraint(
            op.f("ck_credits_collected_payment_method_valid"), type_="check"
        )
        batch.drop_index("ix_credits_business_sale")
        batch.drop_constraint(op.f("fk_credits_sale_id_sales"), type_="foreignkey")
        batch.drop_column("pay_idempotency_key")
        batch.drop_column("collected_payment_method")
        batch.drop_column("customer_phone")
        batch.drop_column("sale_id")

    with op.batch_alter_table("sales") as batch:
        batch.drop_constraint(op.f("ck_sales_change_rules"), type_="check")
        batch.create_check_constraint(
            op.f("ck_sales_change_non_negative"),
            "change_cents >= 0",
        )
        batch.create_check_constraint(
            op.f("ck_sales_change_consistent"),
            "change_cents = amount_received_cents - total_cents",
        )
        batch.drop_constraint(op.f("ck_sales_payment_method_valid"), type_="check")
        batch.create_check_constraint(
            op.f("ck_sales_payment_method_valid"),
            "payment_method IN ('cash', 'codi', 'card')",
        )
