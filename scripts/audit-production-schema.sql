BEGIN READ ONLY;

SELECT current_database() AS database_name, current_user AS database_role,
       current_setting('server_version') AS postgres_version, current_setting('search_path') AS search_path,
       to_regclass('public._prisma_migrations') AS migration_history;

SELECT table_name, column_name, ordinal_position, data_type, udt_name,
       character_maximum_length, numeric_precision, numeric_scale, datetime_precision,
       is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

SELECT c.relname AS table_name, con.conname, con.contype, con.convalidated,
       pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
ORDER BY c.relname, con.conname;

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee = 'codeemy_app'
ORDER BY table_name, privilege_type;

-- The scalar columns read by Prisma resources.findMany()/findFirst().
SELECT expected.column_name AS missing_resources_column
FROM unnest(ARRAY['id', 'course_id', 'title', 'description', 'file_url',
                  'resource_type', 'uploaded_by', 'created_at']) AS expected(column_name)
WHERE NOT EXISTS (
  SELECT FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'resources'
    AND c.column_name = expected.column_name
);

ROLLBACK;
