"""
Pydantic request and response schemas for the Civic Complaint Management System.
"""
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


# --- Auth Schemas ---
class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=150)
    phone: Optional[str] = None
    password: str = Field(..., min_length=6)
    ward_id: Optional[int] = 1


class UserLoginRequest(BaseModel):
    email: str
    password: str


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]


# --- AI Analysis Schemas ---
class AIClassifyRequest(BaseModel):
    title: str
    description: str
    ward_id: Optional[int] = 1
    is_emergency: bool = False
    latitude: Optional[float] = None
    longitude: Optional[float] = None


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
    requires_human_review: bool = False
    ai_provider: str = "local_ml"
    gemini_used: bool = False
    ai_warning: Optional[str] = None
    potential_duplicates: List[Dict[str, Any]] = []


class DuplicateCheckRequest(BaseModel):
    title: str = ""
    description: str
    category: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    exclude_complaint_id: Optional[int] = None


# --- Complaint Schemas ---
class ComplaintCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=5)
    category: Optional[str] = None
    ai_suggested_category: Optional[str] = None
    category_confidence: Optional[float] = None
    priority: Optional[str] = None
    ai_suggested_priority: Optional[str] = None
    is_emergency: bool = False
    latitude: float = 12.9716
    longitude: float = 77.5946
    address: Optional[str] = ""
    landmark: Optional[str] = ""
    ward_id: int = 1


class ComplaintAssignRequest(BaseModel):
    department_id: int
    worker_id: Optional[int] = None
    remarks: Optional[str] = "Assigned by administration"


class ComplaintStatusUpdateRequest(BaseModel):
    status: str
    remarks: Optional[str] = ""
    resolution_notes: Optional[str] = None


# --- Admin Management Schemas ---
class AdminUserCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: str = Field(..., min_length=5, max_length=150)
    phone: Optional[str] = None
    password: str = Field(..., min_length=6)
    role: str = Field(..., description="citizen, department_officer, field_worker, or administrator")
    department_id: Optional[int] = None
    ward_id: Optional[int] = 1


class AdminUserUpdateRequest(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    department_id: Optional[int] = None
    ward_id: Optional[int] = None


class DepartmentCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    category_name: str = Field(..., min_length=2, max_length=100)
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None


class DepartmentUpdateRequest(BaseModel):
    name: Optional[str] = None
    category_name: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
