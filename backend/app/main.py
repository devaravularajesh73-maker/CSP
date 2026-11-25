"""
Main FastAPI Application Entrypoint.
Initializes database, mounts routers, CORS, and static file serving.
"""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from backend.app.config import UPLOAD_DIR, BASE_DIR
from backend.app.database import init_db
from backend.app.api.auth_routes import router as auth_router
from backend.app.api.complaint_routes import router as complaint_router
from backend.app.api.ai_routes import router as ai_router
from backend.app.api.admin_routes import router as admin_router
from backend.app.api.public_routes import router as public_router
from backend.app.api.notification_routes import router as notification_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Initialize DB and seeds
    print("[SYSTEM] Initializing database and verifying ML models...")
    init_db()
    yield
    # Shutdown
    print("[SYSTEM] Application shutting down.")

app = FastAPI(
    title="CIVIX.AI — Agentic AI Community Complaint Management System",
    description="Intelligent municipal grievance registration, AI triage, automated dispatch, and transparent tracking.",
    version="2.1.0",
    lifespan=lifespan
)

# CORS Middleware to support frontend on any port or local file
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(auth_router)
app.include_router(complaint_router)
app.include_router(ai_router)
app.include_router(admin_router)
app.include_router(public_router)
app.include_router(notification_router)

# Mount Uploads directory
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# Mount Frontend directory so backend can also serve website directly
frontend_dir = os.path.join(BASE_DIR.parent, "frontend")
if os.path.exists(frontend_dir):
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
