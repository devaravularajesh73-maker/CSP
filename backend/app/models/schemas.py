"""
Pydantic Schemas for Requests and Responses.
"""
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

# Auth
class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2)
    email: str
    phone: Optional[str] = None
    password: str = Field(..., min_length=4)
    role: str = "citizen"  # citizen, administrator, department_officer, field_worker
    department_id: Optional[int] = None
    ward_id: Optional[int] = None
    preferred_language: Optional[str] = "en"

class UserLoginRequest(BaseModel):
    email: str
    password: str

class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Dict[str, Any]

# AI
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

# Complaint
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

class ComplaintAssignRequest(BaseModel):
    department_id: int
    worker_id: Optional[int] = None
    remarks: Optional[str] = "Assigned by administration"

class ComplaintStatusUpdateRequest(BaseModel):
    status: str  # 'Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Rejected', 'Reopened'
    remarks: Optional[str] = None

class FeedbackCreateRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comments: Optional[str] = ""
    reopen_requested: Optional[bool] = False

