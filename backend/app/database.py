"""
Database connection and repository layer.
Provides automatic SQLite initialization (zero-config) + MySQL compatibility.
Creates tables and seeds default records on first launch.
"""
import sqlite3
import hashlib
from datetime import datetime
from backend.app.config import DATABASE_PATH

def hash_password(password: str) -> str:
    """Computes SHA-256 password hash."""
    return hashlib.sha256(password.encode('utf-8')).hexdigest()

def get_connection():
    """Returns a connection to the database with dictionary row factory."""
    conn = sqlite3.connect(DATABASE_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db():
    """Initializes tables and populates default BBMP seed data."""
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
        role TEXT NOT NULL DEFAULT 'citizen', -- citizen, administrator, department_officer, field_worker
        department_id INTEGER,
        ward_id INTEGER,
        preferred_language TEXT DEFAULT 'en',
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
        priority TEXT NOT NULL DEFAULT 'Medium', -- Low, Medium, High, Urgent
        ai_suggested_priority TEXT,
        status TEXT NOT NULL DEFAULT 'Submitted', -- Submitted, Under Review, Assigned, In Progress, Resolved, Closed, Rejected, Reopened, Duplicate-Linked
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
        image_type TEXT NOT NULL DEFAULT 'complaint_photo', -- complaint_photo, resolution_proof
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
        is_read INTEGER DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    """)

    conn.commit()

    # Seed data if empty
    seed_if_needed(conn)
    conn.close()

def seed_if_needed(conn):
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM wards;")
    if cursor.fetchone()[0] == 0:
        # Seed Wards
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
        # Seed Departments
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
        # Passwords:
        # admin@bbmp.gov.in -> admin123
        # citizen@bengaluru.in -> citizen123
        # officer.roads@bbmp.gov.in -> officer123
        # worker.rajesh@bbmp.gov.in -> worker123
        # worker.suresh@bbmp.gov.in -> worker123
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

        # Seed Status History
        history_data = [
            (1, 'Submitted', 'Under Review', 1, 'Auto-triaged by Agentic AI. High priority flagged due to road safety hazard.'),
            (1, 'Under Review', 'Assigned', 1, 'Assigned to BBMP Road Infrastructure and Field Worker Rajesh Kumar.'),
            (2, 'Submitted', 'Assigned', 1, 'Assigned to Solid Waste Management Ward 150 team.'),
            (2, 'Assigned', 'In Progress', 5, 'Pourakarmika auto tipper and compactor en route.'),
            (5, 'Submitted', 'In Progress', 1, 'BWSSB emergency valve repair dispatch initiated.'),
            (5, 'In Progress', 'Resolved', 4, 'Pipeline flange repaired, pressure restored, asphalt restored.')
        ]
        cursor.executemany("INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks) VALUES (?, ?, ?, ?, ?);", history_data)

        # Seed Feedback
        cursor.execute("""
        INSERT INTO feedback (complaint_id, citizen_id, rating, comments, reopen_requested)
        VALUES (5, 2, 5, 'Quick response by BWSSB team! Clean water flow stopped within 24 hours. Great work.', 0);
        """)

    conn.commit()

# Query Execution Helpers
def fetch_all(query: str, params: tuple = ()):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        rows = cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

def fetch_one(query: str, params: tuple = ()):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        row = cursor.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()

def execute_query(query: str, params: tuple = ()):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        conn.commit()
        return cursor.rowcount
    finally:
        conn.close()

def execute_insert(query: str, params: tuple = ()):
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()

