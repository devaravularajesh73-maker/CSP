"""
Pydantic Schemas for Requests and Responses.
Supports 2FA/OTP, Password Resets, Agentic Chatbot, and Extended Metadata.
"""
from typing import Optional, List, Dict, Any, Union
from pydantic import BaseModel, Field

# Auth & Security Schemas
class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2)
    email: str
    phone: Optional[str] = None
    password: str = Field(..., min_length=6)
    role: str = "citizen"  # Security requirement: Citizens can ONLY register as "citizen"
    department_id: Optional[int] = None
    ward_id: Optional[int] = None
    preferred_language: Optional[str] = "en"

class UserLoginRequest(BaseModel):
    # Username can be email or mobile number
    email: Optional[str] = None
    username: Optional[str] = None
    password: str

class OTPVerifyRequest(BaseModel):
    session_id: str
    otp: str = Field(..., min_length=6, max_length=6)

class OTPResendRequest(BaseModel):
    session_id: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=6)

class ChangeLanguageRequest(BaseModel):
    language: str

class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]

class StaffLoginChallengeResponse(BaseModel):
    requires_otp: bool = True
    session_id: str
    expires_in_seconds: int = 300
    masked_destination: str
    otp_hint: Optional[str] = None  # Included in development mode for easy evaluation
    message: str

# AI & Agentic Schemas
class AIClassifyRequest(BaseModel):
    title: str
    description: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    ward_id: Optional[int] = None

class AIClassifyResponse(BaseModel):
    category: str
    confidence: float
    suggestions: List[Dict[str, Any]]
    suggested_priority: str
    priority_score: int
    sla_target_hours: int
    priority_reasons: List[str]
    suggested_department_id: Optional[int] = None
    suggested_department_name: Optional[str] = None
    potential_duplicates: List[Dict[str, Any]] = []

class DuplicateCheckRequest(BaseModel):
    latitude: float
    longitude: float
    description: str
    category: str

class AIChatMessage(BaseModel):
    role: str
    content: str

class AIChatRequest(BaseModel):
    session_id: Optional[str] = None
    message: str
    language: Optional[str] = "en"
    image_base64: Optional[str] = None
    voice_requested: Optional[bool] = False
    preferred_model: Optional[str] = "auto"  # auto, gemini, ollama, heuristic

class DraftGrievanceReport(BaseModel):
    title: str
    category: str
    description: str
    priority: str
    severity: str
    sla_target_hours: int
    concerned_department: str
    department_id: int
    ward_number: Optional[int] = None
    ward_name: Optional[str] = None
    ward_id: Optional[int] = 1
    municipal_zone: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    address: Optional[str] = None
    landmark: Optional[str] = None
    safety_hazard_details: Optional[str] = None
    safety_precautions: List[str] = []
    recommended_action: Optional[str] = None
    requires_confirmation: bool = True

class AIChatResponse(BaseModel):
    session_id: str
    reply_text: str
    reply: Optional[str] = None
    model_used: str
    language: str
    suggested_followups: List[str] = []
    suggested_follow_ups: Optional[List[str]] = None
    draft_grievance: Optional[DraftGrievanceReport] = None
    voice_audio_base64: Optional[str] = None
    uncertainty_flag: bool = False

# Complaint Schemas
class ComplaintCreateRequest(BaseModel):
    title: str
    description: str
    category: str
    ai_suggested_category: Optional[str] = None
    category_confidence: Optional[float] = 0.85
    priority: str = "Medium"
    ai_suggested_priority: Optional[str] = "Medium"
    latitude: float
    longitude: float
    address: Optional[str] = ""
    landmark: Optional[str] = ""
    ward_id: int
    canonical_complaint_id: Optional[int] = None
    pincode: Optional[str] = None
    locality: Optional[str] = None
    exif_lat: Optional[float] = None
    exif_lng: Optional[float] = None
    safety_hazard_details: Optional[str] = None

class ComplaintAssignRequest(BaseModel):
    department_id: int
    worker_id: Optional[int] = None
    remarks: Optional[str] = "Assigned by administration"

class ComplaintStatusUpdateRequest(BaseModel):
    status: str
    remarks: Optional[str] = None
    delay_reason: Optional[str] = None
    resource_request: Optional[str] = None

class FeedbackCreateRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comments: Optional[str] = ""
    reopen_requested: Optional[bool] = False
