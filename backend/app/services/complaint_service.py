"""
Complaint lifecycle and workflow management service.
Handles complaint creation, role-scoped retrieval, assignment, status updates,
resolution notes, and status history audit trail.
"""
from datetime import datetime
import random
from typing import Optional, List
from backend.app.cache import cache_invalidate
from backend.app.database import fetch_all, fetch_one, execute_insert, execute_query
from backend.app.services.routing_service import suggest_routing, calculate_sla_due
from backend.app.ml.classifier_service import predict_category, assess_priority

ALLOWED_STATUSES = [
    "Submitted",
    "Pending",
    "Under Review",
    "Assigned",
    "In Progress",
    "Resolved",
    "Rejected",
]


def generate_complaint_uid() -> str:
    year = datetime.now().year
    rand_id = random.randint(1000, 9999)
    uid = f"CMP-{year}-{rand_id}"
    while fetch_one("SELECT id FROM complaints WHERE complaint_uid = ?;", (uid,)):
        rand_id = random.randint(1000, 9999)
        uid = f"CMP-{year}-{rand_id}"
    return uid


def create_complaint(data: dict, citizen_id: int) -> dict:
    title = (data.get("title") or "").strip()
    desc = (data.get("description") or "").strip()
    category = data.get("category")
    priority = data.get("priority")
    is_emergency = 1 if data.get("is_emergency") else 0

    lat = float(data.get("latitude") if data.get("latitude") is not None else 12.9716)
    lon = float(data.get("longitude") if data.get("longitude") is not None else 77.5946)
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        raise ValueError("Invalid GPS coordinates provided.")

    ward_id = int(data.get("ward_id") or 1)
    if not fetch_one("SELECT id FROM wards WHERE id = ?;", (ward_id,)):
        first_ward = fetch_one("SELECT id FROM wards ORDER BY id ASC LIMIT 1;")
        ward_id = first_ward["id"] if first_ward else 1

    address = (data.get("address") or "").strip()
    landmark = (data.get("landmark") or "").strip()

    # Use provided AI analysis (e.g. from Gemini) or run local ML analysis
    ai_cat = data.get("ai_suggested_category")
    ai_conf = data.get("category_confidence")
    ai_prio = data.get("ai_suggested_priority")
    recommended_dept_id = data.get("_ai_department_id")

    if not ai_cat or ai_conf is None:
        ai_cat_res = predict_category(f"{title} {desc}")
        ai_cat = ai_cat or ai_cat_res["category"]
        ai_conf = ai_conf if ai_conf is not None else ai_cat_res["confidence"]

    if not category or category == "Auto-Detect":
        category = ai_cat

    if not ai_prio:
        prio_res = assess_priority(f"{title} {desc}", category, is_emergency=bool(is_emergency))
        ai_prio = prio_res["priority"]

    if not priority or (is_emergency and priority not in ("Urgent",)):
        priority = "Urgent" if is_emergency else ai_prio

    sla_due = calculate_sla_due(priority)
    routing = suggest_routing(category, ward_id, priority)
    assigned_dept = recommended_dept_id or routing["department_id"]
    uid = generate_complaint_uid()

    complaint_id = execute_insert(
        """
        INSERT INTO complaints (
            complaint_uid, citizen_id, title, description, category,
            ai_suggested_category, category_confidence, priority, ai_suggested_priority,
            is_emergency, status, latitude, longitude, address, landmark, ward_id,
            assigned_department_id, assigned_worker_id, resolution_notes, sla_due_at,
            created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, ?, '', ?, datetime('now'), datetime('now'));
        """,
        (
            uid, citizen_id, title, desc, category,
            ai_cat, ai_conf, priority, ai_prio,
            is_emergency, lat, lon, address, landmark, ward_id,
            assigned_dept, routing["suggested_worker_id"], sla_due,
        ),
    )

    initial_remark = (
        f"Complaint submitted with AI recommendation ({category}, {priority} priority"
        f"{', EMERGENCY' if is_emergency else ''})."
    )
    execute_insert(
        """
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, NULL, 'Submitted', ?, ?);
        """,
        (complaint_id, citizen_id, initial_remark),
    )

    cache_invalidate("public_summary", "public_complaints_default", "departments_list")
    return get_complaint_by_id(complaint_id)


def get_complaint_by_id(complaint_id: int, viewer_user: Optional[dict] = None) -> Optional[dict]:
    query = """
    SELECT c.*,
           w.ward_name, w.ward_number, w.zone,
           d.name AS department_name,
           u_cit.name AS citizen_name, u_cit.phone AS citizen_phone, u_cit.email AS citizen_email,
           u_work.name AS worker_name, u_work.phone AS worker_phone
    FROM complaints c
    LEFT JOIN wards w ON c.ward_id = w.id
    LEFT JOIN departments d ON c.assigned_department_id = d.id
    LEFT JOIN users u_cit ON c.citizen_id = u_cit.id
    LEFT JOIN users u_work ON c.assigned_worker_id = u_work.id
    WHERE c.id = ?;
    """
    row = fetch_one(query, (complaint_id,))
    if not row:
        return None

    if viewer_user:
        is_owner = viewer_user["id"] == row["citizen_id"]
        is_admin = viewer_user["role"] == "administrator"
        is_dept_staff = (
            viewer_user["role"] in ("department_officer", "field_worker")
            and (
                viewer_user.get("department_id") == row.get("assigned_department_id")
                or viewer_user["id"] == row.get("assigned_worker_id")
            )
        )
        if not (is_owner or is_admin or is_dept_staff):
            return None

    row["images"] = fetch_all(
        "SELECT * FROM complaint_images WHERE complaint_id = ? ORDER BY uploaded_at ASC;",
        (complaint_id,),
    )
    row["history"] = fetch_all(
        """
        SELECT h.*, u.name AS actor_name, u.role AS actor_role
        FROM status_history h
        LEFT JOIN users u ON h.actor_id = u.id
        WHERE h.complaint_id = ?
        ORDER BY h.changed_at ASC, h.id ASC;
        """,
        (complaint_id,),
    )
    return row


def list_complaints(user: dict, filters: dict = None) -> List[dict]:
    filters = filters or {}
    params = []
    conditions = ["1=1"]

    role = user.get("role")
    user_id = user.get("id")

    if role == "citizen":
        conditions.append("c.citizen_id = ?")
        params.append(user_id)
    elif role == "department_officer":
        dept_id = user.get("department_id")
        if dept_id:
            conditions.append("c.assigned_department_id = ?")
            params.append(dept_id)
        else:
            return []
    elif role == "field_worker":
        conditions.append("(c.assigned_worker_id = ? OR c.assigned_department_id = ?)")
        params.extend([user_id, user.get("department_id") or -1])

    if filters.get("status"):
        conditions.append("c.status = ?")
        params.append(filters["status"])
    if filters.get("category"):
        conditions.append("c.category = ?")
        params.append(filters["category"])
    if filters.get("priority"):
        conditions.append("c.priority = ?")
        params.append(filters["priority"])
    if filters.get("department_id"):
        conditions.append("c.assigned_department_id = ?")
        params.append(int(filters["department_id"]))
    if filters.get("is_emergency") is not None:
        conditions.append("c.is_emergency = ?")
        params.append(1 if filters["is_emergency"] else 0)

    query = f"""
    SELECT c.*,
           w.ward_name, w.ward_number, w.zone,
           d.name AS department_name,
           u_cit.name AS citizen_name,
           u_work.name AS worker_name,
           COALESCE(img_cnt.cnt, 0) AS image_count
    FROM complaints c
    LEFT JOIN wards w ON c.ward_id = w.id
    LEFT JOIN departments d ON c.assigned_department_id = d.id
    LEFT JOIN users u_cit ON c.citizen_id = u_cit.id
    LEFT JOIN users u_work ON c.assigned_worker_id = u_work.id
    LEFT JOIN (
        SELECT complaint_id, COUNT(*) AS cnt
        FROM complaint_images
        GROUP BY complaint_id
    ) img_cnt ON img_cnt.complaint_id = c.id
    WHERE {' AND '.join(conditions)}
    ORDER BY
        c.is_emergency DESC,
        CASE c.priority
            WHEN 'Urgent' THEN 1
            WHEN 'High' THEN 2
            WHEN 'Medium' THEN 3
            ELSE 4
        END,
        c.created_at DESC;
    """
    return fetch_all(query, tuple(params))


def get_status_counts(user: dict) -> dict:
    """Computes counts via a single aggregate SQL query instead of loading all complaint rows."""
    role = user.get("role")
    user_id = user.get("id")
    params = []
    where_clause = "1=1"

    if role == "citizen":
        where_clause = "citizen_id = ?"
        params.append(user_id)
    elif role == "department_officer":
        dept_id = user.get("department_id")
        if not dept_id:
            return {"total": 0, "pending": 0, "in_progress": 0, "resolved": 0, "emergency": 0}
        where_clause = "assigned_department_id = ?"
        params.append(dept_id)
    elif role == "field_worker":
        where_clause = "(assigned_worker_id = ? OR assigned_department_id = ?)"
        params.extend([user_id, user.get("department_id") or -1])

    row = fetch_one(
        f"""
        SELECT
            COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status IN ('Submitted', 'Pending', 'Under Review', 'Assigned') THEN 1 ELSE 0 END), 0) AS pending,
            COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress,
            COALESCE(SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END), 0) AS resolved,
            COALESCE(SUM(CASE WHEN is_emergency = 1 THEN 1 ELSE 0 END), 0) AS emergency
        FROM complaints
        WHERE {where_clause};
        """,
        tuple(params),
    ) or {}
    return {
        "total": int(row.get("total") or 0),
        "pending": int(row.get("pending") or 0),
        "in_progress": int(row.get("in_progress") or 0),
        "resolved": int(row.get("resolved") or 0),
        "emergency": int(row.get("emergency") or 0),
    }


def assign_complaint(complaint_id: int, department_id: int, worker_id: Optional[int], actor_id: int, remarks: str = "") -> dict:
    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise ValueError("Complaint not found.")

    if not fetch_one("SELECT id FROM departments WHERE id = ?;", (department_id,)):
        raise ValueError("Selected department does not exist.")

    if worker_id is not None and not fetch_one("SELECT id FROM users WHERE id = ? AND role IN ('field_worker', 'department_officer');", (worker_id,)):
        raise ValueError("Selected staff member does not exist.")

    old_status = complaint["status"]
    new_status = "Assigned" if old_status in ("Submitted", "Under Review", "Assigned") else old_status

    execute_query(
        """
        UPDATE complaints
        SET assigned_department_id = ?,
            assigned_worker_id = ?,
            status = ?,
            updated_at = datetime('now')
        WHERE id = ?;
        """,
        (department_id, worker_id, new_status, complaint_id),
    )

    execute_insert(
        """
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, ?, ?, ?, ?);
        """,
        (complaint_id, old_status, new_status, actor_id, remarks.strip() or "Assigned to department."),
    )

    cache_invalidate("public_summary", "public_complaints_default", "departments_list")
    return get_complaint_by_id(complaint_id)


def update_complaint_status(
    complaint_id: int,
    new_status: str,
    actor_id: int,
    remarks: str = "",
    resolution_notes: Optional[str] = None,
) -> dict:
    if new_status not in ALLOWED_STATUSES:
        raise ValueError(f"Invalid status '{new_status}'. Allowed: {', '.join(ALLOWED_STATUSES)}")

    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise ValueError("Complaint not found.")

    old_status = complaint["status"]
    notes_to_save = (resolution_notes if resolution_notes is not None else complaint.get("resolution_notes") or "").strip()

    execute_query(
        """
        UPDATE complaints
        SET status = ?,
            resolution_notes = ?,
            updated_at = datetime('now')
        WHERE id = ?;
        """,
        (new_status, notes_to_save, complaint_id),
    )

    history_remark = (remarks or "").strip()
    if not history_remark:
        history_remark = notes_to_save if (new_status == "Resolved" and notes_to_save) else f"Status updated to {new_status}."

    execute_insert(
        """
        INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
        VALUES (?, ?, ?, ?, ?);
        """,
        (complaint_id, old_status, new_status, actor_id, history_remark),
    )

    cache_invalidate("public_summary", "public_complaints_default", "departments_list")
    return get_complaint_by_id(complaint_id)
