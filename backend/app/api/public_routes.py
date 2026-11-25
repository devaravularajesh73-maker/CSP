"""
Public Transparency & Open Access REST Endpoints.
Allows public tracking, hotspot mapping, and anonymized municipal metrics.
"""
from fastapi import APIRouter, HTTPException
from backend.app.database import fetch_all, fetch_one

router = APIRouter(prefix="/api/public", tags=["Public Portal"])

@router.get("/transparency")
def get_transparency_metrics():
    total = fetch_one("SELECT COUNT(*) as cnt FROM complaints;")["cnt"]
    resolved = fetch_one("SELECT COUNT(*) as cnt FROM complaints WHERE status IN ('Resolved', 'Closed');")["cnt"]
    active = total - resolved
    rate = round((resolved / total * 100), 1) if total > 0 else 100.0

    category_counts = fetch_all("SELECT category, COUNT(*) as count FROM complaints GROUP BY category ORDER BY count DESC;")
    ward_counts = fetch_all("""
        SELECT w.ward_name, w.ward_number, w.zone, COUNT(c.id) as count
        FROM wards w
        LEFT JOIN complaints c ON w.id = c.ward_id
        GROUP BY w.id
        ORDER BY count DESC;
    """)

    # Recent public activity (sanitized)
    recent = fetch_all("""
        SELECT c.complaint_uid, c.title, c.category, c.status, c.priority, c.created_at, w.ward_name
        FROM complaints c
        JOIN wards w ON c.ward_id = w.id
        ORDER BY c.created_at DESC
        LIMIT 8;
    """)

    return {
        "portal_name": "Agentic AI Community Complaint Management System",
        "city": "Bengaluru (BBMP)",
        "total_complaints": total,
        "resolved_complaints": resolved,
        "active_complaints": active,
        "resolution_rate_percent": rate,
        "category_distribution": category_counts,
        "ward_distribution": ward_counts,
        "recent_activity": recent
    }

@router.get("/hotspots")
def get_hotspots():
    """
    Returns unresolved civic issues with GPS coordinates for Leaflet map markers.
    Sanitizes citizen identity for privacy compliance.
    """
    rows = fetch_all("""
        SELECT c.id, c.complaint_uid, c.title, c.category, c.priority, c.status,
               c.latitude, c.longitude, c.address, c.landmark, c.upvotes, c.created_at,
               w.ward_name, w.ward_number
        FROM complaints c
        JOIN wards w ON c.ward_id = w.id
        WHERE c.status NOT IN ('Closed', 'Rejected');
    """)
    return rows

@router.get("/track/{complaint_uid}")
def track_complaint(complaint_uid: str):
    c = fetch_one("""
        SELECT c.complaint_uid, c.title, c.description, c.category, c.priority,
               c.status, c.address, c.landmark, c.created_at, c.sla_due_at,
               w.ward_name, w.ward_number, d.name as department_name
        FROM complaints c
        LEFT JOIN wards w ON c.ward_id = w.id
        LEFT JOIN departments d ON c.assigned_department_id = d.id
        WHERE c.complaint_uid = ?;
    """, (complaint_uid.strip().upper(),))

    if not c:
        raise HTTPException(status_code=404, detail=f"No complaint found with ID {complaint_uid}")

    # Fetch audit timeline
    complaint_raw = fetch_one("SELECT id FROM complaints WHERE complaint_uid = ?;", (complaint_uid.strip().upper(),))
    history = fetch_all("""
        SELECT old_status, new_status, remarks, changed_at
        FROM status_history
        WHERE complaint_id = ?
        ORDER BY changed_at ASC;
    """, (complaint_raw["id"],))

    c["timeline"] = history
    return c

