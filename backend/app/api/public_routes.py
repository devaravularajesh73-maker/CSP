"""
Public REST Endpoints.
Optimized: single aggregate query + short TTL cache for public summary.
"""
from typing import Optional
from fastapi import APIRouter, HTTPException, Query, Response
from backend.app.cache import cache_get_or_load
from backend.app.database import fetch_all, fetch_one

router = APIRouter(prefix="/api/public", tags=["Public Portal"])


@router.get("/complaints")
def list_public_complaints(
    response: Response,
    status: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    is_emergency: Optional[bool] = Query(None),
    limit: int = Query(100, ge=1, le=250),
):
    """
    Returns sanitized community complaint records for public transparency
    and the Citizen Dashboard overview. Excludes all citizen personal data
    (no citizen_id, citizen_name, email, phone, or internal staff identifiers).
    """
    response.headers["Cache-Control"] = "public, max-age=15"
    clauses = []
    params = []

    if status:
        clauses.append("c.status = ?")
        params.append(status.strip())
    if category:
        clauses.append("c.category = ?")
        params.append(category.strip())
    if is_emergency is True:
        clauses.append("c.is_emergency = 1")
    elif is_emergency is False:
        clauses.append("c.is_emergency = 0")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)

    def _load():
        rows = fetch_all(
            f"""
            SELECT c.complaint_uid, c.title, c.category, c.priority,
                   c.is_emergency, c.status, c.address, c.landmark,
                   c.created_at, c.updated_at, c.sla_due_at,
                   w.ward_name, w.ward_number, d.name AS department_name
            FROM complaints c
            LEFT JOIN wards w ON c.ward_id = w.id
            LEFT JOIN departments d ON c.assigned_department_id = d.id
            {where_sql}
            ORDER BY c.is_emergency DESC, c.created_at DESC
            LIMIT ?;
            """,
            tuple(params),
        )
        return rows

    if not clauses and limit == 100:
        return cache_get_or_load("public_complaints_default", _load, ttl_seconds=15.0)
    return _load()


@router.get("/summary")
def get_public_summary(response: Response):
    """Returns basic public complaint counts via 1 aggregate query (cached 15s)."""
    response.headers["Cache-Control"] = "public, max-age=15"
    return cache_get_or_load(
        "public_summary",
        lambda: (lambda r: {
            "total_complaints": int((r or {}).get("total_complaints") or 0),
            "pending_complaints": int((r or {}).get("pending_complaints") or 0),
            "in_progress_complaints": int((r or {}).get("in_progress_complaints") or 0),
            "resolved_complaints": int((r or {}).get("resolved_complaints") or 0),
        })(
            fetch_one(
                """
                SELECT
                    COUNT(*) AS total_complaints,
                    COALESCE(SUM(CASE WHEN status IN ('Submitted', 'Pending', 'Under Review', 'Assigned') THEN 1 ELSE 0 END), 0) AS pending_complaints,
                    COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress_complaints,
                    COALESCE(SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END), 0) AS resolved_complaints
                FROM complaints;
                """
            )
        ),
        ttl_seconds=15.0,
    )


@router.get("/track/{complaint_uid}")
def track_complaint(complaint_uid: str):
    """Public complaint lookup by unique tracking ID with status timeline."""
    uid = complaint_uid.strip().upper()
    c = fetch_one(
        """
        SELECT c.id, c.complaint_uid, c.title, c.description, c.category, c.priority,
               c.is_emergency, c.status, c.address, c.landmark, c.resolution_notes,
               c.created_at, c.updated_at, c.sla_due_at,
               w.ward_name, w.ward_number, d.name AS department_name
        FROM complaints c
        LEFT JOIN wards w ON c.ward_id = w.id
        LEFT JOIN departments d ON c.assigned_department_id = d.id
        WHERE UPPER(c.complaint_uid) = ?;
        """,
        (uid,),
    )
    if not c:
        raise HTTPException(status_code=404, detail=f"No complaint found with ID {complaint_uid}")

    history = fetch_all(
        """
        SELECT old_status, new_status, remarks, changed_at
        FROM status_history
        WHERE complaint_id = ?
        ORDER BY changed_at ASC, id ASC;
        """,
        (c["id"],),
    )
    c.pop("id", None)
    c["timeline"] = history
    return c
