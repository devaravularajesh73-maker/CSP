-- ====================================================================
-- Seed Data: AI-Powered Community Complaint & Smart Civic Issue Management System
-- Note: SQLite auto-seeds on first launch via backend/app/database.py
-- ====================================================================

-- 1. Seed Wards
INSERT INTO wards (id, ward_number, ward_name, zone, latitude, longitude) VALUES
(1, 150, 'Bellandur', 'Mahadevapura', 12.9304, 77.6784),
(2, 174, 'HSR Layout', 'Bommanahalli', 12.9121, 77.6446),
(3, 149, 'Varthur', 'Mahadevapura', 12.9406, 77.7470),
(4, 112, 'Domlur', 'East', 12.9609, 77.6387),
(5, 85, 'Doddanekkundi', 'Mahadevapura', 12.9719, 77.6974),
(6, 160, 'Rajajinagar', 'West', 12.9982, 77.5530),
(7, 177, 'J.P. Nagar', 'South', 12.9063, 77.5857),
(8, 198, 'Hemmigepura', 'Rajarajeshwari Nagar', 12.8942, 77.5186),
(9, 7, 'Byatarayanapura', 'Yelahanka', 13.0617, 77.5937),
(10, 39, 'Chokkasandra', 'Dasarahalli', 13.0425, 77.5020)
ON DUPLICATE KEY UPDATE ward_name=VALUES(ward_name);

-- 2. Seed Departments
INSERT INTO departments (id, name, category_name, contact_email, contact_phone) VALUES
(1, 'Solid Waste Management (SWM)', 'Garbage Accumulation', 'swm@civic.gov.in', '+91 80 2266 0001'),
(2, 'Road Infrastructure & Engineering', 'Potholes & Road Damage', 'roads@civic.gov.in', '+91 80 2266 0002'),
(3, 'Street Lighting & Electrical Cell', 'Broken Streetlights & Electrical', 'electrical@civic.gov.in', '+91 80 2266 0003'),
(4, 'Water & Sewerage Maintenance', 'Blocked Drainage & Sewage', 'drainage@civic.gov.in', '+91 80 2266 0004'),
(5, 'Drinking Water Supply Division', 'Water Leakage & Supply', 'watersupply@civic.gov.in', '+91 80 2266 0005'),
(6, 'Public Health & Sanitation Wing', 'Public Health & Sanitation', 'health@civic.gov.in', '+91 80 2266 0006')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- 3. Seed Users (SHA-256 demo hashes; new registrations use salted PBKDF2)
-- Demo passwords:
--   admin@bbmp.gov.in         -> admin123
--   citizen@bengaluru.in      -> citizen123
--   officer.roads@bbmp.gov.in -> officer123
--   worker.rajesh@bbmp.gov.in -> worker123
--   worker.suresh@bbmp.gov.in -> worker123
INSERT INTO users (id, name, email, phone, password_hash, role, department_id, ward_id) VALUES
(1, 'Chief Municipal Administrator', 'admin@bbmp.gov.in', '+91 98450 11001', '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', 'administrator', NULL, 1),
(2, 'Priya Sharma (Citizen)', 'citizen@bengaluru.in', '+91 98450 22002', '412df082caef02a2468305ce6aa3ea50df7a88448eb58ea5a8d7fd1ae0715cb9', 'citizen', NULL, 1),
(3, 'Executive Engineer Ramesh', 'officer.roads@bbmp.gov.in', '+91 98450 33003', '4fcf4324f9f70d2f0997f748df3fe6e14ecf1f3164478dd6612d4d9b32400ee1', 'department_officer', 2, 2),
(4, 'Rajesh Kumar (Field Staff)', 'worker.rajesh@bbmp.gov.in', '+91 98450 44004', '87807ee1573c242ef99f4d76fdbb341f3e7e8aa62b325251675200ee3b9993e3', 'field_worker', 2, 2),
(5, 'Suresh Gowda (SWM Staff)', 'worker.suresh@bbmp.gov.in', '+91 98450 55005', '87807ee1573c242ef99f4d76fdbb341f3e7e8aa62b325251675200ee3b9993e3', 'field_worker', 1, 1)
ON DUPLICATE KEY UPDATE name=VALUES(name);
