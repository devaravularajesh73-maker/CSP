# System Architecture

## Overview

The **AI-Powered Community Complaint & Smart Civic Issue Management System** uses a clean layered architecture:

1. **Presentation Layer (`frontend/`)**
   - Vanilla HTML5, CSS3, and ES6 JavaScript served directly by FastAPI.
   - Pages: `index.html` (public summary & tracking), `login.html` (auth), `portal.html` (role-based workspace).
   - Leaflet.js is used only for GPS location picking during submission and pin display inside complaint details.

2. **API Layer (`backend/app/api/`)**
   - `auth_routes.py`: Registration (citizen only), JWT login, current profile.
   - `complaint_routes.py`: Submission, role-scoped listing, details, photo upload, assignment, status & resolution notes.
   - `ai_routes.py`: Text classification/triage and image evidence analysis.
   - `admin_routes.py`: Dashboard counts, user CRUD, department CRUD, staff/ward lookups.
   - `public_routes.py`: Aggregate summary counts and Complaint ID status lookup.

3. **Security Layer (`backend/app/auth.py`, `backend/app/database.py`)**
   - Stateless JWT Bearer tokens (`HS256`).
   - Salted `PBKDF2-HMAC-SHA256` password hashing for new accounts (with backwards-compatible verification for pre-seeded SHA-256 demo hashes).
   - Strict RBAC guards (`require_roles`) and department/ownership checks on complaint viewing, image uploads, assignments, and status updates.

4. **Application & AI Layer (`backend/app/services/`, `backend/app/ml/`)**
   - `complaint_service.py`: Complaint lifecycle, emergency handling, resolution notes, and status history logging.
   - `routing_service.py`: Category-to-department recommendation and SLA target calculation.
   - `classifier_service.py`: Text classification (TF-IDF + LogisticRegression + domain keywords), priority scoring, and Pillow image evidence analysis with EXIF GPS extraction.

5. **Data Layer (`database/`)**
   - SQLite database (`database/community_complaints.db`) with 6 core relational tables:
     `wards`, `departments`, `users`, `complaints`, `complaint_images`, `status_history`.
   - Production DDL reference in `database/schema.sql`.

## Complaint Lifecycle

```
Submitted -> Under Review -> Assigned -> In Progress -> Resolved
    \__________________________________________________/-> Rejected
```

Every transition appends an immutable record to `status_history`. Resolution notes are stored on the complaint and visible to Citizens, Staff, and Administrators (and via public tracking by Complaint ID).
