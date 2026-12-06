"""
Backend Runner Script.
Runs uvicorn server on port 8000.
"""
import uvicorn
import os
import sys

# Ensure project root is in sys.path
root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_dir not in sys.path:
    sys.path.insert(0, root_dir)

if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    print("Starting Agentic AI Community Complaint Management System Backend...")
    print(f"API Documentation: http://127.0.0.1:{port}/docs")
    print(f"Website URL:       http://127.0.0.1:{port}/")
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=port, reload=False)

