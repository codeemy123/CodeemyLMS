-- Run only against an isolated restore. Output contains counts and digests,
-- never row contents. Canonicalize only changes made by the reviewed repair.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';

WITH tables AS (
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    AND table_name <> '_prisma_migrations'
), mappings(table_name, old_name, new_name) AS (
  VALUES
    ('courses', 'thumbnail', 'thumbnail_url'),
    ('assessments', 'start_at', 'start_time'),
    ('assessments', 'end_at', 'end_time'),
    ('mentor_profiles', 'experience_years', 'years_of_experience'),
    ('assignment_submissions', 'marks_awarded', 'marks'),
    ('project_submissions', 'marks_awarded', 'marks'),
    ('career_applications', 'created_at', 'applied_at')
), expressions AS (
  SELECT t.table_name,
    CASE t.table_name
      WHEN 'zoom_recordings' THEN
        $expr$CASE WHEN j->>'status' = 'WAITING'
          THEN jsonb_set(j, '{status}', to_jsonb('WAITING_PUBLISH'::text))
          ELSE j END$expr$
      WHEN 'student_profiles' THEN
        $expr$CASE WHEN length(j->>'admission_date') = 10
          THEN jsonb_set(j, '{admission_date}', to_jsonb((j->>'admission_date')::date::timestamp AT TIME ZONE 'UTC'))
          ELSE j END$expr$
      ELSE 'j'
    END AS normalize_values,
    COALESCE(string_agg(
      format(' || CASE WHEN j ? %L AND NOT j ? %L THEN jsonb_build_object(%L, j->%L) ELSE %L::jsonb END',
        m.old_name, m.new_name, m.new_name, m.old_name, '{}'),
      '' ORDER BY m.old_name
    ) FILTER (WHERE m.old_name IS NOT NULL), '') AS add_mapped_keys,
    COALESCE(string_agg(
      format(' - CASE WHEN j ? %L THEN %L ELSE %L END', m.new_name, '', m.old_name),
      '' ORDER BY m.old_name
    ) FILTER (WHERE m.old_name IS NOT NULL), '') AS remove_old_keys
  FROM tables t
  LEFT JOIN mappings m ON m.table_name = t.table_name
  GROUP BY t.table_name
)
SELECT format($sql$
  SELECT %L, count(*),
         encode(sha256(convert_to(COALESCE(string_agg(row_hash, '' ORDER BY row_hash), ''), 'UTF8')), 'hex')
  FROM (
    SELECT encode(sha256(convert_to(((%s)%s%s)::text, 'UTF8')), 'hex') AS row_hash
    FROM public.%I AS t CROSS JOIN LATERAL (SELECT to_jsonb(t) AS j) AS row_data
  ) AS hashed
$sql$, table_name, normalize_values, remove_old_keys, add_mapped_keys, table_name)
FROM expressions
ORDER BY table_name
\gexec

COMMIT;
