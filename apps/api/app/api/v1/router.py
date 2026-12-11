from fastapi import APIRouter

from app.api.v1 import (
    attendance,
    auth,
    businesses,
    cash_cuts,
    credits,
    day_sessions,
    employees,
    expenses,
    integrations,
    inventory,
    notifications,
    payments,
    products,
    reports,
    sales,
    stalls,
    stock,
)

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(businesses.router, prefix="/businesses", tags=["businesses"])
api_router.include_router(employees.router, prefix="/employees", tags=["employees"])
api_router.include_router(stalls.router, prefix="/stalls", tags=["stalls"])
api_router.include_router(products.router, prefix="/products", tags=["products"])
api_router.include_router(stock.router, prefix="/stock", tags=["stock"])
api_router.include_router(inventory.router, prefix="/inventory", tags=["inventory"])
api_router.include_router(expenses.router, prefix="/expenses", tags=["expenses"])
api_router.include_router(credits.router, prefix="/credits", tags=["credits"])
api_router.include_router(
    day_sessions.router,
    prefix="/day-sessions",
    tags=["day-sessions"],
)
api_router.include_router(sales.router, prefix="/sales", tags=["sales"])
api_router.include_router(reports.router, prefix="/reports", tags=["reports"])
api_router.include_router(
    integrations.router,
    prefix="/integrations",
    tags=["integrations"],
)
api_router.include_router(
    payments.router,
    prefix="/payments",
    tags=["payments"],
)
api_router.include_router(
    cash_cuts.router,
    prefix="/cash-cuts",
    tags=["cash-cuts"],
)
api_router.include_router(
    attendance.router,
    prefix="/attendance",
    tags=["attendance"],
)
api_router.include_router(
    notifications.router,
    prefix="/notifications",
    tags=["notifications"],
)
