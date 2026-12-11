from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.business import Business
from app.models.employee import Employee
from app.models.inventory_movement import InventoryMovement
from app.models.user import User
from app.schemas.inventory import InventoryMovementOut


async def actor_names_for_users(
    db: AsyncSession,
    user_ids: set[uuid.UUID],
) -> dict[uuid.UUID, str | None]:
    if not user_ids:
        return {}

    users = (
        await db.scalars(select(User).where(User.id.in_(user_ids)))
    ).all()
    employee_ids = {
        user.employee_id for user in users if user.employee_id is not None
    }
    business_ids = {
        user.business_id for user in users if user.role == "owner"
    }

    employees_by_id: dict[uuid.UUID, Employee] = {}
    if employee_ids:
        employees = (
            await db.scalars(select(Employee).where(Employee.id.in_(employee_ids)))
        ).all()
        employees_by_id = {employee.id: employee for employee in employees}

    businesses_by_id: dict[uuid.UUID, Business] = {}
    if business_ids:
        businesses = (
            await db.scalars(select(Business).where(Business.id.in_(business_ids)))
        ).all()
        businesses_by_id = {business.id: business for business in businesses}

    names: dict[uuid.UUID, str | None] = {}
    for user in users:
        if user.role == "employee" and user.employee_id is not None:
            employee = employees_by_id.get(user.employee_id)
            names[user.id] = (
                employee.nickname or employee.full_name
                if employee is not None
                else None
            )
        elif user.role == "owner":
            business = businesses_by_id.get(user.business_id)
            names[user.id] = business.owner_name if business is not None else None
        else:
            names[user.id] = None
    return names


async def movement_out(
    db: AsyncSession,
    movement: InventoryMovement,
) -> InventoryMovementOut:
    actor_name: str | None = None
    if movement.created_by_user_id is not None:
        names = await actor_names_for_users(db, {movement.created_by_user_id})
        actor_name = names.get(movement.created_by_user_id)
    base = InventoryMovementOut.model_validate(movement)
    return base.model_copy(update={"actor_name": actor_name})


async def movements_out(
    db: AsyncSession,
    movements: list[InventoryMovement],
) -> list[InventoryMovementOut]:
    user_ids = {
        movement.created_by_user_id
        for movement in movements
        if movement.created_by_user_id is not None
    }
    names = await actor_names_for_users(db, user_ids)
    result: list[InventoryMovementOut] = []
    for movement in movements:
        actor_name = (
            names.get(movement.created_by_user_id)
            if movement.created_by_user_id is not None
            else None
        )
        base = InventoryMovementOut.model_validate(movement)
        result.append(base.model_copy(update={"actor_name": actor_name}))
    return result
