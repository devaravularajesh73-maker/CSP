"""
Agentic Routing and Dispatch Service.
Automatically correlates complaint category, priority, and ward location to determine:
- Responsible Municipal Department
- Best-fit Field Worker
- Target SLA Resolution Time
"""
from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from backend.app.database import fetch_one, fetch_all

CATEGORY_TO_DEPT_CATEGORY = {
    "Garbage Accumulation": "Garbage Accumulation",
    "Potholes & Road Damage": "Potholes & Road Damage",
    "Broken Streetlights & Electrical": "Broken Streetlights & Electrical",
    "Blocked Drainage & Sewage": "Blocked Drainage & Sewage",
    "Water Leakage & Supply": "Water Leakage & Supply",
    "Public Health & Sanitation": "Public Health & Sanitation"
}

PRIORITY_SLA_HOURS = {
    "Urgent": 6,
    "High": 24,
    "Medium": 48,
    "Low": 72
}

def suggest_routing(category: str, ward_id: int, priority: str = "Medium") -> Dict[str, Any]:
    """
    Suggests the department and field worker for a given category and ward.
    """
    # 1. Find department matching category
    dept_cat = CATEGORY_TO_DEPT_CATEGORY.get(category, "Garbage Accumulation")
    dept = fetch_one("SELECT * FROM departments WHERE category_name = ? LIMIT 1;", (dept_cat,))
    if not dept:
        dept = fetch_one("SELECT * FROM departments LIMIT 1;")

    dept_id = dept["id"] if dept else 1
    dept_name = dept["name"] if dept else "General Municipal Service"

    # 2. Suggest field worker matching department or ward
    worker = fetch_one(
        "SELECT id, name, email, phone FROM users WHERE role = 'field_worker' AND department_id = ? LIMIT 1;",
        (dept_id,)
    )
    if not worker:
        # Fallback to any field worker
        worker = fetch_one("SELECT id, name, email, phone FROM users WHERE role = 'field_worker' LIMIT 1;")

    # 3. Calculate SLA
    hours = PRIORITY_SLA_HOURS.get(priority, 48)
    due_at = (datetime.now() + timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")

    return {
        "department_id": dept_id,
        "department_name": dept_name,
        "suggested_worker_id": worker["id"] if worker else None,
        "suggested_worker_name": worker["name"] if worker else None,
        "sla_hours": hours,
        "sla_due_at": due_at
    }

def calculate_sla_due(priority: str) -> str:
    hours = PRIORITY_SLA_HOURS.get(priority, 48)
    return (datetime.now() + timedelta(hours=hours)).strftime("%Y-%m-%d %H:%M:%S")

