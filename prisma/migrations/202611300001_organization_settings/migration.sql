-- CreateTable
CREATE TABLE IF NOT EXISTS "leave_organization_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT NOW(),

    CONSTRAINT "leave_organization_settings_pkey" PRIMARY KEY ("key")
);
