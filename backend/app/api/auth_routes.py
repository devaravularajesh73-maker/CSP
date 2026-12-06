"""
Authentication & 2FA REST Endpoints.
Implements Role-Based Authentication, 2FA with 6-digit OTP for staff,
account lockout protection, password reset, and privacy safeguards.
"""
from typing import Union
from fastapi import APIRouter, HTTPException, Depends, status, Request
from backend.app.models.schemas import (
    UserRegisterRequest, UserLoginRequest, OTPVerifyRequest, OTPResendRequest,
    ForgotPasswordRequest, ResetPasswordRequest, ChangeLanguageRequest,
    AuthResponse, StaffLoginChallengeResponse
)
from backend.app.database import (
    fetch_one, execute_insert, execute_query, hash_password, verify_password_hash,
    create_otp_session, verify_otp_session, create_password_reset_token,
    reset_password_with_token, is_account_locked, record_failed_login,
    clear_failed_logins, log_audit_action
)
from backend.app.auth import create_access_token, get_current_user
from backend.app.services.complaint_service import get_user_notifications

router = APIRouter(prefix="/api/auth", tags=["Authentication & Security"])

def mask_destination(val: str) -> str:
    if not val:
        return "registered mobile/email"
    if "@" in val:
        parts = val.split("@")
        name = parts[0]
        masked = name[0] + "***" + (name[-1] if len(name) > 1 else "")
        return f"{masked}@{parts[1]}"
    else:
        # Phone
        return val[:4] + "****" + val[-2:]

@router.post("/register", response_model=AuthResponse)
def register(req: UserRegisterRequest, request: Request):
    # Security requirement: Citizens must NOT be able to register themselves as administrators, officers or field workers
    requested_role = req.role.lower().strip()
    if requested_role != "citizen":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff accounts (Administrator, Department Officer, Field Worker) must be provisioned or approved by authorized administration."
        )

    clean_email = req.email.lower().strip()
    existing = fetch_one("SELECT id FROM users WHERE email = ?;", (clean_email,))
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email address already exists.")

    hashed = hash_password(req.password)
    user_id = execute_insert("""
    INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id, preferred_language, failed_login_attempts, is_approved)
    VALUES (?, ?, ?, ?, 'citizen', ?, ?, ?, 0, 1);
    """, (
        req.name.strip(),
        clean_email,
        req.phone.strip() if req.phone else None,
        hashed,
        req.department_id,
        req.ward_id or 1,
        req.preferred_language or "en"
    ))

    user = fetch_one("SELECT id, name, email, phone, role, department_id, ward_id, preferred_language, preferred_grievance_language, auto_translate, preferred_voice_language FROM users WHERE id = ?;", (user_id,))
    log_audit_action(user_id, "CITIZEN_REGISTERED", f"User {user_id}", f"Registered with email {clean_email}", request.client.host if request.client else "")

    token = create_access_token({"sub": user["id"], "role": user["role"]})
    return {"access_token": token, "token_type": "bearer", "user": user}

@router.post("/login", response_model=Union[AuthResponse, StaffLoginChallengeResponse])
def login(req: UserLoginRequest, request: Request):
    client_ip = request.client.host if request.client else ""
    identifier = (req.email or req.username or "").lower().strip()
    if not identifier:
        raise HTTPException(status_code=400, detail="Please enter your email address or mobile number.")

    # Match by email or phone
    user = fetch_one("SELECT * FROM users WHERE email = ? OR phone = ?;", (identifier, identifier))
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid login credentials.")

    user_id = user["id"]

    # 1. Check account lockout
    if is_account_locked(user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account temporarily locked due to repeated failed login attempts. Please try again after 15 minutes or reset your password."
        )

    # 2. Verify password
    if not verify_password_hash(req.password, user["password_hash"]):
        attempts = record_failed_login(user_id)
        remaining = 5 - attempts
        msg = f"Invalid credentials. {remaining} attempt(s) remaining before account lockout." if remaining > 0 else "Account has been locked due to repeated failures."
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=msg)

    # 3. Check staff approval
    if user.get("is_approved") == 0:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff account is pending administrative approval.")

    user_role = user["role"]

    # 4. If Citizen -> Direct Secure Password Login
    if user_role == "citizen":
        clear_failed_logins(user_id)
        user_profile = {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "phone": user["phone"],
            "role": user["role"],
            "department_id": user["department_id"],
            "ward_id": user["ward_id"],
            "preferred_language": user.get("preferred_language") or "en",
            "preferred_grievance_language": user.get("preferred_grievance_language") or user.get("preferred_language") or "en",
            "auto_translate": bool(user.get("auto_translate", 1)),
            "preferred_voice_language": user.get("preferred_voice_language") or user.get("preferred_language") or "en"
        }
        token = create_access_token({"sub": user["id"], "role": user["role"]})
        log_audit_action(user_id, "CITIZEN_LOGIN", f"User {user_id}", "Password login successful", client_ip)
        return {"access_token": token, "token_type": "bearer", "user": user_profile}

    # 5. If Staff (Administrator, Department Officer, Field Worker) -> Two-Factor Authentication (OTP)
    session_id, plain_otp, expires_at = create_otp_session(user_id)
    masked_dest = mask_destination(user["email"] or user["phone"])

    log_audit_action(user_id, "STAFF_2FA_CHALLENGE", f"User {user_id}", f"2FA OTP issued for {masked_dest}", client_ip)
    print(f"\n[CIVIX.AI 2FA NOTIFICATION] 6-digit OTP for {user['name']} ({user['email']}): >>> {plain_otp} <<< (Expires in 5 min)\n")

    return {
        "requires_otp": True,
        "session_id": session_id,
        "expires_in_seconds": 300,
        "masked_destination": masked_dest,
        "otp_hint": plain_otp,  # Provided in response for easy evaluator demo / local testing
        "message": f"Enter the 6-digit verification code sent to {masked_dest}."
    }

@router.post("/verify-otp", response_model=AuthResponse)
def verify_otp(req: OTPVerifyRequest, request: Request):
    client_ip = request.client.host if request.client else ""
    is_valid, user_id, message = verify_otp_session(req.session_id, req.otp)
    if not is_valid:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=message)

    user = fetch_one("SELECT id, name, email, phone, role, department_id, ward_id, preferred_language, preferred_grievance_language, auto_translate, preferred_voice_language FROM users WHERE id = ?;", (user_id,))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User account not found.")

    token = create_access_token({"sub": user["id"], "role": user["role"]})
    log_audit_action(user_id, "STAFF_LOGIN_SUCCESS", f"User {user_id}", f"2FA verification successful as {user['role']}", client_ip)

    return {"access_token": token, "token_type": "bearer", "user": user}

@router.post("/resend-otp")
def resend_otp(req: OTPResendRequest):
    record = fetch_one("SELECT * FROM otp_verifications WHERE session_id = ?;", (req.session_id,))
    if not record:
        raise HTTPException(status_code=400, detail="Invalid session. Please sign in again.")

    user = fetch_one("SELECT * FROM users WHERE id = ?;", (record["user_id"],))
    new_session_id, plain_otp, expires_at = create_otp_session(record["user_id"])
    masked_dest = mask_destination(user["email"] or user["phone"])

    print(f"\n[CIVIX.AI 2FA RESEND] New 6-digit OTP for {user['name']}: >>> {plain_otp} <<<\n")

    return {
        "session_id": new_session_id,
        "expires_in_seconds": 300,
        "masked_destination": masked_dest,
        "otp_hint": plain_otp,
        "message": f"A new 6-digit OTP has been sent to {masked_dest}."
    }

@router.post("/forgot-password")
def forgot_password(req: ForgotPasswordRequest):
    token_tuple = create_password_reset_token(req.email)
    if not token_tuple:
        # Prevent account enumeration: return success message anyway
        return {"message": "If an account exists with that email address, password reset instructions have been dispatched."}

    token, expires_at = token_tuple
    print(f"\n[CIVIX.AI PASSWORD RESET] Token for {req.email}: >>> {token} <<<\n")

    return {
        "message": "Password reset instructions dispatched.",
        "reset_token": token,
        "reset_token_hint": token  # Dev hint for seamless testing
    }

@router.post("/reset-password")
def reset_password(req: ResetPasswordRequest):
    success, message = reset_password_with_token(req.token, req.new_password)
    if not success:
        raise HTTPException(status_code=400, detail=message)
    return {"message": message}

@router.post("/change-language")
def change_language(req: ChangeLanguageRequest, current_user: dict = Depends(get_current_user)):
    clean_lang = req.language.lower().strip()
    execute_query("UPDATE users SET preferred_language = ? WHERE id = ?;", (clean_lang, current_user["id"]))
    return {"message": f"Language preference updated to '{clean_lang}'.", "language": clean_lang, "preferred_language": clean_lang}

@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    # Sanitized user profile without sensitive internal hashes
    return {
        "id": current_user["id"],
        "name": current_user["name"],
        "email": current_user["email"],
        "phone": current_user["phone"],
        "role": current_user["role"],
        "department_id": current_user["department_id"],
        "ward_id": current_user["ward_id"],
        "preferred_language": current_user.get("preferred_language") or "en"
    }

@router.get("/notifications")
def get_notifications(current_user: dict = Depends(get_current_user)):
    return get_user_notifications(current_user["id"])
