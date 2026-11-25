-- ====================================================================
-- Seed Data: Agentic AI Community Complaint Management System
-- Pre-populates Bengaluru BBMP Wards, Departments, Test Users & Complaints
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
(1, 'BBMP Solid Waste Management (SWM)', 'Garbage Accumulation', 'swm.bbmp@karnataka.gov.in', '+91 80 2266 0001'),
(2, 'BBMP Road Infrastructure & Engineering', 'Potholes & Road Damage', 'roads.bbmp@karnataka.gov.in', '+91 80 2266 0002'),
(3, 'BESCOM & BBMP Street Lighting Cell', 'Broken Streetlights & Electrical', 'electrical.bbmp@karnataka.gov.in', '+91 80 2266 0003'),
(4, 'BWSSB Water & Sewerage Maintenance', 'Blocked Drainage & Sewage', 'drainage.bwssb@karnataka.gov.in', '+91 80 2266 0004'),
(5, 'BWSSB Drinking Water Supply Division', 'Water Leakage & Supply', 'watersupply.bwssb@karnataka.gov.in', '+91 80 2266 0005'),
(6, 'BBMP Public Health & Sanitation Wing', 'Public Health & Sanitation', 'health.bbmp@karnataka.gov.in', '+91 80 2266 0006')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- 3. Seed Users (SHA256 password hashes)
-- Passwords:
-- admin@bbmp.gov.in -> admin123
-- citizen@bengaluru.in -> citizen123
-- officer.roads@bbmp.gov.in -> officer123
-- worker.rajesh@bbmp.gov.in -> worker123
-- worker.suresh@bbmp.gov.in -> worker123
INSERT INTO users (id, name, email, phone, password_hash, role, department_id, ward_id, preferred_language) VALUES
(1, 'Chief Municipal Administrator', 'admin@bbmp.gov.in', '+91 98450 11001', '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9', 'administrator', NULL, 1, 'en'),
(2, 'Priya Sharma (Citizen)', 'citizen@bengaluru.in', '+91 98450 22002', '412df082caef02a2468305ce6aa3ea50df7a88448eb58ea5a8d7fd1ae0715cb9', 'citizen', NULL, 1, 'en'),
(3, 'Executive Engineer Ramesh (Roads)', 'officer.roads@bbmp.gov.in', '+91 98450 33003', '4fcf4324f9f70d2f0997f748df3fe6e14ecf1f3164478dd6612d4d9b32400ee1', 'department_officer', 2, 2, 'en'),
(4, 'Rajesh Kumar (Field Specialist)', 'worker.rajesh@bbmp.gov.in', '+91 98450 44004', '87807ee1573c242ef99f4d76fdbb341f3e7e8aa62b325251675200ee3b9993e3', 'field_worker', 2, 2, 'en'),
(5, 'Suresh Gowda (Sanitation Worker)', 'worker.suresh@bbmp.gov.in', '+91 98450 55005', '87807ee1573c242ef99f4d76fdbb341f3e7e8aa62b325251675200ee3b9993e3', 'field_worker', 1, 1, 'kn')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- 4. Seed Realistic Initial Complaints
INSERT INTO complaints (id, complaint_uid, citizen_id, title, description, category, ai_suggested_category, category_confidence, priority, ai_suggested_priority, status, latitude, longitude, address, landmark, ward_id, assigned_department_id, assigned_worker_id, upvotes, sla_due_at, created_at) VALUES
(1, 'CMP-2026-1001', 2, 'Deep crater pothole on 80ft Road HSR Layout', 'Large pothole on 80ft road near 27th Main junction causing severe accidents for two-wheelers. Exposed asphalt and gravel skidding.', 'Potholes & Road Damage', 'Potholes & Road Damage', 0.96, 'High', 'High', 'Assigned', 12.9125, 77.6442, '80ft Road, Sector 1, HSR Layout', 'Near 27th Main Junction', 2, 2, 4, 7, DATE_ADD(NOW(), INTERVAL 18 HOUR), NOW()),

(2, 'CMP-2026-1002', 2, 'ಕಸ ವಿಲೇವಾರಿ ಆಗಿಲ್ಲ ಮತ್ತು ದುರ್ನಾತ', 'ಬೆಳ್ಳಂದೂರು ಮುಖ್ಯ ರಸ್ತೆಯ ಮೂಲೆಗೆ ಕಸದ ರಾಶಿ ಬಿದ್ದಿದೆ, ಮೂರು ದಿನಗಳಿಂದ ಪೌರಕಾರ್ಮಿಕರು ಬಂದಿಲ್ಲ. ದುರ್ನಾತ ಮತ್ತು ಸೊಳ್ಳೆಗಳು ಹೆಚ್ಚಾಗಿವೆ.', 'Garbage Accumulation', 'Garbage Accumulation', 0.94, 'High', 'High', 'In Progress', 12.9315, 77.6790, 'Bellandur Lake Road', 'Opposite Central Mall Backgate', 1, 1, 5, 12, DATE_ADD(NOW(), INTERVAL 12 HOUR), NOW()),

(3, 'CMP-2026-1003', 2, 'Dangerous Live Wire Hanging Low Near School Gate', 'Snapped overhead electrical wire hanging within reach of children on 12th Cross Domlur. Sparking seen during rain.', 'Broken Streetlights & Electrical', 'Broken Streetlights & Electrical', 0.97, 'Urgent', 'Urgent', 'Under Review', 12.9612, 77.6391, '12th Cross, Domlur 2nd Stage', 'Near Govt Kannada Primary School', 4, 3, NULL, 4, DATE_ADD(NOW(), INTERVAL 4 HOUR), NOW()),

(4, 'CMP-2026-1004', 2, 'Underground Drainage Choked and Sewage Flooding Road', 'Storm water drain silt has completely blocked the sewer line. Black sewage water overflowing onto residential porches.', 'Blocked Drainage & Sewage', 'Blocked Drainage & Sewage', 0.95, 'Urgent', 'Urgent', 'In Progress', 12.9410, 77.7478, 'Varthur Main Road', 'Near Police Station', 3, 4, 4, 15, DATE_ADD(NOW(), INTERVAL 5 HOUR), NOW()),

(5, 'CMP-2026-1005', 2, 'Water Pipeline Burst on Ring Road Service Lane', 'Clean drinking water gushing from broken BWSSB main pipe, flooding pedestrian footpath and wasting thousands of liters.', 'Water Leakage & Supply', 'Water Leakage & Supply', 0.93, 'High', 'High', 'Resolved', 12.9722, 77.6978, 'Outer Ring Road, Doddanekkundi', 'Near Bagmane Constellation Tech Park', 5, 5, 4, 9, DATE_SUB(NOW(), INTERVAL 2 HOUR), DATE_SUB(NOW(), INTERVAL 1 DAY)),

(6, 'CMP-2026-1006', 2, 'Broken Streetlight Bulbs on 3rd Block Rajajinagar', 'Two consecutive street lamps non-functional for past 2 weeks creating pitch dark zone at blind curve.', 'Broken Streetlights & Electrical', 'Broken Streetlights & Electrical', 0.91, 'Low', 'Low', 'Submitted', 12.9985, 77.5532, '3rd Block, Rajajinagar', 'Near Navrang Theatre Signal', 6, NULL, NULL, 2, DATE_ADD(NOW(), INTERVAL 68 HOUR), NOW())
ON DUPLICATE KEY UPDATE title=VALUES(title);

-- 5. Seed Status History
INSERT INTO status_history (complaint_id, old_status, new_status, actor_id, remarks, changed_at) VALUES
(1, 'Submitted', 'Under Review', 1, 'Auto-triaged by Agentic AI. High priority flagged due to road safety hazard.', DATE_SUB(NOW(), INTERVAL 3 HOUR)),
(1, 'Under Review', 'Assigned', 1, 'Assigned to BBMP Road Infrastructure and Field Worker Rajesh Kumar.', DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(2, 'Submitted', 'Assigned', 1, 'Assigned to Solid Waste Management Ward 150 team.', DATE_SUB(NOW(), INTERVAL 5 HOUR)),
(2, 'Assigned', 'In Progress', 5, 'Pourakarmika auto tipper and compactor en route.', DATE_SUB(NOW(), INTERVAL 1 HOUR)),
(5, 'Submitted', 'In Progress', 1, 'BWSSB emergency valve repair dispatch initiated.', DATE_SUB(NOW(), INTERVAL 20 HOUR)),
(5, 'In Progress', 'Resolved', 4, 'Pipeline flange repaired, pressure restored, asphalt restored.', DATE_SUB(NOW(), INTERVAL 2 HOUR));

-- 6. Seed Citizen Feedback
INSERT INTO feedback (complaint_id, citizen_id, rating, comments, reopen_requested, created_at) VALUES
(5, 2, 5, 'Quick response by BWSSB team! Clean water flow stopped within 24 hours. Great work.', FALSE, NOW());

