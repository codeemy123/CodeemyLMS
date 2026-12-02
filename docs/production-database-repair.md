# Production database repair review

Keep the production environment approval in place. This repair has not been run on production. The catalog audit is read-only and can be run against a restored database or, with authorized access, the production database.

Use the [Windows VPS rehearsal runbook](windows-vps-schema-rehearsal.md) for the current restore-only verification.

## Findings

- Prisma keeps the application field names for course thumbnails, assessment times, teacher experience, submission marks, and career application dates. The compatibility migration renames the historical physical columns only where the production name is absent. If both names or neither name exist, it stops and rolls back for review.
- Assessment expiry and performance reporting use raw SQL and need the physical column names. The account endpoint now uses the existing specialization and college name columns for optional profile data. Gender remains in audit details. Firebase authentication and role checks are unchanged.
- The historical baseline stores student admission as a date, which discarded the time in the numbering integration test. The proposed migration widens a date column to the Prisma timestamp type, keeping each existing day at midnight UTC and leaving an existing timestamp-with-time-zone column alone. Review this conversion and any lock duration on the production restore.
- Confirm the seven column types, nullability, and defaults against the restore. Keep existing index definitions, foreign key actions, and NOT NULL constraints unless a specific failing workflow justifies a separate reviewed change. Questions and resources timestamps are left intact.
- A Materials request reads the scalar resources fields. A Career request also reads nested career applications. The mapped career date fixes the confirmed career column mismatch. An exact Resources P2022 diagnosis still needs the failing route, Prisma model and column metadata, and the resource catalog from that same database. A present column can also be hidden by using the wrong database or schema.
- The VPS schema file defines a Zoom CHECK that allows WAITING. The repair replaces only that exact named predicate, in one transaction, with the same allowed statuses except for the WAITING-to-WAITING_PUBLISH rename. It tests other status-only CHECK expressions and stops if they reject the new status or if a multi-column status check needs review. The historical migration drops all matching checks, so the gate requires that migration's postconditions to be verified separately instead of replaying it.
- The checked-in VPS schema snapshot corroborates the seven physical names and their compatible types. Its resources table includes all Prisma scalar fields, plus its existing updated timestamp. This strengthens the nested career-query hypothesis without establishing which column the production request actually failed on.
- Migration history must exist before CI migration deploy. P3005 signals a nonempty database without a usable migration history. A GitHub run marked successful is insufficient evidence that this VPS database has the same history or schema.

## Read-only evidence to collect

Run [the catalog audit](../scripts/audit-production-schema.sql) using `psql -X -v ON_ERROR_STOP=1 -f scripts/audit-production-schema.sql` and the VPS team's protected connection configuration. Compare the service's actual PostgreSQL target with the migration and audit targets, including host, port, database and schema. Capture the catalog output and retry Materials and Career independently on the restore. Record only Prisma error code, model, column and request path. Keep passwords, tokens, user rows and backups out of review material.

## Historical migration verification

Use a temporary production restore and a separate reference database. Preserve original migration files and checksums. For each row, compare object definitions and data postconditions. An earlier result can be satisfied by a documented later equivalent, such as a column rename. Name equality alone is insufficient. Include effective runtime grants and inspect any differences before accepting equivalence.

| Migration | Evidence required before recording it as applied |
| --- | --- |
| `00000000000000_baseline` | Compare the baseline tables, keys, indexes and constraints to the restore. Reconcile every divergence, including later equivalent columns and constraints. The dump sets an empty search path. In a fresh disposable reference database apply the dump with psql first, verify execution, and then record that migration before running later migrations. |
| `202611120001_learning_workflows` | Verify student college field, career application columns and defaults including later applied-date mapping, status constraint, foreign keys, uniqueness, index and runtime grants. |
| `202611120002_zoom_recording_jobs` | Verify the link and recording tables, queue and class indexes, foreign keys, recording status rules, grants and later equivalent file-size and lease fields. |
| `202611140001_live_class_details` | Verify class metadata columns and defaults, and class-session runtime grants. |
| `202611240001_profile_image_url` | Verify that the mapped profile image URL field has the intended type and preserves previous image values. |
| `202611250002_vps_live_class_schema_repair` | Check class metadata, both Zoom tables, their indexes and permissions against its compatibility postconditions. |
| `20261125_00_employees_prerequisite` | Verify the employee prerequisite table and its identification and hierarchy columns. |
| `20261125_ess_permission_attendance` | Verify permission and attendance tables, keys, date uniqueness, indexes and runtime grants. |
| `20261125_fix_missing_columns` | Compare class-session additions and employee and leave table definitions, indexes and grants. |
| `20261125_leave_management` | Compare employee and leave fields, foreign keys, status constraints, indexes and runtime grants. |
| `202611260001_zoom_recordings_waiting_publish` | Verify installed CHECK definitions, observed statuses and absence of legacy WAITING rows after an approved conversion, the default and runtime grants. |
| `202611260002_zoom_recordings_column_mapping` | Verify the mapped lease and file-size columns and their existing values. Resolve ambiguity if both versions appear. |
| `202611260003_class_sessions_column_mapping` | Verify the mapped start and end fields, their types, nullability and time values. |
| `202611300001_organization_settings` | Verify the missing table is created by reviewed SQL, with JSONB value, key, timestamp and grants. |
| `202612020001_daily_logout_reports` | Verify the manual repair's columns, index definitions, per-employee/date uniqueness, employee cascade and DML grants. |
| `202612020002_daily_logout_reports_columns` | Verify all added fields and their defaults, plus index, foreign-key and grant postconditions. |

Record reviewed migrations individually with `npx prisma migrate resolve --applied <migration> --config prisma7.config.js` on the restore. If a postcondition is missing, apply reviewed corrective SQL on the restore first and recheck it. If the guarded compatibility SQL is needed during that preparation, run it in the restore and test its second execution. Leave the new migration pending for the gated deploy rehearsal. Missing evidence blocks production baselining. Never record a failed migration as applied solely to bypass an error.

## Verification completed locally

- All 147 unit tests, Prisma validation, Prisma Client generation, and the Next.js production build passed. The build emitted dynamic-rendering diagnostics for authenticated routes and exited successfully.
- On PostgreSQL 18, the full migration chain succeeded after the dump-format baseline was executed through psql and recorded. An empty UTF-8 reference database was used because the default Windows encoding rejected a historical migration's UTF-8 comment.
- On the repository VPS snapshot with synthetic records, the final SQL applied twice, converted a legacy Zoom recording, created settings, retained a resource timestamp, and verified runtime grants. The preflight rejected the snapshot's missing Prisma history.
- Against a synthetic backup and separate restore, the preflight applied the pending repair and verified preserved row counts. The database service, academic numbering, and learning workflow integration scripts passed. A production restore and authenticated browser flows remain unverified.

## Restore rehearsal and approved deployment

1. Export a fresh custom-format backup with the migration owner, verify it with `pg_restore --list`, restore it with `--exit-on-error` into a new database, and verify row counts, representative values, ownership and effective runtime grants. Keep the backup secured on the VPS.
2. Rehearse evidence collection, the individually approved baseline decisions and the exact compatibility migration against the restore. Record schema and row counts before and after. Review expected Zoom status transitions separately. Check representative timestamps and mappings before accepting rollback compatibility.
3. Start the repaired application against the restore as the limited runtime role using isolated test authentication and test storage. Exercise Admin, Teacher and Student login and user management, courses and batches, assessments and assignments, projects and submissions, learning resources, attendance and certificates, career applications, Zoom classes and recordings, employees, leave, organization settings and Sales and Marketing report submission and Admin listing. Test optional teacher expertise and student college input. Keep external integrations isolated from production accounts and storage during the rehearsal.
4. After explicit approval, temporarily pause application writes for consistent backup and count verification. Run the approved baseline steps against the exact production database, then run the GitHub production workflow. The predeploy script verifies role separation and gates deployment on backup, restore, migration success and schema checks. Verify the release revision deployed on the VPS, the NSSM service status, the local health endpoint and authenticated read-only production checks.
5. Keep the previous release and backup. Prefer application rollback only after checking that the prior client can run against the repaired physical column names. Do not restore over production. If schema compatibility fails, hold writes and rehearse moving service to a separately restored database or applying a forward corrective migration. Reconcile writes since backup before any connection switch. VPS release rollback tooling and the service switch must be exercised on a restore before production approval.
