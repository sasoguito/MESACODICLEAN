import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import Response

from app.api.v1.router import api_router
from app.api.webhooks import router as webhook_router
from app.core.config import Settings, get_settings
from app.core.db import dispose_engine, get_db
from app.core.rate_limit import RateLimiter

logger = logging.getLogger("mesa")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    app.state.rate_limiter = RateLimiter(
        limit=settings.rate_limit_login_attempts,
        window_seconds=settings.rate_limit_window_seconds,
        redis_url=settings.redis_url,
    )
    yield
    await app.state.rate_limiter.close()
    await dispose_engine()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    if not logging.getLogger().handlers:
        logging.basicConfig(
            level=logging.DEBUG if settings.debug else logging.INFO,
            format="%(asctime)s %(levelname)s %(name)s %(message)s",
        )

    docs_enabled = settings.environment != "production"
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        redoc_url=None,
    )
    app.state.settings = settings

    # Strict allowlist only (credentials=True). Never use https://.* regex.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex
        request.state.request_id = request_id
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception(
                "request failed method=%s path=%s request_id=%s",
                request.method,
                request.url.path,
                request_id,
            )
            raise
        elapsed_ms = (time.perf_counter() - started) * 1000
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        log_path = request.url.path
        if "/webhooks/pey/" in log_path:
            # Never write the URL token into access logs (Render/platform logs).
            prefix, _, _token = log_path.partition("/webhooks/pey/")
            log_path = f"{prefix}/webhooks/pey/[redacted]"
        logger.info(
            "request method=%s path=%s status=%s duration_ms=%.1f request_id=%s",
            request.method,
            log_path,
            response.status_code,
            elapsed_ms,
            request_id,
        )
        return response

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        messages: list[str] = []
        for error in exc.errors():
            loc = ".".join(str(part) for part in error.get("loc", []) if part != "body")
            msg = str(error.get("msg") or "dato inválido")
            messages.append(f"{loc}: {msg}" if loc else msg)
        detail = "; ".join(messages) if messages else "VALIDATION"
        print(f"[validation] path={request.url.path} {detail}")
        logger.warning("validation error path=%s detail=%s", request.url.path, detail)
        # Auth: 400 + mensaje legible. Resto de la API conserva 422 de FastAPI.
        if request.url.path.startswith("/api/v1/auth/"):
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"detail": f"VALIDATION: {detail}"},
            )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": jsonable_encoder(exc.errors())},
        )

    @app.exception_handler(SQLAlchemyError)
    async def handle_database_error(
        request: Request, exc: SQLAlchemyError
    ) -> JSONResponse:
        print(f"[db] SQLAlchemyError path={request.url.path}: {exc}")
        logger.error("database error path=%s", request.url.path, exc_info=exc)
        if request.url.path.startswith("/api/v1/auth/"):
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={"detail": "DB_ERROR"},
            )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "ERROR_INTERNO"},
        )

    @app.get("/healthz", tags=["system"])
    async def healthz(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
        try:
            await db.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="BASE_DE_DATOS_NO_DISPONIBLE",
            ) from exc
        return {
            "status": "ok",
            "db": "ok",
            "database": "ok",
            "version": settings.app_version,
            "environment": settings.environment,
        }

    @app.get("/", tags=["system"])
    async def root() -> dict[str, str]:
        payload = {
            "name": settings.app_name,
            "version": settings.app_version,
            "status": "ok",
        }
        if docs_enabled:
            payload["docs"] = "/docs"
        return payload


    app.include_router(api_router, prefix=settings.api_v1_prefix)
    app.include_router(webhook_router, prefix="/api", tags=["webhooks"])
    return app


app = create_app()
