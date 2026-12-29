"""
Database connection, schema initialization, migrations, and helpers.
Uses SQLite for zero-config local execution with clean relational integrity.
Core tables: wards, departments, users, complaints, complaint_images, status_history.
"""
import hashlib
import hmac
import secrets
import sqlite3
import threading
from typing import Any, List, Optional
from backend.app.config import DATABASE_PATH, SUPABASE_DB_URL, USE_SUPABASE_DB

PBKDF2_ITERATIONS = 100_000
_pg_lock = threading.RLock()
_pg_conn: Any = None


def _to_pg_query(query: str) -> str:
    """Adapts SQLite placeholder/timestamp syntax for PostgreSQL (Supabase)."""
    return query.replace("?", "%s").replace("datetime('now')", "CURRENT_TIMESTAMP")


def _serialize_row(row: dict) -> dict:
    """Converts PostgreSQL datetime objects to ISO strings to match SQLite API output."""
    out = {}
    for k, v in row.items():
        if hasattr(v, "isoformat"):
            out[k] = v.isoformat(sep=" ", timespec="seconds")
        else:
            out[k] = v
    return out


def hash_password(password: str) -> str:
    """Computes a salted PBKDF2-HMAC-SHA256 password hash."""
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password_hash(plain_password: str, stored_hash: str) -> bool:
    """Verifies a plain password against a salted PBKDF2 hash (or legacy SHA-256 seed hash)."""
    if not stored_hash:
        return False
    if stored_hash.startswith("pbkdf2_sha256$"):
        parts = stored_hash.split("$")
        if len(parts) != 3:
            return False
        _, salt, expected_hex = parts
        dk = hashlib.pbkdf2_hmac("sha256", plain_password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
        return hmac.compare_digest(dk.hex(), expected_hex)
    # Backwards compatibility with pre-seeded unsalted SHA-256 hashes
    legacy = hashlib.sha256(plain_password.encode("utf-8")).hexdigest()
    return hmac.compare_digest(legacy, stored_hash)


def _get_pg_conn() -> Any:
    """Returns a single persistent PostgreSQL connection guarded by _pg_lock."""
    global _pg_conn
    import psycopg  # type: ignore[import-not-found]
    from psycopg.rows import dict_row  # type: ignore[import-not-found]
    if _pg_conn is None or _pg_conn.closed or _pg_conn.broken:
        _pg_conn = psycopg.connect(SUPABASE_DB_URL, row_factory=dict_row, connect_timeout=15, autocommit=False)
    return _pg_conn


def get_connection() -> Any:
    """Returns a SQLite connection or persistent Supabase PostgreSQL connection."""
    if USE_SUPABASE_DB:
        return _get_pg_conn()
    conn = sqlite3.connect(DATABASE_PATH, timeout=20.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def fetch_one(query: str, params: tuple = ()) -> Optional[dict]:
    if USE_SUPABASE_DB:
        with _pg_lock:
            conn = _get_pg_conn()
            try:
                with conn.cursor() as cur:
                    cur.execute(_to_pg_query(query), params)
                    row = cur.fetchone()
                conn.commit()
                return _serialize_row(dict(row)) if row else None
            except Exception:
                conn.rollback()
                raise
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        row = cur.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def fetch_all(query: str, params: tuple = ()) -> List[dict]:
    if USE_SUPABASE_DB:
        with _pg_lock:
            conn = _get_pg_conn()
            try:
                with conn.cursor() as cur:
                    cur.execute(_to_pg_query(query), params)
                    rows = [_serialize_row(dict(r)) for r in cur.fetchall()]
                conn.commit()
                return rows
            except Exception:
                conn.rollback()
                raise
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        return [dict(r) for r in cur.fetchall()]
    finally:
        conn.close()


def execute_query(query: str, params: tuple = ()) -> int:
    if USE_SUPABASE_DB:
        with _pg_lock:
            conn = _get_pg_conn()
            try:
                with conn.cursor() as cur:
                    cur.execute(_to_pg_query(query), params)
                    count = cur.rowcount
                conn.commit()
                return count
            except Exception:
                conn.rollback()
                raise
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        conn.commit()
        return cur.rowcount
    finally:
        conn.close()


def execute_insert(query: str, params: tuple = ()) -> int:
    if USE_SUPABASE_DB:
        with _pg_lock:
            conn = _get_pg_conn()
            try:
                pg_sql = _to_pg_query(query).rstrip().rstrip(";")
                if "RETURNING" not in pg_sql.upper():
                    pg_sql += " RETURNING id;"
                with conn.cursor() as cur:
                    cur.execute(pg_sql, params)
                    row = cur.fetchone()
                conn.commit()
                return int(row["id"]) if row else 0
            except Exception:
                conn.rollback()
                raise
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        conn.commit()
        return int(cur.lastrowid or 0)
    finally:
        conn.close()


def init_db():
    """Initializes the 6 core relational tables (SQLite local setup; Supabase uses database/supabase_schema.sql)."""
    if USE_SUPABASE_DB:
        with _pg_lock:
            conn = _get_pg_conn()
            with conn.cursor() as cur:
                cur.execute("SELECT 1;")
            conn.commit()
        print("[SYSTEM] Connected to Supabase PostgreSQL database.")
        return

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS wards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ward_number INTEGER UNIQUE NOT NULL,
        ward_name TEXT NOT NULL,
        zone TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category_name TEXT NOT NULL,
        contact_email TEXT,
        contact_phone TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        phone TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'citizen',
        department_id INTEGER,
        ward_id INTEGER,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
        FOREIGN KEY (ward_id) REFERENCES wards(id) ON DELETE SET NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS complaints (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_uid TEXT UNIQUE NOT NULL,
        citizen_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        ai_suggested_category TEXT,
        category_confidence REAL,
        priority TEXT NOT NULL DEFAULT 'Medium',
        ai_suggested_priority TEXT,
        is_emergency INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'Submitted',
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        address TEXT,
        landmark TEXT,
        ward_id INTEGER NOT NULL,
        assigned_department_id INTEGER,
        assigned_worker_id INTEGER,
        resolution_notes TEXT DEFAULT '',
        sla_due_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (citizen_id) REFERENCES users(id),
        FOREIGN KEY (ward_id) REFERENCES wards(id),
        FOREIGN KEY (assigned_department_id) REFERENCES departments(id) ON DELETE SET NULL,
        FOREIGN KEY (assigned_worker_id) REFERENCES users(id) ON DELETE SET NULL
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS complaint_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        image_type TEXT NOT NULL DEFAULT 'complaint_photo',
        storage_path TEXT NOT NULL,
        uploaded_by INTEGER NOT NULL,
        uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );
    """)

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        old_status TEXT,
        new_status TEXT NOT NULL,
        actor_id INTEGER NOT NULL,
        remarks TEXT,
        changed_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE,
        FOREIGN KEY (actor_id) REFERENCES users(id)
    );
    """)

    # Search, filter & sort indexes
    for idx_sql in [
        "CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);",
        "CREATE INDEX IF NOT EXISTS idx_users_dept ON users(department_id);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_category ON complaints(category);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_priority ON complaints(priority);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_emergency ON complaints(is_emergency);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_ward ON complaints(ward_id);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(assigned_department_id);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_worker ON complaints(assigned_worker_id);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(created_at DESC);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_updated ON complaints(updated_at DESC);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_sort ON complaints(is_emergency DESC, priority, created_at DESC);",
        "CREATE INDEX IF NOT EXISTS idx_complaints_dept_status ON complaints(assigned_department_id, status);",
        "CREATE INDEX IF NOT EXISTS idx_images_complaint ON complaint_images(complaint_id);",
        "CREATE INDEX IF NOT EXISTS idx_images_uploader ON complaint_images(uploaded_by);",
        "CREATE INDEX IF NOT EXISTS idx_history_complaint_time ON status_history(complaint_id, changed_at, id);",
        "CREATE INDEX IF NOT EXISTS idx_history_actor ON status_history(actor_id);",
    ]:
        cursor.execute(idx_sql)

    conn.commit()
    seed_if_needed(conn)
    conn.close()


def seed_if_needed(conn):
    cursor = conn.cursor()

    cursor.execute("SELECT COUNT(*) FROM wards;")
    if cursor.fetchone()[0] == 0:
        wards_data = [
            (150, "Bellandur", "Mahadevapura", 12.9304, 77.6784),
            (174, "HSR Layout", "Bommanahalli", 12.9121, 77.6446),
            (149, "Varthur", "Mahadevapura", 12.9406, 77.7470),
            (112, "Domlur", "East", 12.9609, 77.6387),
            (85, "Doddanekkundi", "Mahadevapura", 12.9719, 77.6974),
            (160, "Rajajinagar", "West", 12.9982, 77.5530),
            (177, "J.P. Nagar", "South", 12.9063, 77.5857),
            (198, "Hemmigepura", "Rajarajeshwari Nagar", 12.8942, 77.5186),
            (7, "Byatarayanapura", "Yelahanka", 13.0617, 77.5937),
            (39, "Chokkasandra", "Dasarahalli", 13.0425, 77.5020),
        ]
        cursor.executemany(
            "INSERT INTO wards (ward_number, ward_name, zone, latitude, longitude) VALUES (?, ?, ?, ?, ?);",
            wards_data,
        )

    cursor.execute("SELECT COUNT(*) FROM departments;")
    if cursor.fetchone()[0] == 0:
        dept_data = [
            ("Solid Waste Management (SWM)", "Garbage Accumulation", "swm@civic.gov.in", "+91 80 2266 0001"),
            ("Road Infrastructure & Engineering", "Potholes & Road Damage", "roads@civic.gov.in", "+91 80 2266 0002"),
            ("Street Lighting & Electrical Cell", "Broken Streetlights & Electrical", "electrical@civic.gov.in", "+91 80 2266 0003"),
            ("Water & Sewerage Maintenance", "Blocked Drainage & Sewage", "drainage@civic.gov.in", "+91 80 2266 0004"),
            ("Drinking Water Supply Division", "Water Leakage & Supply", "watersupply@civic.gov.in", "+91 80 2266 0005"),
            ("Public Health & Sanitation Wing", "Public Health & Sanitation", "health@civic.gov.in", "+91 80 2266 0006"),
        ]
        cursor.executemany(
            "INSERT INTO departments (name, category_name, contact_email, contact_phone) VALUES (?, ?, ?, ?);",
            dept_data,
        )

    cursor.execute("SELECT COUNT(*) FROM users;")
    if cursor.fetchone()[0] == 0:
        users_data = [
            ("Chief Administrator", "admin@bbmp.gov.in", "+91 98450 11001", hash_password("admin123"), "administrator", None, 1),
            ("Priya Sharma", "citizen@bengaluru.in", "+91 98450 22002", hash_password("citizen123"), "citizen", None, 1),
            ("Ramesh Rao (Roads Officer)", "officer.roads@bbmp.gov.in", "+91 98450 33003", hash_password("officer123"), "department_officer", 2, 2),
            ("Rajesh Kumar (Field Staff)", "worker.rajesh@bbmp.gov.in", "+91 98450 44004", hash_password("worker123"), "field_worker", 2, 2),
            ("Suresh Gowda (SWM Staff)", "worker.suresh@bbmp.gov.in", "+91 98450 55005", hash_password("worker123"), "field_worker", 1, 1),
        ]
        cursor.executemany(
            "INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id) VALUES (?, ?, ?, ?, ?, ?, ?);",
            users_data,
        )

    cursor.execute("SELECT COUNT(*) FROM complaints;")
    if cursor.fetchone()[0] == 0:
        complaints_data = [
            ("CMP-2026-1001", 2, "Deep crater pothole on 80ft Road HSR Layout", "Large pothole on 80ft road near 27th Main junction causing accidents for two-wheelers.", "Potholes & Road Damage", "Potholes & Road Damage", 0.96, "High", "High", 0, "Assigned", 12.9125, 77.6442, "80ft Road, Sector 1, HSR Layout", "Near 27th Main Junction", 2, 2, 4, "", "2026-11-23 18:00:00"),
            ("CMP-2026-1002", 2, "Overflowing garbage pile near Bellandur Gate", "Uncollected domestic waste piled up for 3 days emitting foul smell and attracting mosquitoes.", "Garbage Accumulation", "Garbage Accumulation", 0.94, "High", "High", 0, "In Progress", 12.9315, 77.6790, "Bellandur Lake Road", "Opposite Central Mall Backgate", 1, 1, 5, "", "2026-11-23 12:00:00"),
            ("CMP-2026-1003", 2, "Dangerous live wire hanging near school gate", "Snapped overhead electrical wire hanging within reach of children on 12th Cross Domlur.", "Broken Streetlights & Electrical", "Broken Streetlights & Electrical", 0.97, "Urgent", "Urgent", 1, "Under Review", 12.9612, 77.6391, "12th Cross, Domlur 2nd Stage", "Near Govt Primary School", 4, 3, None, "", "2026-11-22 22:00:00"),
            ("CMP-2026-1004", 2, "Underground drainage choked and overflowing", "Storm water drain silt has blocked the sewer line causing sewage overflow onto road.", "Blocked Drainage & Sewage", "Blocked Drainage & Sewage", 0.95, "Urgent", "Urgent", 1, "In Progress", 12.9410, 77.7478, "Varthur Main Road", "Near Police Station", 3, 4, 4, "", "2026-11-22 23:00:00"),
            ("CMP-2026-1005", 2, "Water pipeline burst on Ring Road lane", "Clean drinking water gushing from broken main pipe flooding the pedestrian footpath.", "Water Leakage & Supply", "Water Leakage & Supply", 0.93, "High", "High", 0, "Resolved", 12.9722, 77.6978, "Outer Ring Road, Doddanekkundi", "Near Tech Park", 5, 5, 4, "Pipeline flange repaired and pressure restored.", "2026-11-21 16:00:00"),
            ("CMP-2026-1006", 2, "Broken streetlights on 3rd Block Rajajinagar", "Two consecutive street lamps non-functional for past 2 weeks at a blind curve.", "Broken Streetlights & Electrical", "Broken Streetlights & Electrical", 0.91, "Low", "Low", 0, "Submitted", 12.9985, 77.5532, "3rd Block, Rajajinagar", "Near Signal", 6, None, None, "", "2026-11-25 10:00:00"),
        ]
        cursor.executemany(
            """
            INSERT INTO complaints (
                complaint_uid, citizen_id, title, description, category,
                ai_suggested_category, category_confidence, priority, ai_suggested_priority,
                is_emergency, status, latitude, longitude, address, landmark, ward_id,
                assigned_department_id, assigned_worker_id, resolution_notes, sla_due_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            complaints_data,
        )

    conn.commit()


if __name__ == "__main__":
    init_db()
    print("Database initialized successfully.")

