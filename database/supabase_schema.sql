-- ====================================================================
-- Supabase (PostgreSQL) Schema
-- Run this in Supabase Dashboard -> SQL Editor -> New Query
-- ====================================================================

-- 1. Wards
CREATE TABLE IF NOT EXISTS wards (
    id BIGSERIAL PRIMARY KEY,
    ward_number INTEGER NOT NULL UNIQUE,
    ward_name TEXT NOT NULL,
    zone TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Departments
CREATE TABLE IF NOT EXISTS departments (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    category_name TEXT NOT NULL,
    contact_email TEXT,
    contact_phone TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Users
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'citizen'
        CHECK (role IN ('citizen', 'department_officer', 'field_worker', 'administrator')),
    department_id BIGINT REFERENCES departments(id) ON DELETE SET NULL,
    ward_id BIGINT REFERENCES wards(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_dept ON users(department_id);

-- 4. Complaints
CREATE TABLE IF NOT EXISTS complaints (
    id BIGSERIAL PRIMARY KEY,
    complaint_uid TEXT NOT NULL UNIQUE,
    citizen_id BIGINT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    ai_suggested_category TEXT,
    category_confidence DOUBLE PRECISION,
    priority TEXT NOT NULL DEFAULT 'Medium'
        CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
    ai_suggested_priority TEXT,
    is_emergency INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Submitted'
        CHECK (status IN ('Submitted', 'Pending', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Rejected')),
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    address TEXT,
    landmark TEXT,
    ward_id BIGINT NOT NULL REFERENCES wards(id),
    assigned_department_id BIGINT REFERENCES departments(id) ON DELETE SET NULL,
    assigned_worker_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    resolution_notes TEXT NOT NULL DEFAULT '',
    sla_due_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_category ON complaints(category);
CREATE INDEX IF NOT EXISTS idx_complaints_ward ON complaints(ward_id);
CREATE INDEX IF NOT EXISTS idx_complaints_priority ON complaints(priority);
CREATE INDEX IF NOT EXISTS idx_complaints_emergency ON complaints(is_emergency);
CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(assigned_department_id);
CREATE INDEX IF NOT EXISTS idx_complaints_worker ON complaints(assigned_worker_id);
CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_updated ON complaints(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_sort ON complaints(is_emergency DESC, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_dept_status ON complaints(assigned_department_id, status);

-- 5. Complaint Images
CREATE TABLE IF NOT EXISTS complaint_images (
    id BIGSERIAL PRIMARY KEY,
    complaint_id BIGINT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    image_type TEXT NOT NULL DEFAULT 'complaint_photo'
        CHECK (image_type IN ('complaint_photo', 'resolution_proof')),
    storage_path TEXT NOT NULL,
    uploaded_by BIGINT NOT NULL REFERENCES users(id),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_images_complaint ON complaint_images(complaint_id);
CREATE INDEX IF NOT EXISTS idx_images_uploader ON complaint_images(uploaded_by);

-- 6. Status History
CREATE TABLE IF NOT EXISTS status_history (
    id BIGSERIAL PRIMARY KEY,
    complaint_id BIGINT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    old_status TEXT,
    new_status TEXT NOT NULL,
    actor_id BIGINT NOT NULL REFERENCES users(id),
    remarks TEXT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_history_complaint ON status_history(complaint_id);
CREATE INDEX IF NOT EXISTS idx_history_complaint_time ON status_history(complaint_id, changed_at, id);
CREATE INDEX IF NOT EXISTS idx_history_actor ON status_history(actor_id);

-- Seed Wards
INSERT INTO wards (ward_number, ward_name, zone, latitude, longitude) VALUES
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
ON CONFLICT (ward_number) DO NOTHING;

-- Seed Departments
INSERT INTO departments (name, category_name, contact_email, contact_phone) VALUES
('Solid Waste Management (SWM)', 'Garbage Accumulation', 'swm@civic.gov.in', '+91 80 2266 0001'),
('Road Infrastructure & Engineering', 'Potholes & Road Damage', 'roads@civic.gov.in', '+91 80 2266 0002'),
('Street Lighting & Electrical Cell', 'Broken Streetlights & Electrical', 'electrical@civic.gov.in', '+91 80 2266 0003'),
('Water & Sewerage Maintenance', 'Blocked Drainage & Sewage', 'drainage@civic.gov.in', '+91 80 2266 0004'),
('Drinking Water Supply Division', 'Water Leakage & Supply', 'watersupply@civic.gov.in', '+91 80 2266 0005'),
('Public Health & Sanitation Wing', 'Public Health & Sanitation', 'health@civic.gov.in', '+91 80 2266 0006')
ON CONFLICT DO NOTHING;
