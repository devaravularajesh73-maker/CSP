# CIVIX.AI — Agentic AI Community Complaint Management System
> **Centralized Civic Grievance Triage, Smart Department Dispatch, and Public Transparency Portal for Bengaluru (BBMP)**  
> *Namma Ooru, Namma Javabdari — Report. Track. Resolve.*

---

## 🌟 Overview

**CIVIX.AI** is an intelligent, bilingual civic complaint management website built according to the **CIVIX-AI Project Proposal & UI/UX Specification v1.0**. It empowers citizens to report community grievances (garbage accumulation, hazardous potholes, dark streetlights, drainage blockage, water leaks) with photographs and GPS geotagging. 

Designed with the **Neutral Elegance** design system (cream `#FFDBBB`, sand `#CCBEB1`, mocha `#997E67`, espresso `#664930`, and warm background `#FFFAF5`), the system combines:
1. **Bilingual Agentic AI** (English & **ಕನ್ನಡ**): Evaluates text and image heuristics to predict categories with confidence scores.
2. **Urgency & Risk Assessment**: Calculates priority scores (0–100) and maps them to strict SLA targets (6h to 72h).
3. **Geospatial Duplicate Detection**: Uses Haversine distance ($\le 300\text{ m}$) to prevent redundant tickets while allowing residents to upvote existing issues.
4. **Smart Department Routing**: Automatically allocates cases to the right municipal department and field specialists.
5. **Field Proof-of-Work Verification**: Field staff upload completion proof photos before cases can be marked resolved.
6. **Citizen Feedback & Dispute Reopening**: Citizens can accept resolutions with 5-star ratings or dispute and reopen cases.
7. **Public Transparency Scorecard**: Interactive Leaflet + OpenStreetMap civic hotspot map and ward accountability metrics.

---

## 🎨 UI/UX Design System ("Neutral Elegance")

| Token / Color | Hex | Role | Where It Is Used |
| :--- | :--- | :--- | :--- |
| **Cream** | `#FFDBBB` | Highlight Surface | AI advisor callout, hero banner, active nav items, selected states |
| **Sand** | `#CCBEB1` | Borders & Neutral Fill | Dividers, card borders, input borders, disabled controls, "Submitted" chip |
| **Mocha** | `#997E67` | Secondary Accent | Icons, secondary metrics, non-urgent map markers, metadata text |
| **Espresso** | `#664930` | Primary Brand | Primary buttons, navbar brand, headings, links, focus rings, table headers |
| **Page BG** | `#FFFAF5` | Supporting Tint | Default warm page background |
| **Body Text** | `#2B1D12` | Supporting Ink | Form values, body text (near-black brown) |

### Semantic Lifecycle Status Chips (Section 19.7)
- **Submitted**: `#CCBEB1` / `#2B1D12`
- **AI Review**: `#FFDBBB` / `#664930`
- **Assigned**: `#FFFFFF` / `#664930` (with mocha outline)
- **In Progress**: `#F3D9A4` / `#5A3B00`
- **Resolution Submitted**: `#D5E3E8` / `#24485A`
- **Resolved**: `#D6E5CF` / `#2F5222`
- **Closed**: `#664930` / `#FFFFFF`
- **Reopened / Overdue / High Priority**: `#F4D3CB` / `#7A2A1A`

---

## 🏗️ System Architecture

```
AI-Community-Complaint-Management-System/
├── backend/                  # Python FastAPI Backend
│   ├── app/
│   │   ├── main.py           # FastAPI entrypoint, CORS & static frontend mounting
│   │   ├── config.py         # App configuration & JWT settings
│   │   ├── database.py       # Dual SQLite (zero-config) & MySQL engine
│   │   ├── auth.py           # JWT Authentication & RBAC role guards
│   │   ├── models/           # Pydantic request/response schemas
│   │   ├── api/              # REST Endpoints (Auth, AI, Complaints, Admin, Public)
│   │   ├── services/         # Lifecycle workflow, routing, and notifications
│   │   └── ml/               # Bilingual ML model, dataset & inference
│   ├── uploads/              # Photo evidence storage
│   ├── requirements.txt      # Python dependencies
│   └── run_backend.py        # Standalone server runner
├── database/                 # Database Assets
│   ├── schema.sql            # Production MySQL 8.0 DDL
│   ├── seed_data.sql         # SQL seed statements
│   └── community_complaints.db # Pre-seeded SQLite database
├── frontend/                 # Responsive Civic Tech Web Application (HTML/CSS/JS)
│   ├── index.html            # Public Dashboard, Hotspot Map, 3-Step Guide & Tracker
│   ├── login.html            # Sign In, Registration, Password Toggle & 1-Click Role Switcher
│   ├── portal.html           # Role-based workspace (Citizen, Admin, Officer, Worker)
│   ├── css/styles.css        # Neutral Elegance design system & responsive styling
│   └── js/
│       ├── config.js         # API endpoints configuration
│       ├── i18n.js           # Bilingual English & Kannada (ಕನ್ನಡ) switcher
│       ├── api.js            # REST API wrapper
│       ├── map.js            # Leaflet + OpenStreetMap integration with Neutral Elegance markers
│       ├── landing.js        # Public metrics & live tracking logic
│       └── portal.js         # 4-step wizard, AI transparency labels & triage logic
└── docs/                     # Technical Documentation
    ├── ARCHITECTURE.md       # Architectural blueprints & state machines
    ├── API_DOCUMENTATION.md  # Comprehensive REST API reference
    └── AI_METHODOLOGY.md     # Scikit-learn classifier, formulas & SLA matrix
```

---

## ⚡ Quick Start Guide

### 1. Requirements
- Python 3.10+ (Python 3.13 tested)
- Modern web browser (Chrome, Edge, Firefox)

### 2. Install Dependencies
```bash
pip install -r backend/requirements.txt
```

### 3. Run the Backend & Website
```bash
python backend/run_backend.py
```
*The database automatically creates all tables and seeds BBMP wards, departments, test users, and complaints on first launch.*

Open your browser to:
- **Unified Website Portal:** `http://localhost:8000/`
- **Interactive Swagger REST API Docs:** `http://localhost:8000/docs`

---

## 👥 Demo User Credentials (1-Click Login Available)

On the login page and portal, you can switch between any of the 4 roles with **one click** using the top quick-demo bar, or sign in manually:

| Role | Email | Password | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Chief Administrator** | `admin@bbmp.gov.in` | `admin123` | Oversees all BBMP wards, triages AI suggestions, dispatches departments & workers, monitors SLA alerts. |
| **Citizen (Priya)** | `citizen@bengaluru.in` | `citizen123` | Submits grievances with GPS pin & photos, tracks status, upvotes community issues, rates resolutions. |
| **Department Officer (Roads)** | `officer.roads@bbmp.gov.in` | `officer123` | Manages Road Infrastructure queue, allocates work to field workers, monitors ward SLAs. |
| **Field Worker (Rajesh)** | `worker.rajesh@bbmp.gov.in` | `worker123` | Mobile-friendly view: accepts tasks, starts work, uploads completion proof photos, marks resolved. |

---

## 🌐 Bilingual Support (English & ಕನ್ನಡ)

Click the **ಕನ್ನಡ / English** toggle button in the top navigation bar at any time to instantly translate the entire interface, instructions, forms, and status badges between English and Kannada.
