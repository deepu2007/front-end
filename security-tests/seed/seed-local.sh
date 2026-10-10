#!/usr/bin/env bash
# Seeds the throwaway accounts the grey-box suite logs in with.
# LOCAL / DISPOSABLE DATABASES ONLY — every account shares the well-known
# password "SecTest-password-123" (the bcrypt hash below), so this script refuses to run
# against anything that is not localhost.
#
#   PGHOST=localhost PGPORT=5432 PGUSER=postgres PGDATABASE=previu ./seed-local.sh
set -euo pipefail
HOST="${PGHOST:-localhost}"
case "$HOST" in localhost|127.0.0.1|/*) ;; *) echo "refusing: PGHOST=$HOST is not local" >&2; exit 2;; esac

HASH='$2a$10$WIHQDWW0KME.ke.Bry7LmOakQsCfNVQzp/Ok6BrxTwR/AxCeExO7O'   # SecTest-password-123
psql -v ON_ERROR_STOP=1 -v h="$HASH" <<'SQL'
INSERT INTO navigators (email, password_hash, first_name, last_name, role, is_active) VALUES
  ('sec-admin@test.previu.health',     :'h', 'Sec', 'Admin',     'ADMIN',            true),
  ('sec-navigator@test.previu.health', :'h', 'Sec', 'Navigator', 'HEALTH_NAVIGATOR', true),
  ('sec-doctor@test.previu.health',    :'h', 'Sec', 'Doctor',    'DOCTOR',           true),
  ('sec-support@test.previu.health',   :'h', 'Sec', 'Support',   'SUPPORT_STAFF',    true)
ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, is_active = true, must_change_password = false;

-- Upsert by EMAIL, not phone: the app canonicalises phone on write (strips the
-- leading "+"), so a patient touched by an earlier test run may no longer
-- match the "+91..." literal below even though it's the same seeded account.
-- (Plain UPDATE-then-INSERT-if-missing — psql's :'var' substitution doesn't
-- reach inside a dollar-quoted DO block, so this avoids that entirely.)
UPDATE patients SET phone = '+919000000001', password_hash = :'h', is_active = true,
  must_change_password = false, status = 'ACTIVE', notes = NULL
  WHERE email = 'sec-a@test.previu.health';
INSERT INTO patients (first_name, last_name, email, phone, gender, date_of_birth, password_hash, must_change_password, status, is_active, notes)
  SELECT 'SecAlice', 'PatientA', 'sec-a@test.previu.health', '+919000000001', 'FEMALE', '1985-01-01', :'h', false, 'ACTIVE', true, NULL
  WHERE NOT EXISTS (SELECT 1 FROM patients WHERE email = 'sec-a@test.previu.health');

UPDATE patients SET phone = '+919000000002', password_hash = :'h', is_active = true,
  must_change_password = false, status = 'ACTIVE', notes = NULL
  WHERE email = 'sec-b@test.previu.health';
INSERT INTO patients (first_name, last_name, email, phone, gender, date_of_birth, password_hash, must_change_password, status, is_active, notes)
  SELECT 'SecBob', 'PatientB', 'sec-b@test.previu.health', '+919000000002', 'MALE', '1980-02-02', :'h', false, 'ACTIVE', true, NULL
  WHERE NOT EXISTS (SELECT 1 FROM patients WHERE email = 'sec-b@test.previu.health');
SQL
echo "seeded: sec-{admin,navigator,doctor,support}@test.previu.health, patients +919000000001/2 (SecTest-password-123)"
