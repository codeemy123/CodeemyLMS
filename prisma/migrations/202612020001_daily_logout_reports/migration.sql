-- CreateTable (idempotent) for Daily Logout Reports (Sales & Marketing)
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

-- CreateIndex (idempotent)
CREATE UNIQUE INDEX IF NOT EXISTS "uq_emp_report_date" ON "public"."daily_logout_reports"("employee_id", "report_date");
CREATE INDEX IF NOT EXISTS "idx_report_employee" ON "public"."daily_logout_reports"("employee_id");
CREATE INDEX IF NOT EXISTS "idx_report_date" ON "public"."daily_logout_reports"("report_date");
CREATE INDEX IF NOT EXISTS "idx_report_type" ON "public"."daily_logout_reports"("report_type");

-- AddForeignKey (idempotent)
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

-- Grant runtime permissions to codeemy_app if role exists
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'codeemy_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public"."daily_logout_reports" TO "codeemy_app";
    END IF;
END $$;
