-- Run once per database cluster with a role administrator. Set the runtime login's password separately.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'persona_runtime') THEN
    CREATE ROLE persona_runtime LOGIN NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'persona_credential_reader') THEN
    CREATE ROLE persona_credential_reader NOLOGIN NOBYPASSRLS;
  END IF;
END
$$;
GRANT app_user TO persona_runtime;
GRANT persona_credential_reader TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO persona_runtime, app_user, persona_credential_reader;
