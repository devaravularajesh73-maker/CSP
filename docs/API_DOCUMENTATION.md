# REST API Documentation

Base URL: `http://127.0.0.1:8000/api`

Protected endpoints require header: `Authorization: Bearer <access_token>`.

---

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register a new citizen account. Returns JWT + user profile.
- `POST /api/auth/login` — Authenticate Citizen, Staff, or Admin. Returns JWT + user profile.
- `GET /api/auth/me` — Return the authenticated user profile.

## AI Complaint Analysis (`/api/ai`)
- `GET /api/ai/status` — Returns Gemini configuration status, resolved model, and provider mode (never exposes API keys).
- `POST /api/ai/classify` — Classifies complaint text, estimates priority/SLA, recommends a department, and returns `potential_duplicates`. Uses Gemini API when `GEMINI_API_KEY` is set, with automatic fallback to local scikit-learn ML.
- `POST /api/ai/duplicates` — Authenticated similarity check (TF-IDF cosine + Jaccard + optional GPS proximity) returning potentially similar complaints for human review.
- `POST /api/ai/analyze-image` — Multipart image upload (`.jpg`, `.jpeg`, `.png`, `.webp`, max 10 MB) analyzed by Gemini multimodal vision when configured (or local Pillow heuristics as fallback), plus EXIF GPS extraction.

## Complaints (`/api/complaints`)
- `GET /api/complaints/summary` — Role-scoped counts (`total`, `pending`, `in_progress`, `resolved`, `emergency`).
- `POST /api/complaints` — Submit a complaint (runs AI analysis if category/priority omitted; accepts `is_emergency`, `latitude`, `longitude`, `address`, `landmark`, `ward_id`).
- `GET /api/complaints` — List complaints scoped to user role (`status`, `category`, `priority`, `department_id`, `is_emergency` filters).
- `GET /api/complaints/{id}` — Full complaint details, attached images, and status history (enforces role/ownership access).
- `GET /api/complaints/{id}/history` — Status history timeline for a specific complaint (enforces role/ownership access).
- `POST /api/complaints/{id}/images` — Upload `complaint_photo` or `resolution_proof` (staff/admin only for proof).
- `PATCH /api/complaints/{id}/assign` — Assign department and optional staff member (Admin or own-department Officer).
- `PATCH /api/complaints/{id}/status` — Update complaint status, history remark, and `resolution_notes` (Admin, department Staff, or assigned Worker).

## Administration (`/api/admin`)
- `GET /api/admin/dashboard` — Aggregate complaint, emergency, citizen, staff, department counts, plus `department_breakdown` (Admin only).
- `GET /api/admin/wards` — List wards/areas.
- `GET /api/admin/departments` — List departments with complaint/staff counts.
- `POST /api/admin/departments` — Create department (Admin only).
- `PATCH /api/admin/departments/{id}` — Update department (Admin only).
- `DELETE /api/admin/departments/{id}` — Delete department with no linked complaints (Admin only).
- `GET /api/admin/workers` — List department staff (Admin or own-department Officer).
- `GET /api/admin/users` — List all citizens and staff (Admin only).
- `POST /api/admin/users` — Create citizen, staff, or admin user (Admin only).
- `PATCH /api/admin/users/{id}` — Update user name, phone, role, or department (Admin only).
- `DELETE /api/admin/users/{id}` — Delete unlinked user account (Admin only).

## Public (`/api/public`)
- `GET /api/public/summary` — Public aggregate counts (`total`, `pending`, `in_progress`, `resolved`).
- `GET /api/public/track/{complaint_uid}` — Public status, resolution notes, and timeline lookup by tracking ID.
