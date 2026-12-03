-- Disposable database fixture. No employees, grants or authorizations are seeded.
CREATE ROLE m33_p03_fixture_owner NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE synqoria_identity_m33_screens_runtime NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT USAGE,CREATE ON SCHEMA synqoria_identity TO m33_p03_fixture_owner;
GRANT USAGE ON SCHEMA synqoria_identity TO synqoria_identity_m33_screens_runtime;
SET ROLE m33_p03_fixture_owner;
