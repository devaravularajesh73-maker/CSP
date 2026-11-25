"""
Administrative & Analytics REST Endpoints.
"""
from fastapi import APIRouter, Depends
from backend.app.auth import require_roles
from backend.app.database import fetch_all, fetch_one

router = APIRouter(prefix="/api/admin", tags=["Administration & Analytics"])

@router.get("/analytics")
def get_analytics(current_user: dict = Depends(require_roles("administrator", "department_officer"))):
    # Total count
    total = fetch_one("SELECT COUNT(*) as cnt FROM complaints;")["cnt"]
    resolved = fetch_one("SELECT COUNT(*) as cnt FROM complaints WHERE status IN ('Resolved', 'Closed');")["cnt"]
    active = total - resolved

    # Status distribution
    status_rows = fetch_all("SELECT status, COUNT(*) as count FROM complaints GROUP BY status;")
    status_counts = {r["status"]: r["count"] for r in status_rows}

    # Category distribution
    cat_rows = fetch_all("SELECT category, COUNT(*) as count FROM complaints GROUP BY category ORDER BY count DESC;")
    category_counts = {r["category"]: r["count"] for r in cat_rows}

    # Priority distribution
    prio_rows = fetch_all("SELECT priority, COUNT(*) as count FROM complaints GROUP BY priority;")
    priority_counts = {r["priority"]: r["count"] for r in prio_rows}

    # Ward distribution
    ward_rows = fetch_all("""
        SELECT w.ward_name, w.ward_number, COUNT(c.id) as count
        FROM wards w
        LEFT JOIN complaints c ON w.id = c.ward_id
        GROUP BY w.id
        ORDER BY count DESC;
    """)

    # SLA Overdue Count
    overdue_row = fetch_one("""
        SELECT COUNT(*) as cnt FROM complaints
        WHERE status NOT IN ('Resolved', 'Closed')
        AND sla_due_at IS NOT NULL
        AND sla_due_at < datetime('now');
    """)
    overdue_count = overdue_row["cnt"] if overdue_row else 0

    # Average citizen feedback rating
    avg_rating_row = fetch_one("SELECT AVG(rating) as avg_rating, COUNT(*) as total_feedback FROM feedback;")
    avg_rating = round(float(avg_rating_row["avg_rating"] or 4.5), 1)

    return {
        "total_complaints": total,
        "active_complaints": active,
        "resolved_complaints": resolved,
        "overdue_complaints": overdue_count,
        "average_rating": avg_rating,
        "status_distribution": status_counts,
        "category_distribution": category_counts,
        "priority_distribution": priority_counts,
        "ward_distribution": ward_rows
    }

@router.get("/wards")
def get_wards():
    return fetch_all("SELECT * FROM wards ORDER BY ward_number ASC;")

@router.get("/departments")
def get_departments():
    return fetch_all("SELECT * FROM departments ORDER BY id ASC;")

@router.get("/workers")
def get_workers():
    return fetch_all("SELECT id, name, email, phone, department_id, ward_id FROM users WHERE role = 'field_worker';")

@router.get("/audit-logs")
def get_audit_logs(current_user: dict = Depends(require_roles("administrator"))):
    return fetch_all("""
        SELECT h.*, c.complaint_uid, c.title as complaint_title, u.name as actor_name, u.role as actor_role
        FROM status_history h
        JOIN complaints c ON h.complaint_id = c.id
        JOIN users u ON h.actor_id = u.id
        ORDER BY h.changed_at DESC
        LIMIT 50;
    """)

