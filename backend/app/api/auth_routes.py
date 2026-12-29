"""
Authentication REST Endpoints.
Handles Citizen Registration, JWT Login (Citizen, Staff, Admin), and current profile lookup.
"""
from fastapi import APIRouter, HTTPException, Depends, status
from backend.app.models.schemas import UserRegisterRequest, UserLoginRequest, AuthResponse
from backend.app.database import fetch_one, execute_insert, hash_password, verify_password_hash
from backend.app.auth import create_access_token, get_current_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse)
def register(req: UserRegisterRequest):
    clean_email = req.email.lower().strip()
    if fetch_one("SELECT id FROM users WHERE email = ?;", (clean_email,)):
        raise HTTPException(status_code=400, detail="An account with this email address already exists.")

    ward_id = req.ward_id or 1
    if not fetch_one("SELECT id FROM wards WHERE id = ?;", (ward_id,)):
        first_ward = fetch_one("SELECT id FROM wards ORDER BY id ASC LIMIT 1;")
        ward_id = first_ward["id"] if first_ward else None

    user_id = execute_insert(
        """
        INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id)
        VALUES (?, ?, ?, ?, 'citizen', NULL, ?);
        """,
        (
            req.name.strip(),
            clean_email,
            req.phone.strip() if req.phone else None,
            hash_password(req.password),
            ward_id,
        ),
    )

    user = fetch_one(
        """
        SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.ward_id,
               d.name AS department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?;
        """,
        (user_id,),
    )
    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": user}


@router.post("/login", response_model=AuthResponse)
def login(req: UserLoginRequest):
    identifier = req.email.lower().strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Please enter your email address.")

    user = fetch_one(
        """
        SELECT u.*, d.name AS department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE LOWER(u.email) = ?;
        """,
        (identifier,),
    )
    if not user or not verify_password_hash(req.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")

    profile = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "phone": user["phone"],
        "role": user["role"],
        "department_id": user["department_id"],
        "department_name": user.get("department_name"),
        "ward_id": user["ward_id"],
    }
    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": profile}


@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return current_user
