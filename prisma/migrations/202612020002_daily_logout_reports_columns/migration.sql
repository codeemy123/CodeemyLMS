-- Ensure all columns, indexes, and grants exist on public.daily_logout_reports
-- Handles databases where the table existed before tl_status/tl_note/etc. were added.

CREATE TABLE IF NOT EXISTS "public"."daily_logout_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "report_type" VARCHAR(30) NOT NULL,
    "report_date" DATE NOT NULL,
    "metrics" JSONB NOT NULL,
    "confirmation" BOOLEAN NOT NULL DEFAULT true,
    "tl_status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    "tl_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_logout_reports_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."daily_logout_reports"
    ADD COLUMN IF NOT EXISTS "report_type" VARCHAR(30) NOT NULL DEFAULT 'SALES_EMP',
    ADD COLUMN IF NOT EXISTS "report_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS "metrics" JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS "confirmation" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "tl_status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS "tl_note" TEXT,
    ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX IF NOT EXISTS "uq_emp_report_date" ON "public"."daily_logout_reports"("employee_id", "report_date");
CREATE INDEX IF NOT EXISTS "idx_report_employee" ON "public"."daily_logout_reports"("employee_id");
CREATE INDEX IF NOT EXISTS "idx_report_date" ON "public"."daily_logout_reports"("report_date");
CREATE INDEX IF NOT EXISTS "idx_report_type" ON "public"."daily_logout_reports"("report_type");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'daily_logout_reports_employee_id_fkey'
    ) THEN
        ALTER TABLE "public"."daily_logout_reports"
        ADD CONSTRAINT "daily_logout_reports_employee_id_fkey"
        FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id")
        ON DELETE CASCADE ON UPDATE NO ACTION;
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'codeemy_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."daily_logout_reports" TO "codeemy_app";
    END IF;
END $$;
