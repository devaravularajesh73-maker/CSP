"""
Authentication REST Endpoints.
"""
from fastapi import APIRouter, HTTPException, Depends, status
from backend.app.models.schemas import UserRegisterRequest, UserLoginRequest, AuthResponse
from backend.app.database import fetch_one, execute_insert, hash_password
from backend.app.auth import verify_password, create_access_token, get_current_user
from backend.app.services.complaint_service import get_user_notifications

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

@router.post("/register", response_model=AuthResponse)
def register(req: UserRegisterRequest):
    # Check if email exists
    existing = fetch_one("SELECT id FROM users WHERE email = ?;", (req.email.lower().strip(),))
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    hashed = hash_password(req.password)
    user_id = execute_insert("""
    INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id, preferred_language)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?);
    """, (
        req.name.strip(),
        req.email.lower().strip(),
        req.phone,
        hashed,
        req.role,
        req.department_id,
        req.ward_id,
        req.preferred_language or "en"
    ))

    user = fetch_one("SELECT id, name, email, phone, role, department_id, ward_id, preferred_language FROM users WHERE id = ?;", (user_id,))
    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": user}

@router.post("/login", response_model=AuthResponse)
def login(req: UserLoginRequest):
    user = fetch_one("SELECT * FROM users WHERE email = ?;", (req.email.lower().strip(),))
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    user_profile = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "phone": user["phone"],
        "role": user["role"],
        "department_id": user["department_id"],
        "ward_id": user["ward_id"],
        "preferred_language": user["preferred_language"]
    }
    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": user_profile}

@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return current_user

@router.get("/notifications")
def get_notifications(current_user: dict = Depends(get_current_user)):
    return get_user_notifications(current_user["id"])

