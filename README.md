# CivicCase — AI-Powered Community Complaint & Smart Civic Issue Management System

A centralized, role-based web platform for reporting, analyzing, prioritizing, assigning, and resolving civic complaints across **Citizen**, **Department Staff**, and **Administrator** workflows.

> **Academic Project Notice:** This application is a college Community Service Project prototype. It is not an official government portal.

---

## Core Features

### 1. Citizen Module
- Citizen registration and JWT-based login (public registration creates citizen accounts only).
- **Citizen Dashboard:** Displays personal status summary counts alongside **all community complaints** recorded in the portal (sanitized — no private citizen names, emails, or phone numbers). Clicking any row opens the read-only public status tracker.
- **My Complaints:** Displays **only the logged-in citizen's own posted complaints** with search, status/emergency filters, full case details, photo evidence, location map, status timeline, and public resolution notes.
- **Guided Submission:** Title, category (or auto-detect), description, priority (or auto-assess), emergency flag, ward/area, address, landmark, browser GPS / interactive Leaflet map pin, and optional photo evidence (`.jpg`, `.jpeg`, `.png`, `.webp`, max 10 MB).

### 2. Staff / Department Module
- Role-based login (`department_officer` and `field_worker`) with department-scoped access.
- Separate **Assigned to me** and **Department queue** views plus **Emergency** queue filtering.
- Update complaint status (`Submitted`, `Pending`, `Under Review`, `Assigned`, `In Progress`, `Resolved`, `Rejected`), record public resolution notes/remarks, and optionally upload resolution proof photographs.
- Department officers can assign department complaints to field staff.

### 3. Administrator Module
- System overview showing unassigned/ageing complaints, portal counts, and sortable department workload bars (with accessible table toggle).
- Monitor and filter all registered complaints and emergency reports.
- Assign complaints to departments and staff members.
- Full CRUD management for **users** (citizens, department officers, field staff, administrators) and **departments**.

### 4. AI-Assisted Complaint Analysis
- **Google Gemini API Integration** (`backend/app/services/gemini_service.py`): Uses `GEMINI_API_KEY` and `GEMINI_MODEL` (default `gemini-flash-latest` with dynamic `/v1beta/models` auto-discovery) for classification, priority scoring, department recommendation, and image evidence analysis.
- **Graceful Local ML Fallback:** Falls back automatically to the local scikit-learn `TfidfVectorizer` + `LogisticRegression` model, keyword priority scorer, and Pillow image analyzer when Gemini is unavailable.
- **Duplicate Complaint Detection** (`POST /api/ai/duplicates`): TF-IDF cosine similarity + Jaccard overlap + category match + GPS Haversine proximity (<= 500 m) to suggest similar records for human review (never deletes complaints automatically).
- **AI Status** (`GET /api/ai/status`): Reports configuration status without exposing any API key.

---

## Project Structure

```
AI-Community-Complaint-Management-System/
├── .env                             # Single environment file (gitignored — never commit)
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint, CORS & static frontend mount
│   │   ├── config.py                # Env loader, paths, JWT, Supabase & Gemini settings
│   │   ├── database.py              # Dual SQLite / Supabase PostgreSQL database layer
│   │   ├── cache.py                 # Thread-safe TTL cache with automatic invalidation
│   │   ├── auth.py                  # JWT issuance & RBAC guards
│   │   ├── models/schemas.py        # Pydantic request/response models
│   │   ├── api/                     # auth, complaints, ai, admin, public routers
│   │   ├── services/                # complaint_service, routing_service, gemini_service, supabase_service
│   │   └── ml/                      # classifier_service, dataset, train script, .joblib artifacts
│   ├── uploads/                     # Local fallback upload directory
│   ├── requirements.txt             # Python dependencies
│   └── run_backend.py               # Server runner (defaults to http://127.0.0.1:8000)
├── database/
│   ├── schema.sql                   # SQLite 6-table DDL
│   ├── seed_data.sql                # Default wards, departments & demo accounts
│   ├── supabase_schema.sql          # PostgreSQL schema & indexes for Supabase
│   ├── supabase_full_schema_and_seed.sql # Full PostgreSQL schema + seed snapshot
│   ├── supabase_rls.sql             # Row Level Security policies for Supabase
│   └── community_complaints.db      # Local SQLite database (offline fallback)
├── frontend/
│   ├── index.html                   # Public overview, civic info, guidelines, FAQ & tracker
│   ├── login.html                   # Sign in & citizen registration
│   ├── portal.html                  # Role-based workspace (Citizen / Staff / Admin)
│   ├── css/design-system.css        # Civic-service stylesheet
│   └── js/                          # config.js, api.js, ui.js, map.js, landing.js, portal.js
├── docs/                            # ARCHITECTURE.md, API_DOCUMENTATION.md, AI_METHODOLOGY.md
└── tests/                           # test_system.py, verify_live_server.py
```

---

## Single `.env` Configuration (Supabase & Gemini)

Keep **only one `.env` file** at the project root (`AI-Community-Complaint-Management-System/.env`). It is gitignored — never commit real keys.

```env
HOST=127.0.0.1
PORT=8000

SECRET_KEY=replace_with_a_strong_random_secret
ACCESS_TOKEN_EXPIRE_MINUTES=1440

# "supabase" for Supabase PostgreSQL + Storage, or "sqlite" for local offline mode
DB_BACKEND=supabase

# Supabase project settings (Dashboard -> Project Settings -> API / Database)
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_DB_URL=postgresql://postgres:URL_ENCODED_PASSWORD@db.YOUR_PROJECT_REF.supabase.co:5432/postgres
SUPABASE_STORAGE_BUCKET=complaint-images

# Optional: Google Gemini API
GEMINI_API_KEY=
GEMINI_MODEL=gemini-flash-latest
```

> **Security:** Never expose `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SECRET_KEY`, or `GEMINI_API_KEY` in frontend code or public repositories.

---

## Supabase Setup Steps

1. **Create a Supabase Project** and copy your Project URL, publishable/anon key, service role/secret key, and PostgreSQL connection string into `.env`.
   *(If your database password contains special characters like `@` or `#`, URL-encode them in `SUPABASE_DB_URL`.)*
2. **Apply the Schema & Seed Data** in Supabase **SQL Editor → New Query**:
   - Run `database/supabase_full_schema_and_seed.sql` (or `database/supabase_schema.sql` for a fresh empty schema).
3. **Apply Row Level Security (RLS)**:
   - Run `database/supabase_rls.sql` in the SQL Editor.
   - Public anon/publishable keys can only read `wards` and `departments`; private tables (`users`, `complaints`, `complaint_images`, `status_history`) are locked down so all access goes through the FastAPI backend's JWT + RBAC checks.
4. **Create Storage Bucket**:
   - Create a public bucket named `complaint-images` (10 MB limit; MIME types: `image/jpeg`, `image/png`, `image/webp`).
   - Uploaded complaint photos and resolution proofs are stored in this bucket when Supabase is reachable, with automatic local `/uploads/` fallback if unavailable.

---

## How to Run

### 1. Install Dependencies
```powershell
cd "d:\CSP 1\AI-Community-Complaint-Management-System"
python -m pip install -r backend\requirements.txt
```

### 2. Start the Application
```powershell
python backend\run_backend.py
```

### 3. Open in Browser
- **Public Portal & Tracker:** `http://127.0.0.1:8000/`
- **Login / Register:** `http://127.0.0.1:8000/login.html`
- **Role Portal:** `http://127.0.0.1:8000/portal.html`
- **API Docs (Swagger):** `http://127.0.0.1:8000/docs`

### 4. Run Tests
```powershell
python tests\test_system.py
```
*(With the server running on port 8000:)*
```powershell
python tests\verify_live_server.py
```

---

## Local Evaluation Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@bbmp.gov.in` | `admin123` |
| **Citizen** | `citizen@bengaluru.in` | `citizen123` |
| **Department Officer (Roads)** | `officer.roads@bbmp.gov.in` | `officer123` |
| **Field Staff (Roads)** | `worker.rajesh@bbmp.gov.in` | `worker123` |
| **Field Staff (SWM)** | `worker.suresh@bbmp.gov.in` | `worker123` |
