"""p3 cash sales day sessions and offline sync

Revision ID: b7f3c9d1e2a4
Revises: 8a62f7e4a46a
Create Date: 2026-12-07 10:15:00.000000

"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = 'b7f3c9d1e2a4'
down_revision: str | None = '8a62f7e4a46a'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table('day_sessions',
    sa.Column('business_id', sa.Uuid(), nullable=False),
    sa.Column('stall_id', sa.Uuid(), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='open', nullable=False),
    sa.Column('opening_cash_cents', sa.Integer(), server_default='0', nullable=False),
    sa.Column('opened_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('closed_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('closed_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.CheckConstraint("status IN ('open', 'closed')", name=op.f('ck_day_sessions_status_valid')),
    sa.CheckConstraint('opening_cash_cents >= 0', name=op.f('ck_day_sessions_opening_cash_non_negative')),
    sa.ForeignKeyConstraint(['business_id'], ['businesses.id'], name=op.f('fk_day_sessions_business_id_businesses'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['closed_by_user_id'], ['users.id'], name=op.f('fk_day_sessions_closed_by_user_id_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['opened_by_user_id'], ['users.id'], name=op.f('fk_day_sessions_opened_by_user_id_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['stall_id'], ['stalls.id'], name=op.f('fk_day_sessions_stall_id_stalls'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_day_sessions'))
    )
    with op.batch_alter_table('day_sessions', schema=None) as batch_op:
        batch_op.create_index('ix_day_sessions_business_created', ['business_id', 'created_at'], unique=False)
        batch_op.create_index('ix_day_sessions_business_stall_created', ['business_id', 'stall_id', 'created_at'], unique=False)
        batch_op.create_index(
            'uq_day_sessions_open_stall',
            ['stall_id'],
            unique=True,
            sqlite_where=sa.text("status = 'open'"),
            postgresql_where=sa.text("status = 'open'"),
        )

    op.create_table('sales',
    sa.Column('business_id', sa.Uuid(), nullable=False),
    sa.Column('stall_id', sa.Uuid(), nullable=False),
    sa.Column('day_session_id', sa.Uuid(), nullable=False),
    sa.Column('employee_id', sa.Uuid(), nullable=True),
    sa.Column('created_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('folio', sa.String(length=16), nullable=False),
    sa.Column('folio_number', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=16), server_default='paid', nullable=False),
    sa.Column('payment_method', sa.String(length=16), server_default='cash', nullable=False),
    sa.Column('subtotal_cents', sa.Integer(), nullable=False),
    sa.Column('total_cents', sa.Integer(), nullable=False),
    sa.Column('amount_received_cents', sa.Integer(), nullable=False),
    sa.Column('change_cents', sa.Integer(), nullable=False),
    sa.Column('idempotency_key', sa.String(length=64), nullable=False),
    sa.Column('request_hash', sa.String(length=64), nullable=False),
    sa.Column('is_offline', sa.Boolean(), server_default=sa.false(), nullable=False),
    sa.Column('client_created_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.CheckConstraint('change_cents = amount_received_cents - total_cents', name=op.f('ck_sales_change_consistent')),
    sa.CheckConstraint('change_cents >= 0', name=op.f('ck_sales_change_non_negative')),
    sa.CheckConstraint('folio_number >= 1', name=op.f('ck_sales_folio_number_positive')),
    sa.CheckConstraint("payment_method IN ('cash', 'codi', 'card')", name=op.f('ck_sales_payment_method_valid')),
    sa.CheckConstraint('amount_received_cents >= 0', name=op.f('ck_sales_received_non_negative')),
    sa.CheckConstraint("status IN ('pending', 'paid', 'por_conciliar', 'cancelled')", name=op.f('ck_sales_status_valid')),
    sa.CheckConstraint('subtotal_cents >= 0', name=op.f('ck_sales_subtotal_non_negative')),
    sa.CheckConstraint('total_cents = subtotal_cents', name=op.f('ck_sales_total_matches_subtotal')),
    sa.CheckConstraint('total_cents >= 0', name=op.f('ck_sales_total_non_negative')),
    sa.ForeignKeyConstraint(['business_id'], ['businesses.id'], name=op.f('fk_sales_business_id_businesses'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], name=op.f('fk_sales_created_by_user_id_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['day_session_id'], ['day_sessions.id'], name=op.f('fk_sales_day_session_id_day_sessions'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['employee_id'], ['employees.id'], name=op.f('fk_sales_employee_id_employees'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['stall_id'], ['stalls.id'], name=op.f('fk_sales_stall_id_stalls'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sales')),
    sa.UniqueConstraint('business_id', 'folio', name='sale_business_folio'),
    sa.UniqueConstraint('business_id', 'folio_number', name='sale_business_folio_number'),
    sa.UniqueConstraint('business_id', 'idempotency_key', name='sale_business_idempotency')
    )
    with op.batch_alter_table('sales', schema=None) as batch_op:
        batch_op.create_index('ix_sales_business_created', ['business_id', 'created_at'], unique=False)
        batch_op.create_index('ix_sales_business_session_created', ['business_id', 'day_session_id', 'created_at'], unique=False)
        batch_op.create_index('ix_sales_business_stall_created', ['business_id', 'stall_id', 'created_at'], unique=False)

    op.create_table('sale_items',
    sa.Column('business_id', sa.Uuid(), nullable=False),
    sa.Column('sale_id', sa.Uuid(), nullable=False),
    sa.Column('product_id', sa.Uuid(), nullable=True),
    sa.Column('product_name', sa.String(length=255), nullable=False),
    sa.Column('unit_price_cents', sa.Integer(), nullable=False),
    sa.Column('quantity', sa.Integer(), nullable=False),
    sa.Column('line_total_cents', sa.Integer(), nullable=False),
    sa.Column('returned_quantity', sa.Integer(), server_default='0', nullable=False),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.CheckConstraint('line_total_cents >= 0', name=op.f('ck_sale_items_line_total_non_negative')),
    sa.CheckConstraint('quantity > 0', name=op.f('ck_sale_items_quantity_positive')),
    sa.CheckConstraint('returned_quantity >= 0 AND returned_quantity <= quantity', name=op.f('ck_sale_items_returned_quantity_valid')),
    sa.CheckConstraint('unit_price_cents >= 0', name=op.f('ck_sale_items_unit_price_non_negative')),
    sa.ForeignKeyConstraint(['business_id'], ['businesses.id'], name=op.f('fk_sale_items_business_id_businesses'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_sale_items_product_id_products'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['sale_id'], ['sales.id'], name=op.f('fk_sale_items_sale_id_sales'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sale_items'))
    )
    with op.batch_alter_table('sale_items', schema=None) as batch_op:
        batch_op.create_index('ix_sale_items_business_product', ['business_id', 'product_id'], unique=False)
        batch_op.create_index('ix_sale_items_business_sale', ['business_id', 'sale_id'], unique=False)

    op.create_table('sale_returns',
    sa.Column('business_id', sa.Uuid(), nullable=False),
    sa.Column('sale_id', sa.Uuid(), nullable=False),
    sa.Column('sale_item_id', sa.Uuid(), nullable=False),
    sa.Column('product_id', sa.Uuid(), nullable=True),
    sa.Column('stall_id', sa.Uuid(), nullable=False),
    sa.Column('quantity', sa.Integer(), nullable=False),
    sa.Column('refund_cents', sa.Integer(), nullable=False),
    sa.Column('reason', sa.String(length=255), nullable=False),
    sa.Column('restocked', sa.Boolean(), server_default=sa.true(), nullable=False),
    sa.Column('created_by_user_id', sa.Uuid(), nullable=True),
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.CheckConstraint('quantity > 0', name=op.f('ck_sale_returns_quantity_positive')),
    sa.CheckConstraint('refund_cents >= 0', name=op.f('ck_sale_returns_refund_non_negative')),
    sa.ForeignKeyConstraint(['business_id'], ['businesses.id'], name=op.f('fk_sale_returns_business_id_businesses'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], name=op.f('fk_sale_returns_created_by_user_id_users'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['product_id'], ['products.id'], name=op.f('fk_sale_returns_product_id_products'), ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['sale_id'], ['sales.id'], name=op.f('fk_sale_returns_sale_id_sales'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['sale_item_id'], ['sale_items.id'], name=op.f('fk_sale_returns_sale_item_id_sale_items'), ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['stall_id'], ['stalls.id'], name=op.f('fk_sale_returns_stall_id_stalls'), ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_sale_returns'))
    )
    with op.batch_alter_table('sale_returns', schema=None) as batch_op:
        batch_op.create_index('ix_sale_returns_business_created', ['business_id', 'created_at'], unique=False)
        batch_op.create_index('ix_sale_returns_business_sale', ['business_id', 'sale_id'], unique=False)

    with op.batch_alter_table('inventory_movements', schema=None) as batch_op:
        batch_op.add_column(sa.Column('sale_id', sa.Uuid(), nullable=True))
        batch_op.alter_column(
            'reason',
            existing_type=sa.String(length=32),
            type_=sa.String(length=255),
            existing_nullable=True,
        )
        batch_op.drop_constraint(op.f('ck_inventory_movements_type_valid'), type_='check')
        batch_op.create_check_constraint(
            op.f('ck_inventory_movements_type_valid'),
            "movement_type IN ('entrada', 'venta', 'merma', 'devolucion')",
        )
        batch_op.create_foreign_key(
            op.f('fk_inventory_movements_sale_id_sales'),
            'sales',
            ['sale_id'],
            ['id'],
            ondelete='SET NULL',
        )


def downgrade() -> None:
    with op.batch_alter_table('inventory_movements', schema=None) as batch_op:
        batch_op.drop_constraint(op.f('fk_inventory_movements_sale_id_sales'), type_='foreignkey')
        batch_op.drop_constraint(op.f('ck_inventory_movements_type_valid'), type_='check')
        batch_op.create_check_constraint(
            op.f('ck_inventory_movements_type_valid'),
            "movement_type IN ('entrada', 'merma', 'devolucion')",
        )
        batch_op.alter_column(
            'reason',
            existing_type=sa.String(length=255),
            type_=sa.String(length=32),
            existing_nullable=True,
        )
        batch_op.drop_column('sale_id')

    with op.batch_alter_table('sale_returns', schema=None) as batch_op:
        batch_op.drop_index('ix_sale_returns_business_sale')
        batch_op.drop_index('ix_sale_returns_business_created')

    op.drop_table('sale_returns')
    with op.batch_alter_table('sale_items', schema=None) as batch_op:
        batch_op.drop_index('ix_sale_items_business_sale')
        batch_op.drop_index('ix_sale_items_business_product')

    op.drop_table('sale_items')
    with op.batch_alter_table('sales', schema=None) as batch_op:
        batch_op.drop_index('ix_sales_business_stall_created')
        batch_op.drop_index('ix_sales_business_session_created')
        batch_op.drop_index('ix_sales_business_created')

    op.drop_table('sales')
    with op.batch_alter_table('day_sessions', schema=None) as batch_op:
        batch_op.drop_index(
            'uq_day_sessions_open_stall',
            sqlite_where=sa.text("status = 'open'"),
            postgresql_where=sa.text("status = 'open'"),
        )
        batch_op.drop_index('ix_day_sessions_business_stall_created')
        batch_op.drop_index('ix_day_sessions_business_created')

    op.drop_table('day_sessions')
