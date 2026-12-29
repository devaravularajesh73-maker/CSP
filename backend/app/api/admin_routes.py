"""
Administrative Management REST Endpoints.
Optimized: zero N+1 correlated subqueries, single-query aggregate stats,
TTL caching for rarely changing reference data (wards/departments/workers)
with automatic invalidation on mutations.
"""
from fastapi import APIRouter, Depends, HTTPException, Response
from backend.app.auth import require_roles
from backend.app.cache import cache_get_or_load, cache_invalidate
from backend.app.database import fetch_all, fetch_one, execute_insert, execute_query, hash_password
from backend.app.models.schemas import (
    AdminUserCreateRequest,
    AdminUserUpdateRequest,
    DepartmentCreateRequest,
    DepartmentUpdateRequest,
)

router = APIRouter(prefix="/api/admin", tags=["Administration"])

VALID_ROLES = {"citizen", "department_officer", "field_worker", "administrator"}


def _invalidate_reference_caches():
    cache_invalidate("wards_list", "departments_list", "departments_raw", "workers_all")


@router.get("/dashboard")
def get_admin_dashboard(current_user: dict = Depends(require_roles("administrator"))):
    """Returns centralized admin counts using 2 aggregate queries + 1 grouped breakdown query."""
    c_stats = fetch_one(
        """
        SELECT
            COUNT(*) AS total_complaints,
            COALESCE(SUM(CASE WHEN status IN ('Submitted', 'Pending', 'Under Review', 'Assigned') THEN 1 ELSE 0 END), 0) AS pending_complaints,
            COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress_complaints,
            COALESCE(SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END), 0) AS resolved_complaints,
            COALESCE(SUM(CASE WHEN is_emergency = 1 THEN 1 ELSE 0 END), 0) AS emergency_complaints
        FROM complaints;
        """
    ) or {}

    u_stats = fetch_one(
        """
        SELECT
            COALESCE(SUM(CASE WHEN role = 'citizen' THEN 1 ELSE 0 END), 0) AS total_citizens,
            COALESCE(SUM(CASE WHEN role IN ('department_officer', 'field_worker') THEN 1 ELSE 0 END), 0) AS total_staff,
            (SELECT COUNT(*) FROM departments) AS total_departments
        FROM users;
        """
    ) or {}

    department_breakdown = fetch_all(
        """
        SELECT d.id, d.name, d.category_name,
               COUNT(c.id) AS total,
               COALESCE(SUM(CASE WHEN c.status IN ('Submitted', 'Pending', 'Under Review', 'Assigned') THEN 1 ELSE 0 END), 0) AS pending,
               COALESCE(SUM(CASE WHEN c.status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress,
               COALESCE(SUM(CASE WHEN c.status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END), 0) AS resolved,
               COALESCE(SUM(CASE WHEN c.is_emergency = 1 THEN 1 ELSE 0 END), 0) AS emergency
        FROM departments d
        LEFT JOIN complaints c ON d.id = c.assigned_department_id
        GROUP BY d.id, d.name, d.category_name
        ORDER BY total DESC, d.name ASC;
        """
    )

    return {
        "total_complaints": int(c_stats.get("total_complaints") or 0),
        "pending_complaints": int(c_stats.get("pending_complaints") or 0),
        "in_progress_complaints": int(c_stats.get("in_progress_complaints") or 0),
        "resolved_complaints": int(c_stats.get("resolved_complaints") or 0),
        "emergency_complaints": int(c_stats.get("emergency_complaints") or 0),
        "total_citizens": int(u_stats.get("total_citizens") or 0),
        "total_staff": int(u_stats.get("total_staff") or 0),
        "total_departments": int(u_stats.get("total_departments") or 0),
        "department_breakdown": department_breakdown,
    }


@router.get("/wards")
def get_wards(response: Response):
    response.headers["Cache-Control"] = "public, max-age=300"
    return cache_get_or_load(
        "wards_list",
        lambda: fetch_all("SELECT id, ward_number, ward_name, zone, latitude, longitude FROM wards ORDER BY ward_number ASC;"),
        ttl_seconds=300.0,
    )


@router.get("/departments")
def get_departments(response: Response):
    response.headers["Cache-Control"] = "public, max-age=60"
    return cache_get_or_load(
        "departments_list",
        lambda: fetch_all(
            """
            SELECT d.*,
                   COALESCE(cc.cnt, 0) AS complaint_count,
                   COALESCE(sc.cnt, 0) AS staff_count
            FROM departments d
            LEFT JOIN (
                SELECT assigned_department_id AS dept_id, COUNT(*) AS cnt
                FROM complaints
                WHERE assigned_department_id IS NOT NULL
                GROUP BY assigned_department_id
            ) cc ON cc.dept_id = d.id
            LEFT JOIN (
                SELECT department_id AS dept_id, COUNT(*) AS cnt
                FROM users
                WHERE department_id IS NOT NULL AND role IN ('department_officer', 'field_worker')
                GROUP BY department_id
            ) sc ON sc.dept_id = d.id
            ORDER BY d.id ASC;
            """
        ),
        ttl_seconds=60.0,
    )


@router.post("/departments")
def create_department(req: DepartmentCreateRequest, current_user: dict = Depends(require_roles("administrator"))):
    if fetch_one("SELECT id FROM departments WHERE LOWER(name) = LOWER(?);", (req.name.strip(),)):
        raise HTTPException(status_code=400, detail="A department with this name already exists.")
    dept_id = execute_insert(
        """
        INSERT INTO departments (name, category_name, contact_email, contact_phone)
        VALUES (?, ?, ?, ?);
        """,
        (req.name.strip(), req.category_name.strip(), req.contact_email, req.contact_phone),
    )
    _invalidate_reference_caches()
    return fetch_one("SELECT * FROM departments WHERE id = ?;", (dept_id,))


@router.patch("/departments/{dept_id}")
def update_department(dept_id: int, req: DepartmentUpdateRequest, current_user: dict = Depends(require_roles("administrator"))):
    dept = fetch_one("SELECT * FROM departments WHERE id = ?;", (dept_id,))
    if not dept:
        raise HTTPException(status_code=404, detail="Department not found.")
    execute_query(
        """
        UPDATE departments
        SET name = ?, category_name = ?, contact_email = ?, contact_phone = ?
        WHERE id = ?;
        """,
        (
            req.name.strip() if req.name is not None else dept["name"],
            req.category_name.strip() if req.category_name is not None else dept["category_name"],
            req.contact_email if req.contact_email is not None else dept["contact_email"],
            req.contact_phone if req.contact_phone is not None else dept["contact_phone"],
            dept_id,
        ),
    )
    _invalidate_reference_caches()
    return fetch_one("SELECT * FROM departments WHERE id = ?;", (dept_id,))


@router.delete("/departments/{dept_id}")
def delete_department(dept_id: int, current_user: dict = Depends(require_roles("administrator"))):
    if not fetch_one("SELECT id FROM departments WHERE id = ?;", (dept_id,)):
        raise HTTPException(status_code=404, detail="Department not found.")
    linked = fetch_one("SELECT COUNT(*) AS cnt FROM complaints WHERE assigned_department_id = ?;", (dept_id,))["cnt"]
    if linked > 0:
        raise HTTPException(status_code=400, detail=f"Cannot delete department: {linked} complaint(s) are assigned to it.")
    execute_query("DELETE FROM departments WHERE id = ?;", (dept_id,))
    _invalidate_reference_caches()
    return {"message": "Department deleted successfully."}


@router.get("/workers")
def get_workers(current_user: dict = Depends(require_roles("administrator", "department_officer"))):
    all_workers = cache_get_or_load(
        "workers_all",
        lambda: fetch_all(
            """
            SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, d.name AS department_name
            FROM users u
            LEFT JOIN departments d ON u.department_id = d.id
            WHERE u.role IN ('field_worker', 'department_officer')
            ORDER BY u.name ASC;
            """
        ),
        ttl_seconds=60.0,
    )
    if current_user["role"] == "department_officer":
        return [w for w in all_workers if w.get("department_id") == current_user.get("department_id")]
    return all_workers


@router.get("/users")
def list_users(current_user: dict = Depends(require_roles("administrator"))):
    return fetch_all(
        """
        SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.ward_id, u.created_at,
               d.name AS department_name, w.ward_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        LEFT JOIN wards w ON u.ward_id = w.id
        ORDER BY
            CASE u.role
                WHEN 'administrator' THEN 1
                WHEN 'department_officer' THEN 2
                WHEN 'field_worker' THEN 3
                ELSE 4
            END,
            u.id ASC;
        """
    )


@router.post("/users")
def create_user(req: AdminUserCreateRequest, current_user: dict = Depends(require_roles("administrator"))):
    role = req.role.strip().lower()
    if role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Allowed: {', '.join(sorted(VALID_ROLES))}")

    clean_email = req.email.lower().strip()
    if fetch_one("SELECT id FROM users WHERE LOWER(email) = ?;", (clean_email,)):
        raise HTTPException(status_code=400, detail="A user with this email already exists.")

    if role in ("department_officer", "field_worker") and not req.department_id:
        raise HTTPException(status_code=400, detail="Staff accounts must be assigned to a department.")

    if req.department_id and not fetch_one("SELECT id FROM departments WHERE id = ?;", (req.department_id,)):
        raise HTTPException(status_code=400, detail="Selected department does not exist.")

    user_id = execute_insert(
        """
        INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id)
        VALUES (?, ?, ?, ?, ?, ?, ?);
        """,
        (
            req.name.strip(),
            clean_email,
            req.phone.strip() if req.phone else None,
            hash_password(req.password),
            role,
            req.department_id if role in ("department_officer", "field_worker") else None,
            req.ward_id or 1,
        ),
    )
    _invalidate_reference_caches()
    return fetch_one(
        """
        SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.ward_id, u.created_at,
               d.name AS department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?;
        """,
        (user_id,),
    )


@router.patch("/users/{user_id}")
def update_user(user_id: int, req: AdminUserUpdateRequest, current_user: dict = Depends(require_roles("administrator"))):
    user = fetch_one("SELECT * FROM users WHERE id = ?;", (user_id,))
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    new_role = req.role.strip().lower() if req.role is not None else user["role"]
    if new_role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Allowed: {', '.join(sorted(VALID_ROLES))}")

    new_dept = req.department_id if req.department_id is not None else user["department_id"]
    if new_role not in ("department_officer", "field_worker"):
        new_dept = None

    execute_query(
        """
        UPDATE users
        SET name = ?, phone = ?, role = ?, department_id = ?, ward_id = ?
        WHERE id = ?;
        """,
        (
            req.name.strip() if req.name is not None else user["name"],
            req.phone.strip() if req.phone is not None else user["phone"],
            new_role,
            new_dept,
            req.ward_id if req.ward_id is not None else user["ward_id"],
            user_id,
        ),
    )
    _invalidate_reference_caches()
    return fetch_one(
        """
        SELECT u.id, u.name, u.email, u.phone, u.role, u.department_id, u.ward_id, u.created_at,
               d.name AS department_name
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.id
        WHERE u.id = ?;
        """,
        (user_id,),
    )


@router.delete("/users/{user_id}")
def delete_user(user_id: int, current_user: dict = Depends(require_roles("administrator"))):
    if user_id == current_user["id"]:
        raise HTTPException(status_code=400, detail="You cannot delete your own administrator account.")
    if not fetch_one("SELECT id FROM users WHERE id = ?;", (user_id,)):
        raise HTTPException(status_code=404, detail="User not found.")

    refs = fetch_one(
        """
        SELECT
            (SELECT COUNT(*) FROM complaints WHERE citizen_id = ? OR assigned_worker_id = ?) AS cmp_cnt,
            (SELECT COUNT(*) FROM complaint_images WHERE uploaded_by = ?) AS img_cnt,
            (SELECT COUNT(*) FROM status_history WHERE actor_id = ?) AS hist_cnt;
        """,
        (user_id, user_id, user_id, user_id),
    ) or {}
    if refs.get("cmp_cnt") or refs.get("img_cnt") or refs.get("hist_cnt"):
        raise HTTPException(
            status_code=400,
            detail="Cannot delete user with existing complaint history, uploaded photos, or audit records.",
        )

    execute_query("DELETE FROM users WHERE id = ?;", (user_id,))
    _invalidate_reference_caches()
    return {"message": "User deleted successfully."}
