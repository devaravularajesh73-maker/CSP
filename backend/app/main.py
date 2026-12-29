"""
Main FastAPI Application Entrypoint.
AI-Powered Community Complaint & Smart Civic Issue Management System.
"""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from backend.app.config import UPLOAD_DIR, PROJECT_ROOT
from backend.app.database import init_db
from backend.app.api.auth_routes import router as auth_router
from backend.app.api.complaint_routes import router as complaint_router
from backend.app.api.ai_routes import router as ai_router
from backend.app.api.admin_routes import router as admin_router
from backend.app.api.public_routes import router as public_router
from backend.app.services.supabase_service import get_supabase_status
from backend.app.services.gemini_service import get_gemini_status


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[SYSTEM] Initializing database and loading AI complaint classifier...")
    try:
        init_db()
    except Exception as e:
        print(f"[SYSTEM] Database init warning: {e}")
    try:
        from backend.app.ml.classifier_service import get_model
        get_model()
    except Exception as e:
        print(f"[SYSTEM] ML preload warning: {e}")
    yield
    print("[SYSTEM] Application shutting down.")


app = FastAPI(
    title="AI-Powered Community Complaint & Smart Civic Issue Management System",
    description="Centralized civic grievance registration, AI-assisted classification & triage, role-based department workflow, and transparent tracking.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def disable_asset_cache(request, call_next):
    response = await call_next(request)
    path = request.url.path.lower()
    if path == "/" or path.endswith((".html", ".js", ".css")):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    return response


app.include_router(auth_router)
app.include_router(complaint_router)
app.include_router(ai_router)
app.include_router(admin_router)
app.include_router(public_router)


@app.get("/api/health", tags=["System"])
def health_check():
    """Returns database backend, Supabase, and Gemini configuration status (no secrets exposed)."""
    return {
        "status": "ok",
        "database": get_supabase_status(),
        "ai": get_gemini_status(),
    }

try:
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
except Exception as e:
    print(f"[SYSTEM] Upload mount warning: {e}")

frontend_dir = os.path.join(PROJECT_ROOT, "frontend")
if os.path.exists(frontend_dir):
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
