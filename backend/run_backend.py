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
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8000"))
    print("Starting CivicCase — Community Complaint Management System...")
    print(f"Website URL:       http://{host}:{port}/")
    print(f"API Documentation: http://{host}:{port}/docs")
    uvicorn.run("backend.app.main:app", host=host, port=port, reload=True)

