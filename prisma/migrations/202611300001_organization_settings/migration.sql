-- CreateTable
CREATE TABLE IF NOT EXISTS "leave_organization_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "leave_organization_settings_pkey" PRIMARY KEY ("key")
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'codeemy_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.leave_organization_settings TO codeemy_app;
  END IF;
END $$;
