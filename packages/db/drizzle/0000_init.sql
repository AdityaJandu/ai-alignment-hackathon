CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "account_provider_identity_key" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mcp_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"digest" text NOT NULL,
	"audience" text NOT NULL,
	"label" text NOT NULL,
	"scopes" text[] NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "evaluation_runs" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "evaluation_runs_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "feedback_events" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"channel" text NOT NULL,
	"connection_id" text,
	"base_version" integer NOT NULL,
	"patch" jsonb NOT NULL,
	"changes" jsonb NOT NULL,
	"status" text NOT NULL,
	"fingerprint" text NOT NULL,
	"policy_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"applied_version" integer,
	CONSTRAINT "feedback_events_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "memories" (
	"user_id" text NOT NULL,
	"id" uuid NOT NULL,
	"project_id" uuid,
	"text" text NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"task" text,
	"confidence" text NOT NULL,
	"sensitivity" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"approved_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"superseded_by" uuid,
	"policy_version" text NOT NULL,
	CONSTRAINT "memories_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "project_scopes" (
	"user_id" text NOT NULL,
	"id" uuid NOT NULL,
	"label" text NOT NULL,
	CONSTRAINT "project_scopes_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "persona_versions" (
	"user_id" text NOT NULL,
	"version" integer NOT NULL,
	"schema_version" integer NOT NULL,
	"policy_version" text NOT NULL,
	"preferences" jsonb NOT NULL,
	"learning" boolean NOT NULL,
	"source" text NOT NULL,
	"base_version" integer,
	"command_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "persona_versions_user_id_version_pk" PRIMARY KEY("user_id","version"),
	CONSTRAINT "persona_versions_user_command_key" UNIQUE("user_id","command_id"),
	CONSTRAINT "persona_versions_positive_version" CHECK ("persona_versions"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "personas" (
	"user_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_connections" ADD CONSTRAINT "mcp_connections_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_runs" ADD CONSTRAINT "evaluation_runs_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_events" ADD CONSTRAINT "feedback_events_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_events" ADD CONSTRAINT "feedback_base_owner_fk" FOREIGN KEY ("user_id","base_version") REFERENCES "public"."persona_versions"("user_id","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_events" ADD CONSTRAINT "feedback_applied_owner_fk" FOREIGN KEY ("user_id","applied_version") REFERENCES "public"."persona_versions"("user_id","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_project_owner_fk" FOREIGN KEY ("user_id","project_id") REFERENCES "public"."project_scopes"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_supersession_owner_fk" FOREIGN KEY ("user_id","superseded_by") REFERENCES "public"."memories"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_scopes" ADD CONSTRAINT "project_scopes_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persona_versions" ADD CONSTRAINT "persona_versions_user_id_personas_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."personas"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personas" ADD CONSTRAINT "personas_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "mcp_connections_owner_issued_idx" ON "mcp_connections" USING btree ("user_id","issued_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "mcp_connections_owner_expiry_idx" ON "mcp_connections" USING btree ("user_id","expires_at");--> statement-breakpoint
CREATE INDEX "evaluation_runs_owner_completed_idx" ON "evaluation_runs" USING btree ("user_id","completed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "feedback_owner_created_idx" ON "feedback_events" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "feedback_expiry_idx" ON "feedback_events" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "memories_context_idx" ON "memories" USING btree ("user_id","project_id","created_at" DESC NULLS LAST,"id") WHERE "memories"."approved_at" IS NOT NULL AND "memories"."superseded_by" IS NULL;--> statement-breakpoint
CREATE INDEX "memories_expiry_idx" ON "memories" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "memories_owner_project_idx" ON "memories" USING btree ("user_id","project_id");--> statement-breakpoint
CREATE INDEX "memories_owner_supersession_idx" ON "memories" USING btree ("user_id","superseded_by");
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'persona_credential_reader') THEN
    CREATE ROLE persona_credential_reader NOLOGIN;
  END IF;
  BEGIN
    EXECUTE format('GRANT app_user TO %I', current_user);
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    EXECUTE format('GRANT persona_credential_reader TO %I', current_user);
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_user, persona_credential_reader;
--> statement-breakpoint
DO $$
DECLARE
  owned_table text;
BEGIN
  FOREACH owned_table IN ARRAY ARRAY[
    'personas',
    'persona_versions',
    'feedback_events',
    'mcp_connections',
    'evaluation_runs',
    'project_scopes',
    'memories'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', owned_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', owned_table);
    EXECUTE format(
      'CREATE POLICY owner_scope ON public.%I TO app_user USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))',
      owned_table
    );
  END LOOP;
END
$$;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.personas TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.persona_versions, public.feedback_events TO app_user;
--> statement-breakpoint
GRANT UPDATE (status, applied_version) ON public.feedback_events TO app_user;
--> statement-breakpoint
GRANT SELECT (user_id, id, audience, label, scopes, issued_at, expires_at, revoked_at),
  INSERT, UPDATE (digest, audience, issued_at, expires_at, revoked_at)
  ON public.mcp_connections TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE, UPDATE (completed_at, result) ON public.evaluation_runs TO app_user;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.project_scopes, public.memories TO app_user;
--> statement-breakpoint
GRANT UPDATE (approved_at, policy_version, superseded_by) ON public.memories TO app_user;
--> statement-breakpoint
CREATE POLICY credential_lookup ON public.mcp_connections FOR SELECT TO persona_credential_reader
  USING (revoked_at IS NULL AND expires_at > statement_timestamp());
--> statement-breakpoint
GRANT SELECT (id, user_id, scopes, digest, audience, revoked_at, expires_at)
  ON public.mcp_connections TO persona_credential_reader;
--> statement-breakpoint
CREATE FUNCTION public.verify_persona_connection(credential_id text, secret_digest text, resource text)
  RETURNS TABLE (user_id text, id text, scopes text[])
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp
  AS $$
    SELECT c.user_id, c.id, c.scopes
    FROM public.mcp_connections AS c
    WHERE c.id = credential_id AND c.digest = secret_digest AND c.audience = resource
      AND c.revoked_at IS NULL AND c.expires_at > statement_timestamp()
  $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.verify_persona_connection(text, text, text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'persona_runtime') THEN
    GRANT USAGE ON SCHEMA public TO persona_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "user", "session", "account", "verification" TO persona_runtime;
    GRANT EXECUTE ON FUNCTION public.verify_persona_connection(text, text, text) TO persona_runtime;
  END IF;
  GRANT CREATE ON SCHEMA public TO persona_credential_reader;
  ALTER FUNCTION public.verify_persona_connection(text, text, text) OWNER TO persona_credential_reader;
  REVOKE CREATE ON SCHEMA public FROM persona_credential_reader;
END
$$;
