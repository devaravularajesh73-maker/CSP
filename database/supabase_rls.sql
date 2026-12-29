-- ====================================================================
-- Supabase Row Level Security (RLS) Policies
-- Run in Supabase Dashboard -> SQL Editor -> New Query
--
-- Architecture note:
--   Authentication and role-based access control (RBAC) are enforced by
--   the FastAPI backend using JWTs. The backend connects directly via
--   SUPABASE_DB_URL (PostgreSQL connection) / SUPABASE_SERVICE_ROLE_KEY,
--   which bypass RLS.
--
--   These policies lock down direct Data API access using the public
--   anon/publishable key so private citizen data (users, emails, phones,
--   password hashes) cannot be read or modified directly from a browser.
-- ====================================================================

ALTER TABLE wards ENABLE ROW LEVEL SECURITY;
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaint_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE status_history ENABLE ROW LEVEL SECURITY;

-- Public read-only reference directory (wards & departments contain no PII)
DROP POLICY IF EXISTS "public_read_wards" ON wards;
CREATE POLICY "public_read_wards"
    ON wards FOR SELECT
    TO anon, authenticated
    USING (true);

DROP POLICY IF EXISTS "public_read_departments" ON departments;
CREATE POLICY "public_read_departments"
    ON departments FOR SELECT
    TO anon, authenticated
    USING (true);

-- Explicit deny-by-default note for sensitive tables:
-- With RLS enabled and no anon/authenticated policies on users, complaints,
-- complaint_images, or status_history, PostgREST denies all direct client
-- reads/writes using the publishable/anon key. All access must flow through
-- the authenticated FastAPI backend (which enforces JWT & ownership checks).

-- Service role full access policies (optional explicit documentation)
DROP POLICY IF EXISTS "service_role_all_users" ON users;
CREATE POLICY "service_role_all_users"
    ON users FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_complaints" ON complaints;
CREATE POLICY "service_role_all_complaints"
    ON complaints FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_complaint_images" ON complaint_images;
CREATE POLICY "service_role_all_complaint_images"
    ON complaint_images FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_status_history" ON status_history;
CREATE POLICY "service_role_all_status_history"
    ON status_history FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
