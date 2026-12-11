"""p7 location whatsapp lockout

Revision ID: c4a8e1b27d90
Revises: ee9fe3321b66
Create Date: 2026-12-07 22:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4a8e1b27d90"
down_revision: str | None = "ee9fe3321b66"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TRIGGERS = (
    "daily_report",
    "codi_reconciled",
    "codi_not_received",
    "employee_no_go",
    "product_sold_out",
    "stock_low",
    "attendance_untrusted",
    "afternoon_summary",
    "attendance",
    "checkin",
    "cash_cut",
)


def _replace_trigger_check(quoted_triggers: str) -> None:
    bind = op.get_bind()
    check = f"trigger IN ({quoted_triggers})"
    if bind.dialect.name != "sqlite":
        # op.f evita el doble prefijo ck_<tabla>_ck_<tabla>_... en Postgres.
        op.drop_constraint(
            op.f("ck_notifications_trigger_valid"), "notifications", type_="check"
        )
        op.create_check_constraint(
            op.f("ck_notifications_trigger_valid"), "notifications", check
        )
        return
    op.execute("PRAGMA foreign_keys=OFF")
    op.drop_index("uq_notifications_dedupe", table_name="notifications")
    op.drop_index("ix_notifications_business_created", table_name="notifications")
    op.drop_index("ix_notifications_business_channel", table_name="notifications")
    op.rename_table("notifications", "notifications_p7_old")
    op.execute(
        f"""
        CREATE TABLE notifications (
            business_id CHAR(32) NOT NULL,
            "trigger" VARCHAR(32) NOT NULL,
            channel VARCHAR(16) NOT NULL,
            title VARCHAR(255) NOT NULL,
            body VARCHAR(1000) NOT NULL,
            payload JSON,
            dedupe_key VARCHAR(255) NOT NULL,
            status VARCHAR(16) DEFAULT 'pending' NOT NULL,
            attempts INTEGER DEFAULT '0' NOT NULL,
            read_at DATETIME,
            id CHAR(32) NOT NULL,
            created_at DATETIME DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
            updated_at DATETIME DEFAULT (CURRENT_TIMESTAMP) NOT NULL,
            CONSTRAINT pk_notifications PRIMARY KEY (id),
            CONSTRAINT ck_notifications_channel_valid CHECK (channel IN ('inbox', 'whatsapp')),
            CONSTRAINT ck_notifications_status_valid CHECK (status IN ('pending', 'read', 'sent', 'failed')),
            CONSTRAINT ck_notifications_trigger_valid CHECK ({check}),
            CONSTRAINT ck_notifications_attempts_non_negative CHECK (attempts >= 0),
            CONSTRAINT fk_notifications_business_id_businesses FOREIGN KEY(business_id)
                REFERENCES businesses (id) ON DELETE CASCADE
        )
        """
    )
    op.execute(
        """
        INSERT INTO notifications (
            business_id, "trigger", channel, title, body, payload, dedupe_key,
            status, attempts, read_at, id, created_at, updated_at
        )
        SELECT
            business_id, "trigger", channel, title, body, payload, dedupe_key,
            status, attempts, read_at, id, created_at, updated_at
        FROM notifications_p7_old
        """
    )
    op.drop_table("notifications_p7_old")
    op.create_index(
        "ix_notifications_business_channel",
        "notifications",
        ["business_id", "channel", "created_at"],
    )
    op.create_index(
        "ix_notifications_business_created",
        "notifications",
        ["business_id", "created_at"],
    )
    op.create_index("uq_notifications_dedupe", "notifications", ["dedupe_key"], unique=True)
    op.execute("PRAGMA foreign_keys=ON")


def upgrade() -> None:
    op.add_column("businesses", sa.Column("photo_url", sa.Text(), nullable=True))
    op.add_column("businesses", sa.Column("state", sa.String(length=128), nullable=True))
    op.add_column("businesses", sa.Column("postal_code", sa.String(length=10), nullable=True))
    op.add_column("businesses", sa.Column("whatsapp_number", sa.String(length=512), nullable=True))
    op.add_column("employees", sa.Column("whatsapp_number", sa.String(length=512), nullable=True))
    op.add_column(
        "employees",
        sa.Column("is_trusted", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column(
        "users",
        sa.Column("failed_login_attempts", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column("users", sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True))
    _replace_trigger_check(", ".join(f"'{item}'" for item in _TRIGGERS))


def downgrade() -> None:
    _replace_trigger_check(
        "'daily_report', 'codi_reconciled', 'codi_not_received', "
        "'employee_no_go', 'product_sold_out', 'attendance', 'checkin', 'cash_cut'"
    )
    op.drop_column("users", "locked_until")
    op.drop_column("users", "failed_login_attempts")
    op.drop_column("employees", "is_trusted")
    op.drop_column("employees", "whatsapp_number")
    op.drop_column("businesses", "whatsapp_number")
    op.drop_column("businesses", "postal_code")
    op.drop_column("businesses", "state")
    op.drop_column("businesses", "photo_url")
