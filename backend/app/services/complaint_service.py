"""
Complaint Workflow and Lifecycle Management Service.
Handles state transitions, audit logging, notifications, and permissions.
"""
from datetime import datetime
import random
from typing import Optional, List, Dict, Any
from backend.app.database import fetch_all, fetch_one, execute_insert, execute_query
from backend.app.services.routing_service import suggest_routing, calculate_sla_due
from backend.app.ml.classifier_service import predict_category, assess_priority, detect_duplicates

def generate_complaint_uid() -> str:
    year = datetime.now().year
    rand_id = random.randint(1000, 9999)
    # Check uniqueness
    uid = f"CMP-{year}-{rand_id}"
    while fetch_one("SELECT id FROM complaints WHERE complaint_uid = ?;", (uid,)):
        rand_id = random.randint(1000, 9999)
        uid = f"CMP-{year}-{rand_id}"
    return uid

def create_complaint(data: dict, citizen_id: int) -> dict:
    title = data.get("title", "").strip()
    desc = data.get("description", "").strip()
    category = data.get("category")
    priority = data.get("priority")
    lat = float(data.get("latitude") or 12.9716)
    lon = float(data.get("longitude") or 77.5946)
    ward_id = int(data.get("ward_id") or 1)
    address = data.get("address", "")
    landmark = data.get("landmark", "")
    canonical_id = data.get("canonical_complaint_id")

    # Run AI inference if not provided
    ai_result = predict_category(f"{title} {desc}")
    ai_cat = ai_result["category"]
    ai_conf = ai_result["confidence"]

    if not category or category == "Other":
        category = ai_cat

    prio_result = assess_priority(f"{title} {desc}", category)
    ai_prio = prio_result["priority"]
    if not priority:
        priority = ai_prio

    # SLA and Agentic Routing Suggestion
    sla_due = calculate_sla_due(priority)
    routing = suggest_routing(category, ward_id, priority)
    assigned_dept = routing["department_id"]
    assigned_worker = routing["suggested_worker_id"]

    uid = generate_complaint_uid()

    complaint_id = execute_insert("""
    INSERT INTO complaints (
        complaint_uid, citizen_id, title, description, category,
        ai_suggested_category, category_confidence, priority,
        ai_suggested_priority, status, latitude, longitude,
        address, landmark, ward_id, assigned_department_id,
        assigned_worker_id, canonical_complaint_id, upvotes,
        sla_due_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, datetime('now'), datetime('now'));
    """, (
        uid, citizen_id, title, desc, category,
        ai_cat, ai_conf, priority,
        ai_prio, lat, lon,
        address, landmark, ward_id, assigned_dept,
        assigned_worker, canonical_id, sla_due
    ))

    # Log initial status history
    execute_insert("""
    INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
    VALUES (?, NULL, 'Submitted', ?, 'Complaint registered by citizen with AI-assisted categorization.');
    """, (complaint_id, citizen_id))

    # Add confirmation for the submitting citizen
    try:
        execute_insert("""
        INSERT INTO community_confirmations (complaint_id, user_id)
        VALUES (?, ?);
        """, (complaint_id, citizen_id))
    except Exception:
        pass

    # Send Notification to Admin & Citizen
    create_notification(citizen_id, complaint_id, f"Your complaint {uid} has been submitted successfully.")

    return get_complaint_by_id(complaint_id)

def get_complaint_by_id(complaint_id: int) -> Optional[dict]:
    query = """
    SELECT c.*,
           w.ward_name, w.ward_number, w.zone,
           d.name AS department_name,
           u_cit.name AS citizen_name, u_cit.phone AS citizen_phone,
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

    # Fetch images
    images = fetch_all("SELECT * FROM complaint_images WHERE complaint_id = ? ORDER BY uploaded_at DESC;", (complaint_id,))
    row["images"] = images

    # Fetch status history
    history = fetch_all("""
        SELECT h.*, u.name AS actor_name, u.role AS actor_role
        FROM status_history h
        LEFT JOIN users u ON h.actor_id = u.id
        WHERE h.complaint_id = ?
        ORDER BY h.changed_at ASC;
    """, (complaint_id,))
    row["history"] = history

    # Fetch feedback
    feedback = fetch_one("SELECT * FROM feedback WHERE complaint_id = ?;", (complaint_id,))
    row["feedback"] = feedback

    return row

def list_complaints(user: dict, filters: dict = None) -> List[dict]:
    filters = filters or {}
    params = []
    conditions = ["1=1"]

    role = user.get("role")
    user_id = user.get("id")

    # Role-based access control
    if role == "citizen":
        # Citizens see their own complaints, or public view of unresolved issues
        if filters.get("mine_only", True):
            conditions.append("c.citizen_id = ?")
            params.append(user_id)
    elif role == "department_officer":
        dept_id = user.get("department_id")
        if dept_id:
            conditions.append("c.assigned_department_id = ?")
            params.append(dept_id)
    elif role == "field_worker":
        conditions.append("c.assigned_worker_id = ?")
        params.append(user_id)
    # 'administrator' sees all complaints

    if filters.get("status"):
        conditions.append("c.status = ?")
        params.append(filters["status"])
    if filters.get("category"):
        conditions.append("c.category = ?")
        params.append(filters["category"])
    if filters.get("ward_id"):
        conditions.append("c.ward_id = ?")
        params.append(filters["ward_id"])
    if filters.get("priority"):
        conditions.append("c.priority = ?")
        params.append(filters["priority"])

    query = f"""
    SELECT c.*,
           w.ward_name, w.ward_number, w.zone,
           d.name AS department_name,
           u_cit.name AS citizen_name,
           u_work.name AS worker_name
    FROM complaints c
    LEFT JOIN wards w ON c.ward_id = w.id
    LEFT JOIN departments d ON c.assigned_department_id = d.id
    LEFT JOIN users u_cit ON c.citizen_id = u_cit.id
    LEFT JOIN users u_work ON c.assigned_worker_id = u_work.id
    WHERE {' AND '.join(conditions)}
    ORDER BY
        CASE c.priority
            WHEN 'Urgent' THEN 1
            WHEN 'High' THEN 2
            WHEN 'Medium' THEN 3
            ELSE 4
        END,
        c.created_at DESC;
    """
    rows = fetch_all(query, tuple(params))
    return rows

def assign_complaint(complaint_id: int, department_id: int, worker_id: Optional[int], actor_id: int, remarks: str = "") -> dict:
    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise ValueError("Complaint not found.")

    old_status = complaint["status"]
    new_status = "Assigned"

    execute_query("""
    UPDATE complaints
    SET assigned_department_id = ?,
        assigned_worker_id = ?,
        status = ?,
        updated_at = datetime('now')
    WHERE id = ?;
    """, (department_id, worker_id, new_status, complaint_id))

    execute_insert("""
    INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
    VALUES (?, ?, ?, ?, ?);
    """, (complaint_id, old_status, new_status, actor_id, remarks or f"Assigned to department and field crew."))

    create_notification(complaint["citizen_id"], complaint_id, f"Your complaint {complaint['complaint_uid']} has been assigned to field staff.")
    if worker_id:
        create_notification(worker_id, complaint_id, f"New task assigned: {complaint['title']} ({complaint['complaint_uid']}).")

    return get_complaint_by_id(complaint_id)

def update_complaint_status(complaint_id: int, new_status: str, actor_id: int, remarks: str = "") -> dict:
    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise ValueError("Complaint not found.")

    old_status = complaint["status"]
    execute_query("""
    UPDATE complaints
    SET status = ?,
        updated_at = datetime('now')
    WHERE id = ?;
    """, (new_status, complaint_id))

    execute_insert("""
    INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
    VALUES (?, ?, ?, ?, ?);
    """, (complaint_id, old_status, new_status, actor_id, remarks or f"Status transitioned to {new_status}."))

    create_notification(complaint["citizen_id"], complaint_id, f"Update on {complaint['complaint_uid']}: Status is now '{new_status}'.")
    return get_complaint_by_id(complaint_id)

def add_community_confirmation(complaint_id: int, user_id: int) -> dict:
    try:
        execute_insert("""
        INSERT INTO community_confirmations (complaint_id, user_id)
        VALUES (?, ?);
        """, (complaint_id, user_id))
    except Exception:
        # Already confirmed
        return {"status": "already_confirmed", "upvotes": fetch_one("SELECT upvotes FROM complaints WHERE id = ?;", (complaint_id,))["upvotes"]}

    # Increment upvotes
    execute_query("UPDATE complaints SET upvotes = upvotes + 1 WHERE id = ?;", (complaint_id,))
    c = get_complaint_by_id(complaint_id)

    # Re-evaluate priority if upvotes grow
    if c and c["upvotes"] >= 5 and c["priority"] not in ["High", "Urgent"]:
        execute_query("UPDATE complaints SET priority = 'High' WHERE id = ?;", (complaint_id,))

    return {"status": "success", "upvotes": c["upvotes"]}

def add_feedback(complaint_id: int, citizen_id: int, rating: int, comments: str = "", reopen: bool = False) -> dict:
    complaint = get_complaint_by_id(complaint_id)
    if not complaint:
        raise ValueError("Complaint not found.")

    execute_insert("""
    INSERT INTO feedback (complaint_id, citizen_id, rating, comments, reopen_requested)
    VALUES (?, ?, ?, ?, ?);
    """, (complaint_id, citizen_id, rating, comments, 1 if reopen else 0))

    if reopen:
        update_complaint_status(complaint_id, "Reopened", citizen_id, f"Citizen requested reopening: {comments}")
    else:
        update_complaint_status(complaint_id, "Closed", citizen_id, f"Citizen confirmed resolution with rating {rating}/5.")

    return get_complaint_by_id(complaint_id)

def create_notification(user_id: int, complaint_id: Optional[int], message: str):
    execute_insert("""
    INSERT INTO notifications (user_id, complaint_id, message)
    VALUES (?, ?, ?);
    """, (user_id, complaint_id, message))

def get_user_notifications(user_id: int) -> List[dict]:
    return fetch_all("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20;", (user_id,))

