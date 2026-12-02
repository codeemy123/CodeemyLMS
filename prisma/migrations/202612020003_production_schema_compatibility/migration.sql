BEGIN;

-- Rename historical columns only where the production name is absent.
DO $$
DECLARE
  mapping record;
  old_exists boolean;
  new_exists boolean;
BEGIN
  FOR mapping IN SELECT * FROM (VALUES
    ('courses', 'thumbnail', 'thumbnail_url'),
    ('assessments', 'start_at', 'start_time'),
    ('assessments', 'end_at', 'end_time'),
    ('mentor_profiles', 'experience_years', 'years_of_experience'),
    ('assignment_submissions', 'marks_awarded', 'marks'),
    ('project_submissions', 'marks_awarded', 'marks'),
    ('career_applications', 'created_at', 'applied_at')
  ) AS names(table_name, old_name, new_name)
  LOOP
    SELECT EXISTS (
      SELECT FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = mapping.table_name
        AND column_name = mapping.old_name
    ), EXISTS (
      SELECT FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = mapping.table_name
        AND column_name = mapping.new_name
    ) INTO old_exists, new_exists;

    IF old_exists AND NOT new_exists THEN
      EXECUTE format('ALTER TABLE public.%I RENAME COLUMN %I TO %I',
        mapping.table_name, mapping.old_name, mapping.new_name);
    ELSIF old_exists = new_exists THEN
      RAISE EXCEPTION 'Review columns public.%.% and % before applying this repair',
        mapping.table_name, mapping.old_name, mapping.new_name;
    END IF;
  END LOOP;
END $$;

-- The baseline stored a calendar date. Keep its day at midnight UTC and
-- retain the exact admission time for new accounts as the Prisma model expects.
DO $$
DECLARE
  admission_type text;
BEGIN
  SELECT data_type INTO admission_type
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'student_profiles'
    AND column_name = 'admission_date';

  IF admission_type = 'date' THEN
    ALTER TABLE public.student_profiles
      ALTER COLUMN admission_date TYPE timestamptz(6)
      USING admission_date::timestamp AT TIME ZONE 'UTC';
  ELSIF admission_type IS DISTINCT FROM 'timestamp with time zone' THEN
    RAISE EXCEPTION 'Review student_profiles.admission_date type before applying this repair';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.leave_organization_settings (
  key varchar(100) PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

-- Replace only the exact legacy status check shipped in the VPS schema.
-- Keep every other CHECK and stop if it prevents the transition.
DO $$
DECLARE
  status_check record;
  allowed boolean;
  legacy_check_name text;
BEGIN
  FOR status_check IN
    SELECT c.conname, c.conkey, pg_get_expr(c.conbin, c.conrelid) AS expression
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attname = 'status'
    WHERE c.conrelid = 'public.zoom_recordings'::regclass
      AND c.contype = 'c' AND a.attnum = ANY(c.conkey)
  LOOP
    IF cardinality(status_check.conkey) <> 1 THEN
      RAISE EXCEPTION 'Review multi-column Zoom status constraint %', status_check.conname;
    END IF;

    EXECUTE format('SELECT (%s) IS NOT FALSE FROM (VALUES ($1::varchar(30))) AS record(status)',
      status_check.expression)
      INTO allowed USING 'WAITING_PUBLISH';
    IF NOT allowed THEN
      IF status_check.conname = 'zoom_recordings_status_check'
         AND regexp_replace(
           regexp_replace(status_check.expression, '::(character varying|text)(\[\])?', '', 'g'),
           '[[:space:]()]', '', 'g'
         ) = 'status=ANYARRAY[''WAITING'',''QUEUED'',''PROCESSING'',''READY'',''FAILED'']' THEN
        legacy_check_name := status_check.conname;
      ELSE
        RAISE EXCEPTION 'Zoom status constraint % rejects WAITING_PUBLISH', status_check.conname;
      END IF;
    END IF;
  END LOOP;

  IF legacy_check_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.zoom_recordings DROP CONSTRAINT %I', legacy_check_name);
  END IF;

  UPDATE public.zoom_recordings SET status = 'WAITING_PUBLISH' WHERE status = 'WAITING';
  ALTER TABLE public.zoom_recordings ALTER COLUMN status SET DEFAULT 'WAITING_PUBLISH';

  IF legacy_check_name IS NOT NULL THEN
    ALTER TABLE public.zoom_recordings ADD CONSTRAINT zoom_recordings_status_check
      CHECK (status IN ('WAITING_PUBLISH', 'QUEUED', 'PROCESSING', 'READY', 'FAILED'));
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'codeemy_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON TABLE public.leave_organization_settings, public.daily_logout_reports
      TO codeemy_app;
  END IF;
END $$;

COMMIT;
