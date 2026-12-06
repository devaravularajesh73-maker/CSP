"""
Complaint Workflow and Lifecycle Management Service.
Handles state transitions, audit logging, notifications, and permissions.
"""
from datetime import datetime
import random
from typing import Optional, List, Dict, Any
from backend.app.database import fetch_all, fetch_one, execute_insert, execute_query, log_audit_action
from backend.app.services.routing_service import suggest_routing, calculate_sla_due
from backend.app.services.notification_service import send_notification
from backend.app.ml.classifier_service import predict_category, assess_priority, detect_duplicates

def generate_complaint_uid() -> str:
    year = datetime.now().year
    rand_id = random.randint(1000, 9999)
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
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
        raise ValueError("Invalid GPS coordinates provided.")
    ward_id = int(data.get("ward_id") or 1)
    address = data.get("address", "")
    landmark = data.get("landmark", "")
    canonical_id = data.get("canonical_complaint_id")
    pincode = data.get("pincode")
    locality = data.get("locality")
    exif_lat = data.get("exif_lat")
    exif_lng = data.get("exif_lng")
    safety_hazard = data.get("safety_hazard_details")
    loc_accuracy = data.get("location_accuracy")
    corp_name = data.get("corporation_name")
    gba_ward_num = data.get("gba_ward_number")
    muni_zone = data.get("municipal_zone")
    loc_verified = 1 if data.get("location_verified") else 0

    try:
        from backend.app.services.spatial_locator import spatial_locator
        poly = spatial_locator.locate_point(lat, lon)
        if poly:
            gw = poly.get("gba_ward") or {}
            corp_name = corp_name or poly.get("gba_corporation")
            muni_zone = muni_zone or gw.get("zone_name") or poly.get("gba_zone")
            if not gba_ward_num and gw.get("ward_number") and str(gw.get("ward_number")).isdigit():
                gba_ward_num = int(gw["ward_number"])
            loc_verified = 1
    except Exception:
        pass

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

    # Language detection and reference translation
    from backend.app.services.translation_service import detect_language, translation_agent
    det = detect_language(f"{title} {desc}")
    src_lang = data.get("source_language") or det["language"]
    ref_title = title
    ref_desc = desc
    if src_lang != "en":
        ref_title = translation_agent._local_civic_translate(title, src_lang, "en") or title
        ref_desc = translation_agent._local_civic_translate(desc, src_lang, "en") or desc

    uid = generate_complaint_uid()

    complaint_id = execute_insert("""
    INSERT INTO complaints (
        complaint_uid, citizen_id, title, description, category,
        ai_suggested_category, category_confidence, priority,
        ai_suggested_priority, status, latitude, longitude,
        address, landmark, ward_id, assigned_department_id,
        assigned_worker_id, canonical_complaint_id, upvotes,
        sla_due_at, pincode, locality, exif_lat, exif_lng, safety_hazard_details,
        source_language, detected_language, reference_title_en, reference_description_en,
        location_accuracy, location_timestamp, location_verified, corporation_name, gba_ward_number, municipal_zone,
        created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, datetime('now'), datetime('now'));
    """, (
        uid, citizen_id, title, desc, category,
        ai_cat, ai_conf, priority,
        ai_prio, lat, lon,
        address, landmark, ward_id, assigned_dept,
        assigned_worker, canonical_id, sla_due,
        pincode, locality, exif_lat, exif_lng, safety_hazard,
        src_lang, det["language"], ref_title, ref_desc,
        loc_accuracy, loc_verified, corp_name, gba_ward_num, muni_zone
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

    # Audit log
    log_audit_action(citizen_id, "COMPLAINT_CREATED", f"Complaint {uid}", f"Category: {category}, Priority: {priority}, Ward: {ward_id}")

    # Send Notification to Citizen
    send_notification(
        citizen_id, complaint_id,
        f"Grievance {uid} submitted successfully. Assigned Priority: {priority} (SLA: {routing['sla_hours']}h).",
        notification_type="complaint_created"
    )

    # If field worker auto-assigned, notify worker immediately!
    if assigned_worker:
        is_urgent = priority in ["Urgent", "High"]
        send_notification(
            assigned_worker, complaint_id,
            f"🚨 New {'URGENT ' if is_urgent else ''}Field Task: {title} ({uid}) in Ward {ward_id}. Due by {sla_due}.",
            notification_type="task_assigned",
            priority_alert=is_urgent
        )

    # Notify department officers
    officers = fetch_all("SELECT id FROM users WHERE role = 'department_officer' AND department_id = ?;", (assigned_dept,))
    for off in officers:
        send_notification(
            off["id"], complaint_id,
            f"New complaint {uid} ({category}) routed to your department.",
            notification_type="department_new"
        )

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

    # Privacy Protection: Mask citizen contact details unless viewer is Administrator, the assigned Officer, or the Citizen themselves
    if viewer_user:
        is_owner = viewer_user.get("id") == row["citizen_id"]
        is_admin = viewer_user.get("role") == "administrator"
        is_officer = viewer_user.get("role") == "department_officer" and viewer_user.get("department_id") == row["assigned_department_id"]
        if not (is_owner or is_admin or is_officer):
            row["citizen_phone"] = "Protected"
            row["citizen_email"] = "Protected"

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

    # Strict Role-Based Access Control
    if role == "citizen":
        # Citizens can ONLY access their own personal grievance reports
        conditions.append("c.citizen_id = ?")
        params.append(user_id)
    elif role == "department_officer":
        # Officers only access complaints assigned to their department
        dept_id = user.get("department_id")
        if dept_id:
            conditions.append("c.assigned_department_id = ?")
            params.append(dept_id)
    elif role == "field_worker":
        # Field workers only access their assigned complaints
        conditions.append("c.assigned_worker_id = ?")
        params.append(user_id)
    # 'administrator' sees all complaints across authorized BBMP wards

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
           u_work.name AS worker_name, u_work.phone AS worker_phone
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

    log_audit_action(actor_id, "COMPLAINT_ASSIGNED", f"Complaint {complaint['complaint_uid']}", f"Assigned to Dept {department_id}, Worker {worker_id}")

    # Notify Citizen
    send_notification(
        complaint["citizen_id"], complaint_id,
        f"Your grievance {complaint['complaint_uid']} has been assigned to municipal field specialists.",
        notification_type="status_change"
    )

    # Real-time notification to the field worker!
    if worker_id:
        is_urgent = complaint.get("priority") in ["Urgent", "High"]
        send_notification(
            worker_id, complaint_id,
            f"🛠️ New Task Assigned: {complaint['title']} ({complaint['complaint_uid']}). Due: {complaint.get('sla_due_at') or 'Urgent'}",
            notification_type="task_assigned",
            priority_alert=is_urgent
        )

    return get_complaint_by_id(complaint_id)

def update_complaint_status(
    complaint_id: int,
    new_status: str,
    actor_id: int,
    remarks: str = "",
    delay_reason: str = None,
    resource_request: str = None
) -> dict:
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

    detail_remarks = remarks or f"Status transitioned to {new_status}."
    if delay_reason:
        detail_remarks += f" [Delay Report: {delay_reason}]"
    if resource_request:
        detail_remarks += f" [Resource Request: {resource_request}]"

    execute_insert("""
    INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks)
    VALUES (?, ?, ?, ?, ?);
    """, (complaint_id, old_status, new_status, actor_id, detail_remarks))

    log_audit_action(actor_id, "STATUS_UPDATED", f"Complaint {complaint['complaint_uid']}", f"Changed from {old_status} to {new_status}")

    # Notify citizen of progress
    send_notification(
        complaint["citizen_id"], complaint_id,
        f"Grievance {complaint['complaint_uid']} is now '{new_status}': {remarks or 'Operation updated by field team.'}",
        notification_type="status_change"
    )

    # Notify department officers if delay or resource requested
    if delay_reason or resource_request:
        officers = fetch_all("SELECT id FROM users WHERE role = 'department_officer' AND department_id = ?;", (complaint.get("assigned_department_id"),))
        for off in officers:
            send_notification(
                off["id"], complaint_id,
                f"Field Worker Alert on {complaint['complaint_uid']}: {detail_remarks}",
                notification_type="worker_alert",
                priority_alert=True
            )

    return get_complaint_by_id(complaint_id)

def add_community_confirmation(complaint_id: int, user_id: int) -> dict:
    try:
        execute_insert("""
        INSERT INTO community_confirmations (complaint_id, user_id)
        VALUES (?, ?);
        """, (complaint_id, user_id))
    except Exception:
        return {"status": "already_confirmed", "upvotes": fetch_one("SELECT upvotes FROM complaints WHERE id = ?;", (complaint_id,))["upvotes"]}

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
        update_complaint_status(complaint_id, "Reopened", citizen_id, f"Citizen disputed resolution and reopened: {comments}")
        # Notify officer and worker
        if complaint.get("assigned_worker_id"):
            send_notification(
                complaint["assigned_worker_id"], complaint_id,
                f"Reopened Grievance: {complaint['complaint_uid']} resolution was disputed by resident.",
                notification_type="dispute_reopened",
                priority_alert=True
            )
    else:
        update_complaint_status(complaint_id, "Closed", citizen_id, f"Citizen confirmed satisfactory resolution with rating {rating}/5.")

    return get_complaint_by_id(complaint_id)

def get_user_notifications(user_id: int) -> List[dict]:
    return fetch_all("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30;", (user_id,))
