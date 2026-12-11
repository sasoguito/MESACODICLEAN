import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_db
from app.core.rate_limit import RateLimiter, RateLimitExceeded
from app.core.security import decode_access_token
from app.models.employee import Employee
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Principal:
    user: User
    business_id: uuid.UUID
    role: str
    employee: Employee | None = None


def _unauthorized(detail: str = "TOKEN_INVALIDO") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_principal(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Principal:
    if credentials is None or not credentials.credentials:
        raise _unauthorized("TOKEN_REQUERIDO")

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(str(payload["sub"]))
        token_business_id = uuid.UUID(str(payload["business_id"]))
        token_role = str(payload["role"])
    except (jwt.PyJWTError, KeyError, ValueError, TypeError) as exc:
        raise _unauthorized() from exc

    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise _unauthorized("USUARIO_INACTIVO")
    if user.business_id != token_business_id or user.role != token_role:
        raise _unauthorized("TOKEN_INCONSISTENTE")

    employee: Employee | None = None
    if user.role == "employee":
        if user.employee_id is None:
            raise _unauthorized("EMPLEADO_NO_VINCULADO")
        employee = await db.get(Employee, user.employee_id)
        if employee is None or employee.business_id != user.business_id:
            raise _unauthorized("EMPLEADO_NO_VINCULADO")
        if employee.status != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="EMPLOYEE_INACTIVE",
            )

    return Principal(
        user=user,
        business_id=user.business_id,
        role=user.role,
        employee=employee,
    )


async def require_owner(
    principal: Principal = Depends(get_current_principal),
) -> Principal:
    if principal.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SOLO_DUENO",
        )
    return principal


def get_rate_limiter(request: Request) -> RateLimiter:
    limiter = getattr(request.app.state, "rate_limiter", None)
    if limiter is None:
        settings = get_settings()
        limiter = RateLimiter(
            limit=settings.rate_limit_login_attempts,
            window_seconds=settings.rate_limit_window_seconds,
            redis_url=settings.redis_url,
        )
        request.app.state.rate_limiter = limiter
    return limiter


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


async def enforce_rate_limit(limiter: RateLimiter, key: str) -> None:
    try:
        await limiter.hit(key)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="DEMASIADOS_INTENTOS",
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc
