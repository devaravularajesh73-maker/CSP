# REST API Documentation
## Agentic AI Community Complaint Management System

Base URL: `http://localhost:8000/api`

---

## 1. Authentication Endpoints (`/api/auth`)

### `POST /api/auth/register`
Registers a new user (default role: `citizen`).

**Request Body:**
```json
{
  "name": "Priya Sharma",
  "email": "priya@example.com",
  "phone": "+91 98450 12345",
  "password": "secretpassword",
  "role": "citizen",
  "preferred_language": "kn"
}
```

**Response (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1Ni...",
  "token_type": "bearer",
  "user": {
    "id": 6,
    "name": "Priya Sharma",
    "email": "priya@example.com",
    "role": "citizen",
    "preferred_language": "kn"
  }
}
```

---

### `POST /api/auth/login`
Authenticates a user and returns a signed JWT.

**Request Body:**
```json
{
  "email": "admin@bbmp.gov.in",
  "password": "admin123"
}
```

---

## 2. Agentic AI Inference Endpoints (`/api/ai`)

### `POST /api/ai/classify`
Runs real-time bilingual text categorization, priority evaluation, SLA calculation, and geospatial duplicate detection.

**Request Body:**
```json
{
  "title": "Deep pothole on 80ft road near bus stop",
  "description": "ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ವಾಹನ ಸವಾರರು ಬೀಳುತ್ತಿದ್ದಾರೆ",
  "latitude": 12.9125,
  "longitude": 77.6442,
  "ward_id": 2
}
```

**Response (200 OK):**
```json
{
  "category": "Potholes & Road Damage",
  "confidence": 0.88,
  "suggestions": [
    {"category": "Potholes & Road Damage", "confidence": 0.88},
    {"category": "Garbage Accumulation", "confidence": 0.08},
    {"category": "Blocked Drainage & Sewage", "confidence": 0.04}
  ],
  "suggested_priority": "Urgent",
  "priority_score": 70,
  "sla_target_hours": 6,
  "priority_reasons": ["Safety hazard triggers detected: crater, accident risk"],
  "suggested_department_id": 2,
  "suggested_department_name": "BBMP Road Infrastructure & Engineering",
  "potential_duplicates": []
}
```

---

### `POST /api/ai/analyze-image`
Heuristic computer vision analysis of uploaded photograph.

**Form Data:**
- `file`: Multipart image binary

---

## 3. Grievance Workflow Endpoints (`/api/complaints`)

### `POST /api/complaints`
Creates a new civic complaint. Requires `Authorization: Bearer <token>`.

### `GET /api/complaints`
Lists complaints filtered by role and optional query parameters:
- `status`: e.g. `Submitted`, `Assigned`, `In Progress`, `Resolved`
- `category`: Category name
- `ward_id`: Integer
- `priority`: `Low`, `Medium`, `High`, `Urgent`
- `mine_only`: `true` or `false`

### `POST /api/complaints/{id}/images`
Uploads issue photograph or resolution completion proof.
- `image_type`: `complaint_photo` or `resolution_proof`
- `file`: Image binary

### `PATCH /api/complaints/{id}/assign`
Assigns complaint to a municipal department and field specialist. (Admin / Officer only).

### `PATCH /api/complaints/{id}/status`
Transitions complaint lifecycle state (e.g., to `In Progress` or `Resolved`).

### `POST /api/complaints/{id}/confirm`
Citizen confirmation / upvote for an existing issue.

### `POST /api/complaints/{id}/feedback`
Citizen satisfaction rating (1-5 stars) and dispute/reopening request.

---

## 4. Public Endpoints (`/api/public`)

### `GET /api/public/transparency`
Aggregated municipal metrics and ward performance.

### `GET /api/public/hotspots`
Coordinates of open complaints for Leaflet interactive mapping.

### `GET /api/public/track/{uid}`
Public status lookup by tracking ID (e.g., `CMP-2026-1001`).

