"""
Department recommendation and SLA calculation service.
"""
from datetime import datetime, timedelta
from typing import Dict, Any
from backend.app.cache import cache_get_or_load
from backend.app.database import fetch_all, fetch_one

PRIORITY_SLA_HOURS = {
    "Urgent": 6,
    "High": 24,
    "Medium": 48,
    "Low": 72,
}


def calculate_sla_due(priority: str) -> str:
    hours = PRIORITY_SLA_HOURS.get(priority, 48)
    return (datetime.now() + timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")


def suggest_routing(category: str, ward_id: int = 1, priority: str = "Medium") -> Dict[str, Any]:
    """Recommends the responsible department and an available staff member using cached departments."""
    departments = cache_get_or_load(
        "departments_raw",
        lambda: fetch_all("SELECT id, name, category_name FROM departments ORDER BY id ASC;"),
        ttl_seconds=120.0,
    )
    cat_low = (category or "").lower()
    dept = next((d for d in departments if (d.get("category_name") or "").lower() == cat_low), None)
    if not dept and departments:
        dept = departments[0]

    dept_id = dept["id"] if dept else None
    dept_name = dept["name"] if dept else "General Civic Department"

    worker = None
    if dept_id:
        worker = fetch_one(
            """
            SELECT id, name, email, phone
            FROM users
            WHERE role IN ('field_worker', 'department_officer') AND department_id = ?
            ORDER BY CASE role WHEN 'field_worker' THEN 1 ELSE 2 END, id ASC
            LIMIT 1;
            """,
            (dept_id,),
        )

    hours = PRIORITY_SLA_HOURS.get(priority, 48)
    return {
        "department_id": dept_id,
        "department_name": dept_name,
        "suggested_worker_id": worker["id"] if worker else None,
        "suggested_worker_name": worker["name"] if worker else None,
        "sla_hours": hours,
        "sla_due_at": calculate_sla_due(priority),
    }
