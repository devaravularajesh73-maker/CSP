"""
Vercel Python Serverless Function Entrypoint.
Exports the FastAPI `app` instance from backend/app/main.py.
"""
import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

# Ensure Vercel serverless uses writable /tmp storage when not explicitly set
if os.getenv("VERCEL"):
    os.environ.setdefault("UPLOAD_DIR", "/tmp/uploads")
    os.environ.setdefault("DATABASE_PATH", "/tmp/community_complaints.db")

from backend.app.main import app  # noqa: E402, F401
