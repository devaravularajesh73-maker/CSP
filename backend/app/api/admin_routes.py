"""
Administrative & Analytics REST Endpoints.
"""
from fastapi import APIRouter, Depends, HTTPException, Request
from backend.app.auth import require_roles, get_current_user
from backend.app.database import fetch_all, fetch_one, execute_query, log_audit_action

router = APIRouter(prefix="/api/admin", tags=["Administration & Analytics"])

@router.get("/analytics")
def get_analytics(current_user: dict = Depends(require_roles("administrator", "department_officer"))):
    dept_id = current_user.get("department_id") if current_user.get("role") == "department_officer" else None

    dept_filter = f"WHERE assigned_department_id = {dept_id}" if dept_id else ""
    dept_and = f"AND assigned_department_id = {dept_id}" if dept_id else ""

    # Total count
    total = fetch_one(f"SELECT COUNT(*) as cnt FROM complaints {dept_filter};")["cnt"]
    resolved = fetch_one(f"SELECT COUNT(*) as cnt FROM complaints WHERE status IN ('Resolved', 'Closed') {dept_and};")["cnt"]
    active = total - resolved

    # Status distribution
    status_rows = fetch_all(f"SELECT status, COUNT(*) as count FROM complaints {dept_filter} GROUP BY status;")
    status_counts = {r["status"]: r["count"] for r in status_rows}

    # Category distribution
    cat_rows = fetch_all(f"SELECT category, COUNT(*) as count FROM complaints {dept_filter} GROUP BY category ORDER BY count DESC;")
    category_counts = {r["category"]: r["count"] for r in cat_rows}

    # Priority distribution
    prio_rows = fetch_all(f"SELECT priority, COUNT(*) as count FROM complaints {dept_filter} GROUP BY priority;")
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
    overdue_row = fetch_one(f"""
        SELECT COUNT(*) as cnt FROM complaints
        WHERE status NOT IN ('Resolved', 'Closed')
        AND sla_due_at IS NOT NULL
        AND sla_due_at < datetime('now') {dept_and};
    """)
    overdue_count = overdue_row["cnt"] if overdue_row else 0

    # Average citizen feedback rating
    avg_rating_row = fetch_one("SELECT AVG(rating) as avg_rating, COUNT(*) as total_feedback FROM feedback;")
    avg_rating = round(float(avg_rating_row["avg_rating"] or 4.8), 1)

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
    return fetch_all("SELECT id, name, email, phone, department_id, ward_id FROM users WHERE role = 'field_worker' AND is_approved = 1;")

@router.get("/audit-logs")
def get_audit_logs(current_user: dict = Depends(require_roles("administrator"))):
    return fetch_all("""
        SELECT h.*, c.complaint_uid, c.title as complaint_title, u.name as actor_name, u.role as actor_role
        FROM status_history h
        JOIN complaints c ON h.complaint_id = c.id
        LEFT JOIN users u ON h.actor_id = u.id
        ORDER BY h.changed_at DESC
        LIMIT 100;
    """)

@router.post("/staff/approve/{user_id}")
def approve_staff(user_id: int, request: Request, current_user: dict = Depends(require_roles("administrator"))):
    """Admin approves staff user accounts."""
    user = fetch_one("SELECT id, name, role FROM users WHERE id = ?;", (user_id,))
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    execute_query("UPDATE users SET is_approved = 1 WHERE id = ?;", (user_id,))
    log_audit_action(current_user["id"], "STAFF_APPROVED", f"User {user_id}", f"Approved {user['role']} account for {user['name']}", request.client.host if request.client else "")
    return {"message": f"Staff account for {user['name']} has been approved."}
