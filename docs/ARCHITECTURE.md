# System Architecture
## Agentic AI Community Complaint Management System

This document outlines the architectural blueprint, data flow, security boundary, and modular decomposition of the **Agentic AI Community Complaint Management System**.

---

## 1. High-Level Architecture Overview

```
                                  +------------------------------------+
                                  |     Browser / Web Clients          |
                                  |  (Desktop, Tablet & Mobile Views)  |
                                  +-----------------+------------------+
                                                    |
                                    REST API (JSON) | Over HTTPS
                                                    v
+---------------------------------------------------------------------------------------------------+
|                                   Python FastAPI Backend Service                                  |
|                                                                                                   |
|  +--------------------+   +-----------------------+   +-------------------+   +----------------+  |
|  | Authentication &   |   | Complaint Lifecycle   |   | Agentic AI        |   | Municipal      |  |
|  | JWT Role Guards    |   | Workflow Service      |   | Inference Engine  |   | Analytics &    |  |
|  | (RBAC: 4 Roles)    |   | (SLA & Audit Log)     |   | (TF-IDF + Rules)  |   | Public Portal  |  |
|  +--------------------+   +-----------------------+   +-------------------+   +----------------+  |
|                                                               |                                   |
|                                                               v                                   |
|                                               +-------------------------------+                   |
|                                               | ML Model & Vectorizer (.joblib)|                  |
|                                               | Bilingual English & Kannada   |                   |
|                                               +-------------------------------+                   |
+---------------------------------------------------+-----------------------------------------------+
                                                    |
                                                    | SQL Engine
                                                    v
+---------------------------------------------------------------------------------------------------+
|                                          Database Layer                                           |
|       SQLite (Default zero-config)  /  MySQL 8.0+ Enterprise (Switchable via Environment)         |
|                                                                                                   |
|   [users]   [complaints]   [departments]   [wards]   [complaint_images]   [status_history]        |
|   [community_confirmations]                [feedback]                     [notifications]         |
+---------------------------------------------------------------------------------------------------+
```

---

## 2. Layered Component Decomposition

### A. Frontend Layer (`frontend/`)
Built with modern HTML5, CSS3 design systems, and modular Vanilla ES6 JavaScript:
- **`index.html`**: Public Landing Page, Live Hotspot Map (Leaflet + OpenStreetMap), Real-time Tracking Lookup, and BBMP Transparency Scorecard.
- **`portal.html`**: Unified, role-aware application workspace for Citizens, Municipal Administrators, Department Officers, and Field Specialists.
- **`login.html`**: Authentication portal with one-click demo role switches.
- **`js/i18n.js`**: Instant bilingual engine dynamically switching the complete UI between **English** and **Kannada (ಕನ್ನಡ)**.
- **`js/map.js`**: Interactive Leaflet & OpenStreetMap mapping for GPS pin geotagging and complaint hotspot clustering.
- **`js/api.js`**: REST client with automatic Bearer token injection and error handling.

### B. Backend REST API Layer (`backend/app/`)
Built on Python 3.13 and FastAPI:
- **`api/auth_routes.py`**: User registration, login, token issuance, profile queries, and in-app notifications.
- **`api/ai_routes.py`**: Real-time AI classification, priority scoring, duplicate detection, and image analysis.
- **`api/complaint_routes.py`**: Complete grievance lifecycle (creation, status update, department dispatch, photo evidence, citizen feedback).
- **`api/admin_routes.py`**: Ward-wise analytics, SLA overdue tracking, department/worker lookups, and audit trails.
- **`api/public_routes.py`**: Privacy-compliant open metrics, hotspot markers, and public complaint tracker.

### C. Artificial Intelligence & Machine Learning (`backend/app/ml/`)
- **Category Classifier**: Scikit-Learn TF-IDF vectorizer + Logistic Regression trained on bilingual Kannada and English municipal grievance records.
- **Agentic Priority Assessment**: Combines hazard detection (live wires, deep road craters, cave-ins, flooding) with community confirmations and complaint aging to assign SLA deadlines.
- **Geospatial & Textual Duplicate Detector**: Haversine distance formula ($\le 300\text{ m}$) blended with word-level Jaccard and cosine text similarity to detect nearby duplicate reports.
- **Computer Vision Module**: Heuristic visual tag extractor and severity analyzer for uploaded photos.

### D. Database & Persistence Layer (`database/`)
- **Zero-config SQLite**: Built-in, initializes and seeds immediately upon app startup.
- **MySQL 8.0+ Schema (`database/schema.sql`)**: Production-ready schema with indexed foreign keys, constraints, and audit tables.

---

## 3. Complaint Lifecycle State Machine

```
   [Citizen Submits]
           │
           ▼
     [Submitted] ───────────────► [Rejected] (Invalid / Spam)
           │
           ▼ (AI Triaged)
    [Under Review]
           │
           ▼ (Dispatched)
      [Assigned] ───────────────► [Duplicate-Linked] (Merged to canonical)
           │
           ▼ (Field Worker Starts)
    [In Progress]
           │
           ▼ (Proof Photo Uploaded)
      [Resolved]
       │       │
       │       ▼ (Citizen Disputed)
       │  [Reopened] ──┐
       │               │
       ▼ (Citizen Confirmed / Rated)
    [Closed] ◄─────────┘
```

