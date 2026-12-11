import logging
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    Principal,
    client_ip,
    enforce_rate_limit,
    get_current_principal,
    get_rate_limiter,
    require_owner,
)
from app.core.config import get_settings
from app.core.crypto import encrypt_secret
from app.core.db import get_db
from app.core.security import (
    create_access_token,
    hash_password,
    hash_refresh_token,
    new_refresh_token,
    verify_password,
)
from app.models.business import Business
from app.models.employee import Employee
from app.models.pey_integration import PeyIntegration
from app.models.refresh_token import RefreshToken
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    EmployeeLoginRequest,
    LoginRequest,
    LogoutRequest,
    MeResponse,
    OwnerRegisterRequest,
    RefreshRequest,
    TokenPair,
    UpdateMeRequest,
    UserOut,
)
from app.schemas.employee import EmployeeOut
from app.services.payments import get_integration
from app.services.pey_onboarding import business_out

router = APIRouter()
logger = logging.getLogger("mesa.auth")


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


async def _issue_tokens(
    db: AsyncSession, user: User, request: Request
) -> tuple[str, str, int]:
    settings = get_settings()
    access_token, expires_in = create_access_token(
        user_id=user.id,
        business_id=user.business_id,
        role=user.role,
        employee_id=user.employee_id,
    )
    refresh_token = new_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(refresh_token),
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_days),
            user_agent=(request.headers.get("user-agent") or "")[:255] or None,
            ip_address=client_ip(request)[:45],
        )
    )
    return access_token, refresh_token, expires_in


def _auth_response(
    *,
    access_token: str,
    refresh_token: str,
    expires_in: int,
    user: User,
    business: Business,
    employee: Employee | None = None,
    integration: PeyIntegration | None = None,
) -> AuthResponse:
    return AuthResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=UserOut.model_validate(user),
        business=business_out(business, integration),
        employee=EmployeeOut.model_validate(employee) if employee is not None else None,
    )


@router.post(
    "/register-owner",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register_owner(
    payload: OwnerRegisterRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    limiter = get_rate_limiter(request)
    await enforce_rate_limit(limiter, f"auth:register:ip:{client_ip(request)}")

    email = str(payload.email)
    try:
        existing = await db.scalar(select(User.id).where(User.email == email))
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="EMAIL_YA_EXISTE",
            )

        business = Business(
            name=payload.business_name,
            mode=payload.mode,
            owner_name=payload.owner_name,
            owner_phone=payload.owner_phone,
            backup_phone=payload.backup_phone,
            street=payload.street,
            photo_url=payload.photo_url,
            state=payload.state,
            colony=payload.colony,
            municipality=payload.municipality,
            postal_code=payload.postal_code,
            whatsapp_number=(
                encrypt_secret(payload.whatsapp_number)
                if payload.whatsapp_number
                else None
            ),
            reference=payload.reference,
            business_phone=payload.business_phone,
            schedule=payload.schedule,
            timezone=payload.timezone,
        )
        db.add(business)
        await db.flush()

        user = User(
            business_id=business.id,
            email=email,
            password_hash=hash_password(payload.password),
            role="owner",
        )
        db.add(user)
        await db.flush()

        access_token, refresh_token, expires_in = await _issue_tokens(db, user, request)
        await db.commit()
    except HTTPException:
        await db.rollback()
        raise
    except IntegrityError as exc:
        await db.rollback()
        print(f"[auth.register] IntegrityError email={email}: {exc}")
        logger.exception("register IntegrityError email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMAIL_YA_EXISTE",
        ) from exc
    except SQLAlchemyError as exc:
        await db.rollback()
        print(f"[auth.register] DB_ERROR email={email}: {exc}")
        logger.exception("register DB_ERROR email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="DB_ERROR",
        ) from exc
    except Exception as exc:
        await db.rollback()
        print(f"[auth.register] unexpected email={email}: {exc}")
        logger.exception("register unexpected email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"VALIDATION: {exc}",
        ) from exc

    return _auth_response(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=user,
        business=business,
    )


@router.post("/login", response_model=AuthResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    limiter = get_rate_limiter(request)
    ip = client_ip(request)
    await enforce_rate_limit(limiter, f"auth:login:ip:{ip}")
    email = str(payload.email)
    await enforce_rate_limit(limiter, f"auth:login:email:{email}")

    try:
        user = await db.scalar(select(User).where(User.email == email))
        now = datetime.now(UTC)
        if (
            user is not None
            and user.locked_until is not None
            and _as_utc(user.locked_until) > now
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CUENTA_BLOQUEADA",
            )
        if user is None or not verify_password(payload.password, user.password_hash):
            if user is not None:
                user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
                if user.failed_login_attempts >= 5:
                    user.locked_until = now + timedelta(minutes=15)
                await db.commit()
                if user.failed_login_attempts >= 5:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="CUENTA_BLOQUEADA",
                    )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="CREDENCIALES_INVALIDAS",
                headers={"WWW-Authenticate": "Bearer"},
            )
        user.failed_login_attempts = 0
        user.locked_until = None
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="USUARIO_INACTIVO",
            )

        business = await db.get(Business, user.business_id)
        if business is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="NEGOCIO_NO_ENCONTRADO",
            )

        access_token, refresh_token, expires_in = await _issue_tokens(db, user, request)
        integration = await get_integration(db, business.id)
        await db.commit()
    except HTTPException:
        raise
    except SQLAlchemyError as exc:
        await db.rollback()
        print(f"[auth.login] DB_ERROR email={email}: {exc}")
        logger.exception("login DB_ERROR email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="DB_ERROR",
        ) from exc
    except Exception as exc:
        await db.rollback()
        print(f"[auth.login] unexpected email={email}: {exc}")
        logger.exception("login unexpected email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"VALIDATION: {exc}",
        ) from exc

    return _auth_response(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=user,
        business=business,
        integration=integration,
    )


@router.post("/employee/login", response_model=AuthResponse)
async def employee_login(
    payload: EmployeeLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    limiter = get_rate_limiter(request)
    ip = client_ip(request)
    await enforce_rate_limit(limiter, f"auth:employee:ip:{ip}")
    await enforce_rate_limit(limiter, f"auth:employee:code:{payload.code}")

    code = payload.code
    employee = await db.scalar(
        select(Employee).where(func.upper(Employee.code) == code)
    )
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="CODIGO_NO_EXISTE",
        )
    if employee.status != "active":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EMPLOYEE_INACTIVE",
        )

    user = await db.scalar(select(User).where(User.employee_id == employee.id))
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EMPLEADO_NO_VINCULADO",
        )

    business = await db.get(Business, employee.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="NEGOCIO_NO_ENCONTRADO",
        )

    access_token, refresh_token, expires_in = await _issue_tokens(db, user, request)
    integration = await get_integration(db, business.id)
    await db.commit()

    return _auth_response(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
        user=user,
        business=business,
        employee=employee,
        integration=integration,
    )


@router.post("/refresh", response_model=TokenPair)
async def refresh(
    payload: RefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenPair:
    token_hash = hash_refresh_token(payload.refresh_token)
    record = await db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash)
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="REFRESH_INVALIDO",
        )

    now = datetime.now(UTC)
    if record.revoked_at is not None:
        await db.execute(
            update(RefreshToken)
            .where(
                RefreshToken.user_id == record.user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="REFRESH_REUTILIZADO",
        )

    if _as_utc(record.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="REFRESH_EXPIRADO",
        )

    user = await db.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="USUARIO_INACTIVO",
        )

    rotated = await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.id == record.id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    if getattr(rotated, "rowcount", 0) != 1:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="REFRESH_REUTILIZADO",
        )

    refresh_token = new_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(refresh_token),
            expires_at=datetime.now(UTC)
            + timedelta(days=get_settings().refresh_token_days),
        )
    )
    await db.commit()

    access_token, expires_in = create_access_token(
        user_id=user.id,
        business_id=user.business_id,
        role=user.role,
        employee_id=user.employee_id,
    )

    return TokenPair(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=expires_in,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    payload: LogoutRequest,
    db: AsyncSession = Depends(get_db),
) -> Response:
    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.token_hash == hash_refresh_token(payload.refresh_token),
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=MeResponse)
async def me(
    principal: Principal = Depends(get_current_principal),
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )
    integration = await get_integration(db, business.id)
    return MeResponse(
        user=UserOut.model_validate(principal.user),
        business=business_out(business, integration),
        employee=EmployeeOut.model_validate(principal.employee)
        if principal.employee is not None
        else None,
    )


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> Response:
    limiter = get_rate_limiter(request)
    ip = client_ip(request)
    await enforce_rate_limit(limiter, f"auth:change-password:ip:{ip}")
    await enforce_rate_limit(
        limiter, f"auth:change-password:user:{principal.user.id}"
    )

    user = principal.user
    if user.password_hash is None or not verify_password(
        payload.current_password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="CONTRASENA_ACTUAL_INVALIDA",
        )

    user.password_hash = hash_password(payload.new_password)

    keep_hash: str | None = None
    if payload.refresh_token is not None:
        keep_hash = hash_refresh_token(payload.refresh_token)

    now = datetime.now(UTC)
    stmt = (
        update(RefreshToken)
        .where(
            RefreshToken.user_id == user.id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    )
    if keep_hash is not None:
        stmt = stmt.where(RefreshToken.token_hash != keep_hash)
    await db.execute(stmt)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/me", response_model=MeResponse)
async def update_me(
    payload: UpdateMeRequest,
    request: Request,
    principal: Principal = Depends(require_owner),
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    limiter = get_rate_limiter(request)
    ip = client_ip(request)
    await enforce_rate_limit(limiter, f"auth:update-me:ip:{ip}")
    await enforce_rate_limit(limiter, f"auth:update-me:user:{principal.user.id}")

    user = principal.user
    if user.password_hash is None or not verify_password(
        payload.current_password, user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="CONTRASENA_ACTUAL_INVALIDA",
        )

    if payload.email is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="NADA_QUE_ACTUALIZAR",
        )

    email = str(payload.email)
    if email != (user.email or ""):
        existing = await db.scalar(
            select(User.id).where(User.email == email, User.id != user.id)
        )
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="EMAIL_IN_USE",
            )
        user.email = email

    business = await db.get(Business, principal.business_id)
    if business is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="NEGOCIO_NO_ENCONTRADO",
        )

    try:
        await db.commit()
        await db.refresh(user)
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="EMAIL_IN_USE",
        ) from exc

    integration = await get_integration(db, business.id)
    return MeResponse(
        user=UserOut.model_validate(user),
        business=business_out(business, integration),
        employee=None,
    )
