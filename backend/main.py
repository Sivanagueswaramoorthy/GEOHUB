import json
import os
import time
from typing import List, Optional
from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from config import settings
from database import engine, Base, SessionLocal, get_db
import models
import schemas
import auth
from routers import (
    auth_router,
    teams_router,
    events_router,
    qr_router,
    tasks_router,
    gallery_router,
    dashboard_router,
    audit_router,
    finance_router,
    app_router,
    admin_router,
    sync_router,
    meetings_router,
    forum_router,
    notifications_router,
    documents_router,
    campaigns_router,
)

# Create database tables
Base.metadata.create_all(bind=engine)

# Ensure uploads directory exists
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="GeoHub FastAPI Backend for Club Orchestration & Smart QR Attendance",
)

# Enable CORS using explicit origin allowlist from configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.responses import FileResponse, JSONResponse

@app.middleware("http")
async def maintenance_middleware(request, call_next):
    from system_state import GLOBAL_SYSTEM_STATUS
    # If backend is marked inactive (maintenance mode)
    if not GLOBAL_SYSTEM_STATUS.get("is_backend_active", True):
        path = request.url.path
        # Allow health checks, SSE sync, auth, admin controls, and static assets
        is_exempt = (
            path in ["/health", "/api/v1/health", "/api/health"]
            or path.startswith("/api/v1/sync")
            or path.startswith("/api/sync")
            or path.startswith("/sync")
            or path.startswith("/api/v1/auth")
            or path.startswith("/api/auth")
            or path.startswith("/auth")
            or path.startswith("/api/v1/admin")
            or path.startswith("/api/admin")
            or path.startswith("/admin")
            or path.startswith("/superadmin")
            or path.startswith("/static")
            or path.startswith("/assets")
            or path.startswith("/downloads")
            or path.startswith("/uploads")
            or path in ["/", "/docs", "/openapi.json"]
            or "." in path.split("/")[-1]
        )
        if not is_exempt and request.method != "OPTIONS":
            return JSONResponse(
                status_code=503,
                content={
                    "detail": "System is currently under maintenance. Access temporarily paused by SuperAdmin.",
                    "status": "maintenance",
                    "is_backend_active": False,
                    "is_db_connected": GLOBAL_SYSTEM_STATUS.get("is_db_connected", True),
                    "maintenance_mode": True,
                }
            )
    return await call_next(request)

# Static Web Application Files
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
FRONTEND_DIST = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "dist"))

# Mount assets directory for modern React bundle
assets_dir = os.path.join(STATIC_DIR, "assets")
if not os.path.exists(assets_dir) and os.path.exists(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")

if os.path.exists(assets_dir):
    app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

if os.path.exists(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Mount static downloads directory for Over-The-Air (OTA) APK distribution
STATIC_DOWNLOADS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static_downloads")
os.makedirs(STATIC_DOWNLOADS, exist_ok=True)
app.mount("/downloads", StaticFiles(directory=STATIC_DOWNLOADS), name="downloads")

# Mount local uploads folder for static image/file access
app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")

# Include Routers
app.include_router(auth_router.router, prefix=settings.API_V1_STR)
app.include_router(teams_router.router, prefix=settings.API_V1_STR)
app.include_router(events_router.router, prefix=settings.API_V1_STR)
app.include_router(qr_router.router, prefix=settings.API_V1_STR)
app.include_router(tasks_router.router, prefix=settings.API_V1_STR)
app.include_router(gallery_router.router, prefix=settings.API_V1_STR)
app.include_router(meetings_router.router, prefix=settings.API_V1_STR)
app.include_router(forum_router.router, prefix=settings.API_V1_STR)
app.include_router(notifications_router.router, prefix=settings.API_V1_STR)
app.include_router(documents_router.router, prefix=settings.API_V1_STR)
app.include_router(campaigns_router.router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router.router, prefix=settings.API_V1_STR)
app.include_router(audit_router.router, prefix=settings.API_V1_STR)
app.include_router(finance_router.router, prefix=settings.API_V1_STR)
app.include_router(app_router.router, prefix=settings.API_V1_STR)
app.include_router(admin_router.router, prefix=settings.API_V1_STR)
app.include_router(sync_router.router, prefix=settings.API_V1_STR)

@app.get("/users", response_model=List[schemas.UserResponse])
@app.get(f"{settings.API_V1_STR}/users", response_model=List[schemas.UserResponse])
def get_global_users_directory(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth.get_current_active_user),
):
    """Authenticated roster endpoint returning sanitized UserResponse DTOs (never password hashes)."""
    return db.query(models.User).order_by(models.User.name.asc()).all()

@app.get("/me/modules")
@app.get(f"{settings.API_V1_STR}/me/modules")
@app.get("/api/v1/me/modules")
def get_my_effective_modules(
    current_user: Optional[models.User] = Depends(auth.get_optional_user),
    db: Session = Depends(get_db)
):
    """Returns effective module states for the authenticated user."""
    override = db.query(models.RolePermissionOverride).filter(
        models.RolePermissionOverride.role == "platform_modules"
    ).first()
    base_mods = {
        "events": True,
        "members": True,
        "squads": True,
        "finance": True,
        "qr_attendance": True,
        "archives": True,
        "campaigns": True,
        "forum": True,
        "documents": True,
    }
    if override:
        try:
            base_mods.update(json.loads(override.overrides_json))
        except Exception:
            pass

    if not current_user:
        return base_mods

    role = auth.normalize_role(current_user.role)
    if role == "super_admin":
        return base_mods

    role_overrides = db.query(models.RoleModuleAccess).filter(
        models.RoleModuleAccess.role == role
    ).all()
    effective = base_mods.copy()
    for ro in role_overrides:
        if ro.module_key in effective:
            effective[ro.module_key] = bool(effective[ro.module_key] and ro.enabled)

    return effective

@app.get("/health")
@app.get(f"{settings.API_V1_STR}/health")
@app.get("/api/v1/health")
def health_check(db: Session = Depends(get_db)):
    start = time.perf_counter()
    from system_state import GLOBAL_SYSTEM_STATUS
    backend_active = GLOBAL_SYSTEM_STATUS.get("is_backend_active", True)
    db_connected = GLOBAL_SYSTEM_STATUS.get("is_db_connected", True)

    if not db_connected:
        db_ok = False
        latency_ms = 0
    else:
        try:
            db.execute(text("SELECT 1"))
            latency_ms = max(1, round((time.perf_counter() - start) * 1000))
            db_ok = True
        except Exception:
            latency_ms = 0
            db_ok = False

    status_str = "healthy" if (db_ok and backend_active) else ("maintenance" if not backend_active else "degraded")

    return {
        "status": status_str,
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "database": ("TiDB Cloud MySQL Distributed" if "mysql" in engine.name else engine.name) if db_connected else "Disconnected (Offline Mode)",
        "database_connected": bool(db_ok and db_connected),
        "is_backend_active": backend_active,
        "is_db_connected": db_connected,
        "maintenance_mode": not backend_active,
        "latency_ms": latency_ms,
        "updated_at": GLOBAL_SYSTEM_STATUS.get("updated_at"),
    }

@app.on_event("startup")
def on_startup():
    from init_db import init_database
    from system_state import load_system_status_from_db
    try:
        init_database()
    except Exception as e:
        print(f"[Startup Warning] init_database error: {e}")
    try:
        load_system_status_from_db()
    except Exception as e:
        print(f"[Startup Warning] load_system_status_from_db error: {e}")

@app.get("/geo-hub-logo.png")
def get_logo():
    path = os.path.join(STATIC_DIR, "geo-hub-logo.png")
    if os.path.exists(path):
        return FileResponse(path)
    return FileResponse(os.path.join(FRONTEND_DIST, "geo-hub-logo.png"))

@app.get("/app-logo.png")
def get_app_logo():
    path = os.path.join(STATIC_DIR, "app-logo.png")
    if os.path.exists(path):
        return FileResponse(path)
    return FileResponse(os.path.join(FRONTEND_DIST, "app-logo.png"))

@app.get("/geo-hub-logo-hd.png")
def get_hd_logo():
    path = os.path.join(STATIC_DIR, "geo-hub-logo-hd.png")
    if os.path.exists(path):
        return FileResponse(path)
    return FileResponse(os.path.join(FRONTEND_DIST, "geo-hub-logo-hd.png"))

@app.get("/favicon.svg")
def get_favicon():
    path = os.path.join(STATIC_DIR, "favicon.svg")
    if os.path.exists(path):
        return FileResponse(path)
    return FileResponse(os.path.join(FRONTEND_DIST, "favicon.svg"))

@app.get("/")
def serve_frontend():
    index_file = os.path.join(STATIC_DIR, "index.html")
    if not os.path.exists(index_file) and os.path.exists(FRONTEND_DIST):
        index_file = os.path.join(FRONTEND_DIST, "index.html")
    if os.path.exists(index_file):
        return FileResponse(index_file)
    return {
        "status": "online",
        "app": settings.PROJECT_NAME,
        "docs_url": "/docs",
    }

@app.get("/{full_path:path}")
def serve_spa_fallback(full_path: str):
    """
    SPA catch-all route: serves index.html for React client-side routing on any device,
    avoiding 404 errors when reloading pages or navigating directly to subroutes.
    """
    # Exclude API endpoints and static mounted directories
    if (
        full_path.startswith("api")
        or full_path.startswith("static")
        or full_path.startswith("downloads")
        or full_path.startswith("uploads")
        or full_path.startswith("docs")
        or full_path.startswith("redoc")
        or full_path == "openapi.json"
        or "." in full_path.split("/")[-1]
    ):
        raise HTTPException(status_code=404, detail="Resource not found.")

    index_file = os.path.join(STATIC_DIR, "index.html")
    if not os.path.exists(index_file) and os.path.exists(FRONTEND_DIST):
        index_file = os.path.join(FRONTEND_DIST, "index.html")
    if os.path.exists(index_file):
        return FileResponse(index_file)
    raise HTTPException(status_code=404, detail="SPA index.html not found.")
