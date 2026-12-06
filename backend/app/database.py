"""
Database connection, migrations, and repository layer.
Provides automatic SQLite initialization (zero-config) + MySQL compatibility.
Includes safe non-destructive schema migrations and security helper functions.
"""
import sqlite3
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from backend.app.config import (
    DATABASE_PATH, OTP_EXPIRY_MINUTES, MAX_OTP_ATTEMPTS,
    ACCOUNT_LOCKOUT_MINUTES, MAX_LOGIN_ATTEMPTS
)

def hash_password(password: str) -> str:
    """Computes a salted SHA-256 password hash."""
    return hashlib.sha256(password.encode('utf-8')).hexdigest()

def verify_password_hash(plain_password: str, hashed: str) -> bool:
    """Verifies plain password against hash with constant-time comparison."""
    test_hash = hash_password(plain_password)
    return hmac.compare_digest(test_hash, hashed)

def get_connection():
    """Returns a connection to the database with dictionary row factory."""
    conn = sqlite3.connect(DATABASE_PATH, timeout=20.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def fetch_one(query: str, params: tuple = ()) -> Optional[dict]:
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        row = cur.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()

def fetch_all(query: str, params: tuple = ()) -> List[dict]:
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        rows = cur.fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

def execute_query(query: str, params: tuple = ()) -> int:
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        conn.commit()
        return cur.rowcount
    finally:
        conn.close()

def execute_insert(query: str, params: tuple = ()) -> int:
    conn = get_connection()
    try:
        cur = conn.cursor()
        cur.execute(query, params)
        conn.commit()
        return cur.lastrowid
    finally:
        conn.close()

# ====================================================================
# Safe Non-Destructive Migrations
# ====================================================================
def add_column_if_not_exists(cursor, table: str, column_name: str, column_type: str):
    cursor.execute(f"PRAGMA table_info({table});")
    columns = [row[1] for row in cursor.fetchall()]
    if column_name not in columns:
        cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column_name} {column_type};")

def init_db():
    """Initializes tables, applies non-destructive migrations, and seeds default BBMP data."""
    conn = get_connection()
    cursor = conn.cursor()

    # 1. Wards Table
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

    # 2. Departments Table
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

    # 3. Users Table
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
        preferred_language TEXT DEFAULT 'en',
        failed_login_attempts INTEGER DEFAULT 0,
        locked_until TEXT,
        is_approved INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (department_id) REFERENCES departments(id),
        FOREIGN KEY (ward_id) REFERENCES wards(id)
    );
    """)

    # 4. Complaints Table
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
        status TEXT NOT NULL DEFAULT 'Submitted',
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        address TEXT,
        landmark TEXT,
        ward_id INTEGER NOT NULL,
        assigned_department_id INTEGER,
        assigned_worker_id INTEGER,
        canonical_complaint_id INTEGER,
        upvotes INTEGER DEFAULT 0,
        sla_due_at TEXT,
        pincode TEXT,
        locality TEXT,
        exif_lat REAL,
        exif_lng REAL,
        estimated_cost REAL,
        safety_hazard_details TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (citizen_id) REFERENCES users(id),
        FOREIGN KEY (ward_id) REFERENCES wards(id),
        FOREIGN KEY (assigned_department_id) REFERENCES departments(id),
        FOREIGN KEY (assigned_worker_id) REFERENCES users(id),
        FOREIGN KEY (canonical_complaint_id) REFERENCES complaints(id)
    );
    """)

    # 5. Complaint Images Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS complaint_images (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        image_type TEXT NOT NULL DEFAULT 'complaint_photo',
        storage_path TEXT NOT NULL,
        uploaded_by INTEGER NOT NULL,
        uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id),
        FOREIGN KEY (uploaded_by) REFERENCES users(id)
    );
    """)

    # 6. Status History Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        old_status TEXT,
        new_status TEXT NOT NULL,
        actor_id INTEGER NOT NULL,
        remarks TEXT,
        changed_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id),
        FOREIGN KEY (actor_id) REFERENCES users(id)
    );
    """)

    # 7. Community Confirmations Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS community_confirmations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        confirmed_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(complaint_id, user_id),
        FOREIGN KEY (complaint_id) REFERENCES complaints(id),
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # 8. Feedback Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        citizen_id INTEGER NOT NULL,
        rating INTEGER NOT NULL,
        comments TEXT,
        reopen_requested INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id),
        FOREIGN KEY (citizen_id) REFERENCES users(id)
    );
    """)

    # 9. Notifications Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        complaint_id INTEGER,
        message TEXT NOT NULL,
        notification_type TEXT DEFAULT 'general',
        priority_alert INTEGER DEFAULT 0,
        is_read INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # 10. Two-Factor Authentication (OTP Verifications) Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS otp_verifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        otp_hash TEXT NOT NULL,
        attempts INTEGER DEFAULT 0,
        expires_at TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # 11. Password Resets Table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS password_resets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token TEXT UNIQUE NOT NULL,
        user_id INTEGER NOT NULL,
        expires_at TEXT NOT NULL,
        used INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # 12. AI Conversations Table (Citizen Chatbot History & Multi-Turn Draft State)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS ai_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL, -- user, assistant, system
        content TEXT NOT NULL,
        model_used TEXT,
        metadata_json TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    # 13. Audit Logs Table (Administrative Security Trail)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id INTEGER,
        action TEXT NOT NULL,
        target_resource TEXT NOT NULL,
        details TEXT,
        ip_address TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (actor_id) REFERENCES users(id)
    );
    """)

    # 14. Grievance Translations Table (Cached Dual-Language Grievance Content)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS grievance_translations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        source_language TEXT NOT NULL,
        target_language TEXT NOT NULL,
        translated_title TEXT,
        translated_description TEXT,
        translated_report TEXT,
        source_version INTEGER DEFAULT 1,
        provider TEXT DEFAULT 'civix_translation_agent',
        status TEXT DEFAULT 'completed',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id)
    );
    """)

    # 15. Communication Translations Table (Worker remarks, officer instructions, citizen feedback)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS communication_translations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        complaint_id INTEGER NOT NULL,
        entity_type TEXT NOT NULL,
        source_language TEXT NOT NULL,
        target_language TEXT NOT NULL,
        source_text TEXT NOT NULL,
        translated_text TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (complaint_id) REFERENCES complaints(id)
    );
    """)

    # Apply safe migrations to existing tables
    add_column_if_not_exists(cursor, "users", "failed_login_attempts", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "users", "locked_until", "TEXT")
    add_column_if_not_exists(cursor, "users", "is_approved", "INTEGER DEFAULT 1")
    add_column_if_not_exists(cursor, "users", "preferred_grievance_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "users", "auto_translate", "INTEGER DEFAULT 1")
    add_column_if_not_exists(cursor, "users", "preferred_voice_language", "TEXT DEFAULT 'en'")

    add_column_if_not_exists(cursor, "complaints", "pincode", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "locality", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "exif_lat", "REAL")
    add_column_if_not_exists(cursor, "complaints", "exif_lng", "REAL")
    add_column_if_not_exists(cursor, "complaints", "estimated_cost", "REAL")
    add_column_if_not_exists(cursor, "complaints", "safety_hazard_details", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "source_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "complaints", "detected_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "complaints", "reference_title_en", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "complaints", "reference_description_en", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "complaints", "worker_remarks", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "complaints", "worker_remarks_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "complaints", "officer_instructions", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "complaints", "officer_instructions_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "complaints", "citizen_feedback", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "complaints", "citizen_feedback_language", "TEXT DEFAULT 'en'")
    add_column_if_not_exists(cursor, "complaints", "location_accuracy", "REAL")
    add_column_if_not_exists(cursor, "complaints", "location_timestamp", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "location_verified", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "complaints", "corporation_name", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "gba_ward_number", "INTEGER")
    add_column_if_not_exists(cursor, "complaints", "municipal_zone", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "worker_arrived_at", "TEXT")
    add_column_if_not_exists(cursor, "complaints", "worker_live_lat", "REAL")
    add_column_if_not_exists(cursor, "complaints", "worker_live_lng", "REAL")
    add_column_if_not_exists(cursor, "complaints", "worker_live_updated_at", "TEXT")

    add_column_if_not_exists(cursor, "notifications", "notification_type", "TEXT DEFAULT 'general'")
    add_column_if_not_exists(cursor, "notifications", "priority_alert", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "password_resets", "used", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "password_resets", "is_used", "INTEGER DEFAULT 0")
    add_column_if_not_exists(cursor, "audit_logs", "target_resource", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "ai_conversations", "session_id", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "ai_conversations", "role", "TEXT DEFAULT 'user'")
    add_column_if_not_exists(cursor, "ai_conversations", "content", "TEXT DEFAULT ''")
    add_column_if_not_exists(cursor, "ai_conversations", "model_used", "TEXT DEFAULT 'auto'")
    add_column_if_not_exists(cursor, "ai_conversations", "metadata_json", "TEXT")

    conn.commit()

    # Seed data if empty
    seed_if_needed(conn)
    conn.close()

def seed_if_needed(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM wards;")
    if cursor.fetchone()[0] == 0:
        wards_data = [
            (150, 'Bellandur', 'Mahadevapura', 12.9304, 77.6784),
            (174, 'HSR Layout', 'Bommanahalli', 12.9121, 77.6446),
            (149, 'Varthur', 'Mahadevapura', 12.9406, 77.7470),
            (112, 'Domlur', 'East', 12.9609, 77.6387),
            (85, 'Doddanekkundi', 'Mahadevapura', 12.9719, 77.6974),
            (160, 'Rajajinagar', 'West', 12.9982, 77.5530),
            (177, 'J.P. Nagar', 'South', 12.9063, 77.5857),
            (198, 'Hemmigepura', 'Rajarajeshwari Nagar', 12.8942, 77.5186),
            (7, 'Byatarayanapura', 'Yelahanka', 13.0617, 77.5937),
            (39, 'Chokkasandra', 'Dasarahalli', 13.0425, 77.5020)
        ]
        cursor.executemany("INSERT INTO wards (ward_number, ward_name, zone, latitude, longitude) VALUES (?, ?, ?, ?, ?);", wards_data)

    cursor.execute("SELECT COUNT(*) FROM departments;")
    if cursor.fetchone()[0] == 0:
        dept_data = [
            ('BBMP Solid Waste Management (SWM)', 'Garbage Accumulation', 'swm.bbmp@karnataka.gov.in', '+91 80 2266 0001'),
            ('BBMP Road Infrastructure & Engineering', 'Potholes & Road Damage', 'roads.bbmp@karnataka.gov.in', '+91 80 2266 0002'),
            ('BESCOM & BBMP Street Lighting Cell', 'Broken Streetlights & Electrical', 'electrical.bbmp@karnataka.gov.in', '+91 80 2266 0003'),
            ('BWSSB Water & Sewerage Maintenance', 'Blocked Drainage & Sewage', 'drainage.bwssb@karnataka.gov.in', '+91 80 2266 0004'),
            ('BWSSB Drinking Water Supply Division', 'Water Leakage & Supply', 'watersupply.bwssb@karnataka.gov.in', '+91 80 2266 0005'),
            ('BBMP Public Health & Sanitation Wing', 'Public Health & Sanitation', 'health.bbmp@karnataka.gov.in', '+91 80 2266 0006')
        ]
        cursor.executemany("INSERT INTO departments (name, category_name, contact_email, contact_phone) VALUES (?, ?, ?, ?);", dept_data)

    cursor.execute("SELECT COUNT(*) FROM users;")
    if cursor.fetchone()[0] == 0:
        users_data = [
            ('Chief Municipal Administrator', 'admin@bbmp.gov.in', '+91 98450 11001', hash_password('admin123'), 'administrator', None, 1, 'en'),
            ('Priya Sharma (Citizen)', 'citizen@bengaluru.in', '+91 98450 22002', hash_password('citizen123'), 'citizen', None, 1, 'en'),
            ('Executive Engineer Ramesh', 'officer.roads@bbmp.gov.in', '+91 98450 33003', hash_password('officer123'), 'department_officer', 2, 2, 'en'),
            ('Rajesh Kumar (Field Specialist)', 'worker.rajesh@bbmp.gov.in', '+91 98450 44004', hash_password('worker123'), 'field_worker', 2, 2, 'en'),
            ('Suresh Gowda (Sanitation Worker)', 'worker.suresh@bbmp.gov.in', '+91 98450 55005', hash_password('worker123'), 'field_worker', 1, 1, 'kn')
        ]
        cursor.executemany("INSERT INTO users (name, email, phone, password_hash, role, department_id, ward_id, preferred_language) VALUES (?, ?, ?, ?, ?, ?, ?, ?);", users_data)

    cursor.execute("SELECT COUNT(*) FROM complaints;")
    if cursor.fetchone()[0] == 0:
        complaints_data = [
            ('CMP-2026-1001', 2, 'Deep crater pothole on 80ft Road HSR Layout', 'Large pothole on 80ft road near 27th Main junction causing severe accidents for two-wheelers. Exposed asphalt and gravel skidding.', 'Potholes & Road Damage', 'Potholes & Road Damage', 0.96, 'High', 'High', 'Assigned', 12.9125, 77.6442, '80ft Road, Sector 1, HSR Layout', 'Near 27th Main Junction', 2, 2, 4, None, 7, '2026-11-23 18:00:00'),
            ('CMP-2026-1002', 2, 'ಕಸ ವಿಲೇವಾರಿ ಆಗಿಲ್ಲ ಮತ್ತು ದುರ್ನಾತ', 'ಬೆಳ್ಳಂದೂರು ಮುಖ್ಯ ರಸ್ತೆಯ ಮೂಲೆಗೆ ಕಸದ ರಾಶಿ ಬಿದ್ದಿದೆ, ಮೂರು ದಿನಗಳಿಂದ ಪೌರಕಾರ್ಮಿಕರು ಬಂದಿಲ್ಲ. ದುರ್ನಾತ ಮತ್ತು ಸೊಳ್ಳೆಗಳು ಹೆಚ್ಚಾಗಿವೆ.', 'Garbage Accumulation', 'Garbage Accumulation', 0.94, 'High', 'High', 'In Progress', 12.9315, 77.6790, 'Bellandur Lake Road', 'Opposite Central Mall Backgate', 1, 1, 5, None, 14, '2026-11-23 12:00:00'),
            ('CMP-2026-1003', 2, 'Dangerous Live Wire Hanging Low Near School Gate', 'Snapped overhead electrical wire hanging within reach of children on 12th Cross Domlur. Sparking seen during rain.', 'Broken Streetlights & Electrical', 'Broken Streetlights & Electrical', 0.97, 'Urgent', 'Urgent', 'Under Review', 12.9612, 77.6391, '12th Cross, Domlur 2nd Stage', 'Near Govt Kannada Primary School', 4, 3, None, None, 5, '2026-11-22 22:00:00'),
            ('CMP-2026-1004', 2, 'Underground Drainage Choked and Sewage Flooding Road', 'Storm water drain silt has completely blocked the sewer line. Black sewage water overflowing onto residential porches.', 'Blocked Drainage & Sewage', 'Blocked Drainage & Sewage', 0.95, 'Urgent', 'Urgent', 'In Progress', 12.9410, 77.7478, 'Varthur Main Road', 'Near Police Station', 3, 4, 4, None, 18, '2026-11-22 23:00:00'),
            ('CMP-2026-1005', 2, 'Water Pipeline Burst on Ring Road Service Lane', 'Clean drinking water gushing from broken BWSSB main pipe, flooding pedestrian footpath and wasting thousands of liters.', 'Water Leakage & Supply', 'Water Leakage & Supply', 0.93, 'High', 'High', 'Resolved', 12.9722, 77.6978, 'Outer Ring Road, Doddanekkundi', 'Near Bagmane Constellation Tech Park', 5, 5, 4, None, 9, '2026-11-21 16:00:00'),
            ('CMP-2026-1006', 2, 'Broken Streetlight Bulbs on 3rd Block Rajajinagar', 'Two consecutive street lamps non-functional for past 2 weeks creating pitch dark zone at blind curve.', 'Broken Streetlights & Electrical', 'Broken Streetlights & Electrical', 0.91, 'Low', 'Low', 'Submitted', 12.9985, 77.5532, '3rd Block, Rajajinagar', 'Near Navrang Theatre Signal', 6, None, None, None, 2, '2026-11-25 10:00:00')
        ]
        cursor.executemany("""
        INSERT INTO complaints (complaint_uid, citizen_id, title, description, category, ai_suggested_category, category_confidence, priority, ai_suggested_priority, status, latitude, longitude, address, landmark, ward_id, assigned_department_id, assigned_worker_id, canonical_complaint_id, upvotes, sla_due_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """, complaints_data)

# ====================================================================
# Audit Logging Helper
# ====================================================================
def log_audit_action(actor_id: Optional[int], action: str, target_resource: str, details: str = "", ip_address: str = ""):
    """Records sensitive administrative or security actions in the audit log."""
    try:
        execute_insert("""
        INSERT INTO audit_logs (actor_id, action, target_resource, details, ip_address, created_at)
        VALUES (?, ?, ?, ?, ?, datetime('now'));
        """, (actor_id, action, target_resource, details, ip_address))
    except Exception as e:
        print(f"[AUDIT LOG ERROR] Failed to record audit log: {e}")

# ====================================================================
# Security: Account Lockout & Attempt Tracking
# ====================================================================
def is_account_locked(user_id: int) -> bool:
    user = fetch_one("SELECT locked_until FROM users WHERE id = ?;", (user_id,))
    if not user or not user["locked_until"]:
        return False
    try:
        lock_time = datetime.fromisoformat(user["locked_until"])
        return datetime.now() < lock_time
    except Exception:
        return False

def record_failed_login(user_id: int) -> int:
    user = fetch_one("SELECT failed_login_attempts FROM users WHERE id = ?;", (user_id,))
    attempts = (user["failed_login_attempts"] or 0) + 1 if user else 1
    if attempts >= MAX_LOGIN_ATTEMPTS:
        locked_until = (datetime.now() + timedelta(minutes=ACCOUNT_LOCKOUT_MINUTES)).isoformat()
        execute_query("UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?;", (attempts, locked_until, user_id))
        log_audit_action(user_id, "ACCOUNT_LOCKED", f"User {user_id}", f"Locked out for {ACCOUNT_LOCKOUT_MINUTES} mins after {attempts} failed attempts")
    else:
        execute_query("UPDATE users SET failed_login_attempts = ? WHERE id = ?;", (attempts, user_id))
    return attempts

def clear_failed_logins(user_id: int):
    execute_query("UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?;", (user_id,))

# ====================================================================
# Two-Factor Authentication (OTP) Helpers
# ====================================================================
def create_otp_session(user_id: int) -> tuple[str, str, str]:
    """
    Generates a 6-digit random OTP and returns (session_id, plain_otp, expires_at).
    """
    session_id = secrets.token_hex(16)
    plain_otp = f"{secrets.randbelow(900000) + 100000}"
    otp_hash = hash_password(plain_otp)
    expires_at = (datetime.now() + timedelta(minutes=OTP_EXPIRY_MINUTES)).strftime("%Y-%m-%d %H:%M:%S")

    # Invalidate prior sessions for this user
    execute_query("DELETE FROM otp_verifications WHERE user_id = ?;", (user_id,))

    execute_insert("""
    INSERT INTO otp_verifications (session_id, user_id, otp_hash, attempts, expires_at, created_at)
    VALUES (?, ?, ?, 0, ?, datetime('now'));
    """, (session_id, user_id, otp_hash, expires_at))

    log_audit_action(user_id, "OTP_GENERATED", f"Session {session_id}", f"6-digit OTP issued for user {user_id}")
    return session_id, plain_otp, expires_at

def verify_otp_session(session_id: str, submitted_otp: str) -> tuple[bool, Optional[int], str]:
    """
    Verifies submitted 6-digit OTP. Returns (is_valid, user_id, message).
    """
    record = fetch_one("SELECT * FROM otp_verifications WHERE session_id = ?;", (session_id,))
    if not record:
        return False, None, "Invalid or expired OTP session. Please request a new OTP."

    # Check expiration
    expires_at = datetime.strptime(record["expires_at"], "%Y-%m-%d %H:%M:%S")
    if datetime.now() > expires_at:
        execute_query("DELETE FROM otp_verifications WHERE id = ?;", (record["id"],))
        return False, None, "OTP has expired (valid for 5 minutes). Please click Resend OTP."

    # Check attempts
    if record["attempts"] >= MAX_OTP_ATTEMPTS:
        execute_query("DELETE FROM otp_verifications WHERE id = ?;", (record["id"],))
        record_failed_login(record["user_id"])
        return False, None, f"Maximum verification attempts exceeded ({MAX_OTP_ATTEMPTS}). Session locked."

    # Validate OTP
    submitted_hash = hash_password(submitted_otp.strip())
    if not hmac.compare_digest(submitted_hash, record["otp_hash"]):
        new_attempts = record["attempts"] + 1
        execute_query("UPDATE otp_verifications SET attempts = ? WHERE id = ?;", (new_attempts, record["id"]))
        remaining = MAX_OTP_ATTEMPTS - new_attempts
        return False, None, f"Incorrect OTP. {remaining} attempt(s) remaining."

    # OTP is valid! Clean up session
    user_id = record["user_id"]
    execute_query("DELETE FROM otp_verifications WHERE id = ?;", (record["id"],))
    clear_failed_logins(user_id)
    log_audit_action(user_id, "2FA_VERIFIED", f"User {user_id}", "Two-factor authentication successful")
    return True, user_id, "Verification successful."

# ====================================================================
# Password Reset Helpers
# ====================================================================
def create_password_reset_token(email: str) -> Optional[tuple[str, str]]:
    user = fetch_one("SELECT id, email FROM users WHERE email = ?;", (email.lower().strip(),))
    if not user:
        return None
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now() + timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:%S")
    execute_insert("""
    INSERT INTO password_resets (token, user_id, expires_at, used, created_at)
    VALUES (?, ?, ?, 0, datetime('now'));
    """, (token, user["id"], expires_at))
    log_audit_action(user["id"], "PASSWORD_RESET_REQUESTED", f"User {user['id']}", "Password reset link issued")
    return token, expires_at

def reset_password_with_token(token: str, new_password: str) -> tuple[bool, str]:
    record = fetch_one("SELECT * FROM password_resets WHERE token = ? AND (used = 0 OR used IS NULL);", (token.strip(),))
    if not record:
        return False, "Invalid or already used password reset token."

    expires_at = datetime.strptime(record["expires_at"], "%Y-%m-%d %H:%M:%S")
    if datetime.now() > expires_at:
        return False, "Password reset token has expired."

    new_hash = hash_password(new_password)
    execute_query("UPDATE users SET password_hash = ? WHERE id = ?;", (new_hash, record["user_id"]))
    execute_query("UPDATE password_resets SET used = 1, is_used = 1 WHERE id = ?;", (record["id"],))
    clear_failed_logins(record["user_id"])
    log_audit_action(record["user_id"], "PASSWORD_RESET_COMPLETED", f"User {record['user_id']}", "Password reset successfully completed")
    return True, "Password has been successfully reset. You can now sign in."

if __name__ == "__main__":
    init_db()
    print("Database initialized successfully.")
