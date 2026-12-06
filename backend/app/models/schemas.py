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
    latitude: Optional[float] = None
    longitude: Optional[float] = None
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
    eaasthi_zone_number: Optional[int] = None
    eaasthi_zone_name: Optional[str] = None
    assembly_constituency: Optional[str] = None
    gba_corporation: Optional[str] = None
    gba_ward_number: Optional[int] = None
    ro_division: Optional[str] = None
    aro_subdivision: Optional[str] = None
    bbmp_legacy_ward: Optional[str] = None
    street_address: Optional[str] = None
    outside_bbmp: Optional[bool] = False
    municipality_name: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    address: Optional[str] = None
    landmark: Optional[str] = None
    location_pending: Optional[bool] = False
    safety_hazard_details: Optional[str] = None
    safety_precautions: List[str] = []
    recommended_action: Optional[str] = None
    display_title: Optional[str] = None
    display_category: Optional[str] = None
    display_priority: Optional[str] = None
    display_department: Optional[str] = None
    display_safety_hazard_details: Optional[str] = None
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
    source_language: Optional[str] = None
    location_accuracy: Optional[float] = None
    location_verified: Optional[bool] = False
    corporation_name: Optional[str] = None
    gba_ward_number: Optional[int] = None
    municipal_zone: Optional[str] = None

class WorkerLocationPingRequest(BaseModel):
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    accuracy: Optional[float] = None
    active: bool = True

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

# ====================================================================
# Multilingual Translation Schemas
# ====================================================================
class DetectLanguageRequest(BaseModel):
    text: str

class DetectLanguageResponse(BaseModel):
    language: str
    language_name: str
    confidence: float
    is_reliable: bool

class TranslateTextRequest(BaseModel):
    text: str
    target_language: str
    source_language: Optional[str] = None
    complaint_id: Optional[int] = None
    entity_type: Optional[str] = None

class TranslateTextResponse(BaseModel):
    translated_text: str
    source_language: str
    target_language: str
    provider: str
    cached: bool

class UserPreferencesUpdateRequest(BaseModel):
    preferred_language: Optional[str] = None
    preferred_grievance_language: Optional[str] = None
    auto_translate: Optional[bool] = None
    preferred_voice_language: Optional[str] = None

class GrievanceInstructionsRequest(BaseModel):
    instructions: str
    language: Optional[str] = None

class WorkerRemarksRequest(BaseModel):
    remarks: str
    language: Optional[str] = None

class CitizenFeedbackRequest(BaseModel):
    feedback: str
    rating: Optional[int] = 5
    language: Optional[str] = None
