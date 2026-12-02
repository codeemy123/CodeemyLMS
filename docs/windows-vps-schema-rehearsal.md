# CodeEmy LMS schema rehearsal on the existing Windows VPS

Run these blocks in order. The test database must be named **codeemy_lms_repair_test**. The rollback copy must be named **codeemy_lms_repair_rollback**. The live database is **codeemy_lms** and is outside the target allowlist. Run the test app on loopback port **3100**. Keep the live NSSM service and its config untouched.

## 1. Transfer the exact candidate

From the development checkout in PowerShell, export tracked files and tracked edits, then explicitly include the new repair files. This works with the current uncommitted candidate and needs no push.

~~~powershell
$source = (Get-Location).Path
$bundle = Join-Path (Get-Location) 'codeemy-schema-review-bundle'
if (Test-Path $bundle) { throw 'Choose a new empty bundle folder.' }
New-Item -ItemType Directory -Path "$bundle\files" -Force | Out-Null
git archive --format=zip "--output=$bundle\source.zip" HEAD
if ($LASTEXITCODE) { throw 'git archive failed.' }
$previous = Read-Host 'Exact previously deployed Git revision, 40 hexadecimal characters'
if ($previous -cnotmatch '^[0-9a-f]{40}$') { throw 'Provide the verified prior release SHA.' }
git archive --format=zip "--output=$bundle\previous.zip" $previous
if ($LASTEXITCODE) { throw 'Previous release archive failed.' }
$previous | Set-Content "$bundle\previous-revision.txt"
git diff --binary "--output=$bundle\candidate.patch" HEAD --
if ($LASTEXITCODE) { throw 'git diff failed.' }
git rev-parse HEAD | Set-Content "$bundle\base-revision.txt"
$newFiles = @(
    'docs/production-database-repair.md',
    'docs/windows-vps-schema-rehearsal.md',
    'scripts/audit-production-schema.sql',
    'scripts/fingerprint-restored-schema-data.sql',
    'prisma/migrations/202612020003_production_schema_compatibility/migration.sql'
)
foreach ($file in $newFiles) {
    $target = Join-Path "$bundle\files" $file
    New-Item -ItemType Directory -Path (Split-Path $target) -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination $target
}
$archive = Join-Path $source 'codeemy-schema-review.zip'
Compress-Archive -Path "$bundle\*" -DestinationPath $archive
Get-FileHash -Algorithm SHA256 -LiteralPath $archive
~~~

Copy only the ZIP to the VPS using the team's existing RDP file transfer or SFTP. Compare its SHA-256 on arrival. Keep the production dump on the VPS in an access-controlled folder. Keep live environment files, Firebase credentials, PostgreSQL passwords, and production data outside the bundle.

On the VPS, choose an access-controlled rehearsal folder outside the running release. Example paths below can be changed together.

~~~powershell
$ErrorActionPreference = 'Stop'
$root = 'C:\LMS\SchemaRepairRehearsal'
$incoming = Join-Path $root 'incoming'
$app = Join-Path $root 'candidate'
$oldApp = Join-Path $root 'previous'
$evidence = Join-Path $root 'evidence'
if ((Test-Path $app) -or (Test-Path $oldApp)) { throw 'Use a fresh rehearsal folder.' }
New-Item -ItemType Directory -Path $evidence -Force | Out-Null
$archive = Join-Path $root 'codeemy-schema-review.zip'
Get-FileHash -Algorithm SHA256 -LiteralPath $archive
# Continue after the transfer hash matches.
Expand-Archive -LiteralPath $archive -DestinationPath $incoming
Expand-Archive -LiteralPath "$incoming\source.zip" -DestinationPath $app
Expand-Archive -LiteralPath "$incoming\previous.zip" -DestinationPath $oldApp
Set-Location $app
if ((Get-Item "$incoming\candidate.patch").Length -gt 0) {
    git apply --check "$incoming\candidate.patch"
    if ($LASTEXITCODE) { throw 'Candidate patch check failed.' }
    git apply "$incoming\candidate.patch"
    if ($LASTEXITCODE) { throw 'Candidate patch application failed.' }
}
Copy-Item -Path "$incoming\files\*" -Destination $app -Recurse -Force
npm.cmd ci --include=dev
if ($LASTEXITCODE) { throw 'Candidate dependency install failed.' }
~~~

Verify previous-revision.txt against the VPS release record before using that tree for rollback.

## 2. Validate the restore target and credentials

Open a dedicated rehearsal PowerShell session. If owner roles differ on the VPS, supply the approved role that owns the restored tables. These commands assume the existing PostgreSQL instance is reachable at loopback. Use the same limited runtime role for both isolated test databases and keep its password separate from the owner password.

~~~powershell
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$psql = Join-Path $pgBin 'psql.exe'
$pgRestore = Join-Path $pgBin 'pg_restore.exe'
$pgDump = Join-Path $pgBin 'pg_dump.exe'
$pgHost = '127.0.0.1'
$pgPort = 5432
$testDb = 'codeemy_lms_repair_test'
$rollbackDb = 'codeemy_lms_repair_rollback'
$owner = Read-Host 'Restore database owner role'
if ($owner -eq 'codeemy_app') { throw 'Use the approved separate owner role.' }
$ownerSecret = Read-Host 'Restore owner password' -AsSecureString
$runtimeSecret = Read-Host 'codeemy_app password' -AsSecureString

function Get-DbPassword([string]$Role, [securestring]$Secret) {
    [pscredential]::new($Role, $Secret).GetNetworkCredential().Password
}

function Set-RehearsalUrls([string]$Db) {
    if ($Db -notin @($testDb, $rollbackDb)) { throw "Unexpected database $Db" }
    $prefix = 'postgresql://'
    $target = '@{0}:{1}/{2}?schema=public' -f $pgHost, $pgPort, $Db
    $escapedOwner = [uri]::EscapeDataString($owner)
    $ownerPassword = [uri]::EscapeDataString((Get-DbPassword $owner $ownerSecret))
    $runtimePassword = [uri]::EscapeDataString((Get-DbPassword 'codeemy_app' $runtimeSecret))
    $env:MIGRATION_DATABASE_URL = "$prefix$($escapedOwner):$ownerPassword$target"
    $env:DATABASE_URL = "$($prefix)codeemy_app:$runtimePassword$target"
}

function Invoke-RehearsalPsql {
    param(
        [Parameter(Mandatory)][string]$Db,
        [ValidateSet('owner','runtime')][string]$Mode = 'owner',
        [Parameter(Mandatory)][string[]]$Arguments
    )
    if ($Db -notin @($testDb, $rollbackDb)) { throw "Unexpected database $Db" }
    $role = $owner
    $secret = $ownerSecret
    if ($Mode -eq 'runtime') { $role = 'codeemy_app'; $secret = $runtimeSecret }
    $env:PGPASSWORD = Get-DbPassword $role $secret
    try {
        $connection = @('-X','-w','-h',$pgHost,'-p',"$pgPort",'-U',$role,'-d',$Db,'-v','ON_ERROR_STOP=1')
        $actual = & $psql @connection -At -c "SELECT current_database() || '|' || current_user || '|' || current_schema()"
        if ($LASTEXITCODE -ne 0 -or $actual -ne "$Db|$role|public") {
            throw 'Database, role or schema does not match the rehearsal target.'
        }
        & $psql @connection @Arguments
        if ($LASTEXITCODE -ne 0) { throw "psql failed on $Db as $role." }
    } finally {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
}

Set-RehearsalUrls $testDb
Invoke-RehearsalPsql -Db $testDb -Arguments @('-c','SELECT current_database(), current_user, version();')
Invoke-RehearsalPsql -Db $testDb -Mode runtime -Arguments @('-c','SELECT current_database(), current_user, current_schema();')
~~~

Use a dedicated Windows shell or account and the explicit guarded URLs. The shared codeemy_app login may still be authorized on the live database, so a target check alone does not revoke that access. If the DBA requires database-level separation, use a second local PostgreSQL instance bound to another loopback port on the same VPS and point $pgPort to it. Keep the live instance's access rules unchanged.

## 3. Capture the before state and audit

Do this before starting the test app or writing to the restore. Keep the original dump for the rollback exercise.

~~~powershell
Set-Location $app
$auditSql = Join-Path $app 'scripts\audit-production-schema.sql'
$fingerprint = Join-Path $app 'scripts\fingerprint-restored-schema-data.sql'
$repairSql = Join-Path $app 'prisma\migrations\202612020003_production_schema_compatibility\migration.sql'
$originalDump = Read-Host 'Absolute path of the VPS backup used to create the test restore'
$originalHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $originalDump).Hash
$originalHash | Set-Content -Encoding ASCII "$evidence\original-backup.sha256"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-f',$auditSql) |
    Set-Content -Encoding UTF8 "$evidence\schema-before.txt"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-q','-At','-F','|','-f',$fingerprint) |
    Set-Content -Encoding UTF8 "$evidence\data-before.tsv"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-c',"SELECT status, count(*) FROM public.zoom_recordings GROUP BY status ORDER BY status;") |
    Set-Content -Encoding UTF8 "$evidence\zoom-before.txt"
~~~

The fingerprint captures every public application table's count and a SHA-256 digest of its row contents. It normalizes only the expected column renames, the approved legacy Zoom status conversion and the date-to-midnight-UTC conversion. Zoom status counts are checked separately. On very large tables the hash aggregation can be expensive. Run it with the restore idle and keep the output private.

## 4. Review and test the compatibility SQL

Review all column types and the Zoom CHECK definitions from schema-before.txt. The repair should stop on ambiguous column pairs, unexpected admission types or incompatible Zoom checks. Investigate those findings instead of bypassing the guard.

~~~powershell
$approved = Read-Host "Type TEST-REPAIR to apply reviewed SQL to $testDb"
if ($approved -cne 'TEST-REPAIR') { throw 'Stopped before SQL application.' }
Invoke-RehearsalPsql -Db $testDb -Arguments @('-f',$repairSql) |
    Tee-Object "$evidence\repair-first.txt"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-f',$repairSql) |
    Tee-Object "$evidence\repair-repeat.txt"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-f',$auditSql) |
    Set-Content -Encoding UTF8 "$evidence\schema-after.txt"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-q','-At','-F','|','-f',$fingerprint) |
    Set-Content -Encoding UTF8 "$evidence\data-after.tsv"
Invoke-RehearsalPsql -Db $testDb -Arguments @('-c',"SELECT status, count(*) FROM public.zoom_recordings GROUP BY status ORDER BY status;") |
    Set-Content -Encoding UTF8 "$evidence\zoom-after.txt"

$before = @(Get-Content "$evidence\data-before.tsv")
$after = @(Get-Content "$evidence\data-after.tsv")
$expectedEmpty = 'leave_organization_settings|0|e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
if ($before -notmatch '^leave_organization_settings\|') {
    $after = @($after | Where-Object { $_ -ne $expectedEmpty })
}
$changes = @(Compare-Object -ReferenceObject $before -DifferenceObject $after)
if ($changes.Count) {
    $changes | Format-Table -AutoSize
    throw 'Unexpected table, count or data digest difference.'
}
Get-Content "$evidence\zoom-before.txt","$evidence\zoom-after.txt"
~~~

Review the catalog difference. Confirm that index names and definitions, foreign key actions, NOT NULL constraints, defaults, and extra timestamp columns remain intact except for the approved changes. A mapped column rename may update the text of the existing constraint or index definition without dropping it.

~~~powershell
Compare-Object (Get-Content "$evidence\schema-before.txt") (Get-Content "$evidence\schema-after.txt") |
    Set-Content -Encoding UTF8 "$evidence\catalog-difference.txt"

$permissionSql = @'
SELECT t.table_name, p.privilege,
       has_table_privilege(current_user, format('public.%I', t.table_name), p.privilege) AS allowed
FROM unnest(ARRAY['users','mentor_profiles','student_profiles','audit_logs',
                  'leave_organization_settings','daily_logout_reports']) AS t(table_name)
CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p(privilege)
ORDER BY 1, 2;
SELECT has_schema_privilege(current_user, 'public','USAGE') AS can_use,
       has_schema_privilege(current_user, 'public','CREATE') AS can_create;
SELECT pg_get_expr(d.adbin, d.adrelid) AS zoom_status_default
FROM pg_attrdef d JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
WHERE d.adrelid = 'public.zoom_recordings'::regclass AND a.attname = 'status';
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE conrelid IN ('public.zoom_recordings'::regclass,
    'public.leave_organization_settings'::regclass, 'public.daily_logout_reports'::regclass)
ORDER BY conrelid, conname;
'@
Invoke-RehearsalPsql -Db $testDb -Mode runtime -Arguments @('-c',$permissionSql) |
    Tee-Object "$evidence\runtime-permissions.txt"
~~~

Review each runtime permission against the application operation that needs it. The settings and logout report tables require the four DML privileges listed above. The runtime role should have public USAGE and should lack public CREATE. Do not grant blanket DML just to remove a false result for an unused operation.

## 5. Investigate Resources P2022

Read the existing log as a file. This does not issue a production request or use a live database connection. Inspect matching entries in the VPS console and export only timestamps, request path, model and column. Older logs may contain only the model.

~~~powershell
$existingLog = 'C:\LMS\Backend\logs\service-stderr.log'
Select-String -LiteralPath $existingLog -Pattern 'P2022','ColumnNotFound','resources','career_applications' |
    Select-Object LineNumber, @{Name='MatchedText';Expression={($_.Matches.Value -join ', ')}} |
    Select-Object -Last 80
$metadata = @(
    '\bP2022\b',
    '\b(?:modelName|target|column)\s*:\s*[''"][A-Za-z_][A-Za-z0-9_.]*[''"]',
    '\bcolumn\s+(?:"?[A-Za-z_][A-Za-z0-9_]*"?\.)*"?[A-Za-z_][A-Za-z0-9_]*"?\s+does not exist',
    '/api/(?:career|workflows/materials)\b'
)
Select-String -LiteralPath $existingLog -Pattern $metadata -AllMatches |
    Select-Object LineNumber, @{Name='Metadata';Expression={($_.Matches.Value -join ' | ')}} |
    Select-Object -Last 100

$resourceProbe = @'
BEGIN READ ONLY;
SELECT id, course_id, title, description, file_url, resource_type, uploaded_by, created_at
FROM public.resources LIMIT 0;
SELECT id, resource_id, student_id, status, cover_note, feedback, applied_at, updated_at
FROM public.career_applications LIMIT 0;
ROLLBACK;
'@
Invoke-RehearsalPsql -Db $testDb -Mode runtime -Arguments @('-c',$resourceProbe)
~~~

Use the audit's missing_resources_column result to cross-check the direct Materials projection. Correlate route, time and error block before attributing a column to an incident. Reproduce Materials and Career separately in the isolated app and compare its P2022 model and column with the historical entry. A Career-only failure or a passed repaired query supports a hypothesis. If historical logs omit the exact column and the restore cannot reproduce the old error, record the production cause as unconfirmed.

## 6. Verify each historical migration and rehearse baselining

Use the individual evidence requirements in [the repair review](production-database-repair.md#historical-migration-verification). Open each SQL file and check every statement's postcondition in schema-after.txt, the permission output, and targeted read-only checks against the same restore. For a renamed object, document the evidence that the later object preserves the earlier data and meaning. For a data update, include a read-only postcondition query and its result. Store the 16 decisions individually. Review them with the VPS DBA before enabling the command loop.

~~~powershell
$historical = @(
    '00000000000000_baseline',
    '202611120001_learning_workflows',
    '202611120002_zoom_recording_jobs',
    '202611140001_live_class_details',
    '202611240001_profile_image_url',
    '20261125_00_employees_prerequisite',
    '20261125_ess_permission_attendance',
    '20261125_fix_missing_columns',
    '20261125_leave_management',
    '202611250002_vps_live_class_schema_repair',
    '202611260001_zoom_recordings_waiting_publish',
    '202611260002_zoom_recordings_column_mapping',
    '202611260003_class_sessions_column_mapping',
    '202611300001_organization_settings',
    '202612020001_daily_logout_reports',
    '202612020002_daily_logout_reports_columns'
)
$historical | ForEach-Object {
    $name = $_
    $file = Join-Path $app "prisma\migrations\$name\migration.sql"
    Get-FileHash -Algorithm SHA256 -LiteralPath $file
}
Invoke-RehearsalPsql -Db $testDb -Arguments @('-c',"SELECT to_regclass('public._prisma_migrations');")
~~~

Generate a separate catalog report per historical migration. These files are evidence for review. They do not mark or apply anything.

~~~powershell
$historyCatalogs = Join-Path $evidence 'history-catalogs'
New-Item -ItemType Directory -Path $historyCatalogs,(Join-Path $evidence 'history') -Force | Out-Null
$related = @{
    '202611120001_learning_workflows' = 'student_profiles,career_applications'
    '202611120002_zoom_recording_jobs' = 'class_sessions,zoom_class_links,zoom_recordings'
    '202611140001_live_class_details' = 'class_sessions'
    '202611240001_profile_image_url' = 'users'
    '20261125_00_employees_prerequisite' = 'employees'
    '20261125_ess_permission_attendance' = 'employees,permission_od_requests,employee_attendance'
    '20261125_fix_missing_columns' = 'class_sessions,employees,leave_applications'
    '20261125_leave_management' = 'employees,leave_applications'
    '202611250002_vps_live_class_schema_repair' = 'class_sessions,zoom_class_links,zoom_recordings'
    '202611260001_zoom_recordings_waiting_publish' = 'class_sessions,zoom_class_links,zoom_recordings'
    '202611260002_zoom_recordings_column_mapping' = 'zoom_recordings'
    '202611260003_class_sessions_column_mapping' = 'class_sessions'
    '202611300001_organization_settings' = 'leave_organization_settings'
    '202612020001_daily_logout_reports' = 'employees,daily_logout_reports'
    '202612020002_daily_logout_reports_columns' = 'employees,daily_logout_reports'
}
foreach ($migration in $historical) {
    $report = Join-Path $historyCatalogs "$migration.txt"
    $migrationFile = Join-Path $app "prisma\migrations\$migration\migration.sql"
    Get-FileHash -Algorithm SHA256 -LiteralPath $migrationFile | Format-List | Out-String |
        Set-Content -Encoding UTF8 $report
    if ($migration -eq '00000000000000_baseline') {
        Get-Content "$evidence\schema-after.txt" | Add-Content -Encoding UTF8 $report
        continue
    }
    $tables = (@($related[$migration].Split(',') | ForEach-Object { "'$_'" }) -join ',')
    $sql = @"
SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns WHERE table_schema='public' AND table_name IN ($tables)
ORDER BY table_name, ordinal_position;
SELECT t.relname, c.conname, c.convalidated, pg_get_constraintdef(c.oid)
FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
JOIN pg_namespace n ON n.oid=t.relnamespace
WHERE n.nspname='public' AND t.relname IN ($tables) ORDER BY 1,2;
SELECT tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname='public' AND tablename IN ($tables) ORDER BY 1,2;
SELECT t.relname, p.privilege,
       has_table_privilege('codeemy_app', t.oid, p.privilege) AS allowed
FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p(privilege)
WHERE n.nspname='public' AND t.relkind IN ('r','p') AND t.relname IN ($tables) ORDER BY 1,2;
"@
    Invoke-RehearsalPsql -Db $testDb -Arguments @('-c',$sql) |
        Add-Content -Encoding UTF8 $report
    if ($migration -eq '202611260001_zoom_recordings_waiting_publish') {
        Get-Content "$evidence\zoom-before.txt","$evidence\zoom-after.txt" |
            Add-Content -Encoding UTF8 $report
    }
}
~~~

For every migration, write a nonempty review note at evidence\history\<migration>.txt that names the reviewer, date, SQL checksum, matched constraints and permissions, and any equivalent or separately repaired effects. If history already exists, inspect it first. If a migration is unfinished or divergent, stop for a specific resolution review.

~~~powershell
Set-Location $app
Set-RehearsalUrls $testDb
if (([uri]$env:MIGRATION_DATABASE_URL).AbsolutePath -cne "/$testDb") {
    throw 'Prisma target changed.'
}
$installed = Invoke-RehearsalPsql -Db $testDb -Arguments @('-At','-c',"SELECT to_regclass('public._prisma_migrations') IS NOT NULL;")
if ($installed -eq 't') {
    Invoke-RehearsalPsql -Db $testDb -Arguments @('-c','SELECT migration_name, finished_at, rolled_back_at FROM public._prisma_migrations ORDER BY started_at;')
    throw 'History exists. Review it and use the individual command only for specifically approved pending records.'
}
$review = Read-Host "Type BASELINE-TEST after the 16 evidence notes have been approved"
if ($review -cne 'BASELINE-TEST') { throw 'Stopped before baselining.' }
foreach ($migration in $historical) {
    $note = Join-Path $evidence "history\$migration.txt"
    if (-not (Test-Path -LiteralPath $note) -or (Get-Item -LiteralPath $note).Length -eq 0) {
        throw "Review note missing for $migration."
    }
    $sqlPath = Join-Path $app "prisma\migrations\$migration\migration.sql"
    $sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $sqlPath).Hash
    if ((Get-Content -Raw -LiteralPath $note) -notmatch [regex]::Escape($sha)) {
        throw "Review note does not contain the current SQL checksum for $migration."
    }
}
foreach ($migration in $historical) {
    $note = Join-Path $evidence "history\$migration.txt"
    Get-Content -LiteralPath $note
    if ((Read-Host "Type the exact migration name to record it on $testDb") -cne $migration) {
        throw "Stopped before recording $migration."
    }
    Set-RehearsalUrls $testDb
    node node_modules/prisma/build/index.js migrate resolve --applied $migration --config prisma7.config.js
    if ($LASTEXITCODE) { throw "Prisma resolve failed for $migration." }
}
~~~

If the loop stops after recording some entries, inspect history and continue individually with the exact migration name approved in the evidence. Never replay the baseline dump on the restored production copy.

~~~powershell
# Only for a specific, approved pending historical migration.
$migration = Read-Host 'Exact reviewed pending migration name'
if ($migration -cnotin $historical) { throw 'Unknown historical migration.' }
$note = Join-Path $evidence "history\$migration.txt"
$sqlPath = Join-Path $app "prisma\migrations\$migration\migration.sql"
$sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $sqlPath).Hash
if ((Get-Content -Raw -LiteralPath $note) -notmatch [regex]::Escape($sha)) {
    throw "Review note does not contain the current SQL checksum for $migration."
}
Get-Content -LiteralPath $note
Set-RehearsalUrls $testDb
node node_modules/prisma/build/index.js migrate status --config prisma7.config.js
# A pending-migrations status is expected here. Review the output before proceeding.
if ((Read-Host "Type $migration to record this approved migration on $testDb") -cne $migration) {
    throw 'Stopped before recording this migration.'
}
node node_modules/prisma/build/index.js migrate resolve --applied $migration --config prisma7.config.js
if ($LASTEXITCODE) { throw 'Prisma resolve failed.' }
~~~

Keep the new compatibility migration pending so CI's predeployment gate can exercise it. Install test dependencies and run the same gate script on the rehearsal target.

~~~powershell
Set-Location $app
Set-RehearsalUrls $testDb
node node_modules/prisma/build/index.js validate --config prisma7.config.js
if ($LASTEXITCODE) { throw 'Prisma validation failed.' }
node node_modules/prisma/build/index.js generate --config prisma7.config.js
if ($LASTEXITCODE) { throw 'Prisma generation failed.' }
node --test tests/*.test.mjs
if ($LASTEXITCODE) { throw 'Unit tests failed.' }
node scripts/deploy-db-safety.mjs --backup-directory "$root\rehearsal-backups"
if ($LASTEXITCODE) { throw 'Backup, restore or migration preflight failed.' }
node node_modules/prisma/build/index.js migrate status --config prisma7.config.js
if ($LASTEXITCODE) { throw 'Unexpected migration status.' }
node node_modules/prisma/build/index.js migrate diff --config prisma7.config.js --from-config-datasource --to-schema prisma/schema.prisma --output "$evidence\prisma-drift.txt"
if ($LASTEXITCODE) { throw 'Read-only Prisma drift comparison failed.' }
Invoke-RehearsalPsql -Db $testDb -Arguments @('-q','-At','-F','|','-f',$fingerprint) |
    Set-Content -Encoding UTF8 "$evidence\data-after-gate.tsv"
$gateDifference = @(Compare-Object (Get-Content "$evidence\data-after.tsv") (Get-Content "$evidence\data-after-gate.tsv"))
if ($gateDifference.Count) { $gateDifference; throw 'Migration gate changed existing data.' }
~~~

The gate uses a short-lived restore-verification database on the same PostgreSQL instance and removes that temporary database after the check. The owner needs the privileges required by the existing gate. Save the gate output and compare fingerprints again before starting application tests. Classify every item in prisma-drift.txt. The catalog audit covers checks and other database details that Prisma diff may omit. Review intentional index naming, constraint and extra-column differences against schema-after.txt.

## 7. Run integration and application checks

Use an isolated test Firebase project and identities already approved for testing. The repo browser login flow is not wired to an Auth Emulator automatically. If approved test Firebase and credentials are unavailable, report authenticated checks as blocked. The upload endpoint requires R2. Leave storage unconfigured for database-only tests and mark upload checks blocked unless an approved test-only R2 bucket and scoped credentials are already available. Keep live credentials and production background workers out of the test process. Use synthetic fixture URLs and accounts when restored records reference live resources.

~~~powershell
Set-Location $app
Set-RehearsalUrls $testDb
Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
if (Get-ChildItem -Force -File -Filter '.env*' | Where-Object Name -ne '.env.example') {
    throw 'Unexpected environment file in the rehearsal checkout.'
}
foreach ($check in @('check-db-services','verify-academic-numbering','verify-learning-workflows')) {
    node "scripts/$check.mjs"
    if ($LASTEXITCODE) { throw "Integration check failed: $check" }
}

$clean = @('FIREBASE_SERVICE_ACCOUNT_JSON','FIREBASE_AUTH_EMULATOR_HOST','RESEND_API_KEY',
    'ZOOM_WEBHOOK_SECRET','ZOOM_ACCOUNT_ID','ZOOM_CLIENT_ID','ZOOM_CLIENT_SECRET',
    'CLOUDFLARE_R2_ACCOUNT_ID','CLOUDFLARE_R2_BUCKET_NAME','CLOUDFLARE_R2_ACCESS_KEY_ID',
    'CLOUDFLARE_R2_SECRET_ACCESS_KEY','CLOUDFLARE_R2_ENDPOINT')
foreach ($key in $clean) { Remove-Item "Env:$key" -ErrorAction SilentlyContinue }
$env:GOOGLE_APPLICATION_CREDENTIALS = Read-Host 'Absolute path to approved TEST Firebase service account file'
$env:FIREBASE_PROJECT_ID = Read-Host 'Approved TEST Firebase project ID'
$env:FIREBASE_WEB_API_KEY = Read-Host 'TEST Firebase web API key'
$env:FIREBASE_AUTH_DOMAIN = Read-Host 'TEST Firebase auth domain'
$env:LMS_ADMIN_EMAILS = Read-Host 'Approved TEST Admin email'
$testAccount = Get-Content -Raw -LiteralPath $env:GOOGLE_APPLICATION_CREDENTIALS | ConvertFrom-Json
if ($testAccount.project_id -ne $env:FIREBASE_PROJECT_ID -or
    (Read-Host 'Confirm this Firebase project is isolated by typing TEST-FIREBASE') -cne 'TEST-FIREBASE') {
    throw 'Firebase project verification failed.'
}
Remove-Variable testAccount
$env:LMS_DATABASE_MODE = 'true'
$env:LMS_PUBLIC_ORIGINS = 'http://127.0.0.1:3100'
$env:NEXT_PUBLIC_APP_URL = $env:LMS_PUBLIC_ORIGINS
$env:NEXT_PUBLIC_API_URL = $env:LMS_PUBLIC_ORIGINS
$env:LMS_BACKEND_ORIGIN = $env:LMS_PUBLIC_ORIGINS
if (Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Rehearsal port is already occupied.'
}
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed.' }
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
~~~

In a second PowerShell window, check that the loopback process reports configured database mode without printing the Firebase configuration.

~~~powershell
$health = Invoke-RestMethod -Uri 'http://127.0.0.1:3100/api/auth/config' -TimeoutSec 15
if ($health.mode -ne 'database' -or -not $health.configured) { throw 'Rehearsal application configuration is incomplete.' }
Write-Output 'PASS rehearsal application configuration'
~~~

Use a browser on the VPS or an existing authorized tunnel. Save pass/fail and observation for every row. Confirm the backend used the rehearsal DB for each write. Run authenticated checks with the test identities only.

| Module | Test and expected result |
| --- | --- |
| Admin, Teacher and Student login | Sign in with each test identity and verify the right dashboard and cross-role access denial. |
| User creation and management | Create all three roles, update and disable a test account, and verify matching DB/audit entries. Exercise optional Teacher expertise and Student college through the account API or an approved test harness if the UI omits them. |
| Courses and batches | Create an isolated course with a thumbnail and a batch, assign a teacher and student, then reload. |
| Assessments and assignments | Schedule a test assessment, submit an attempt, grade a test assignment and verify timestamps and marks after reload. |
| Projects and submissions | Submit and grade a test project. Verify the score and mentor performance summary. |
| Learning resources | Load Materials, create a test resource, reload it and verify access scoping. Capture any P2022 metadata. |
| Attendance and certificates | Record test LMS attendance and issue and revoke a certificate. Verify Student visibility and Admin state. |
| Career applications | Open Career, apply and review. Confirm the stored application date, status and resource relation. |
| Zoom classes and recordings | Use synthetic meeting and recording fixtures. Verify scheduled times, list and publish transitions. Keep external Zoom calls disabled unless the team has an isolated test integration. |
| Employees and leave | Create test employees, submit a leave request and verify the expected reviewer workflow. |
| Organization settings | Modify and reload a test setting. Test attendance IP policy with a restore-only setting if required. |
| Daily logout reports | Submit from separate Sales and Marketing test employees. Verify both reports in Admin after refresh and verify unauthorized users cannot view other employees' records. |

## 8. Rehearse rollback on the same VPS

Stop the test app with Ctrl+C in its console. Restore the original backup into the precreated empty rollback database. The DBA can create that database through the existing admin console. Verify the archive hash and retain the patched test database for comparison. Use the original backup format accepted by pg_restore.

~~~powershell
$originalDump = Read-Host 'Absolute path to the original backup on the VPS'
$expectedHash = (Get-Content -Raw "$evidence\original-backup.sha256").Trim()
if ((Get-FileHash -LiteralPath $originalDump -Algorithm SHA256).Hash -cne $expectedHash) {
    throw 'Backup hash does not match the archive recorded before the rehearsal.'
}
Invoke-RehearsalPsql -Db $rollbackDb -Arguments @('-c','SELECT current_database();')
$tableCount = Invoke-RehearsalPsql -Db $rollbackDb -Arguments @('-At','-c',"SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';")
if ($tableCount -ne '0') { throw 'Rollback target must be empty.' }
$env:PGPASSWORD = Get-DbPassword $owner $ownerSecret
try {
    & $pgRestore --list $originalDump | Set-Content -Encoding UTF8 "$evidence\original-archive-list.txt"
    if ($LASTEXITCODE) { throw 'Archive inspection failed.' }
    & $pgRestore -w -h $pgHost -p $pgPort -U $owner -d $rollbackDb --exit-on-error $originalDump
    if ($LASTEXITCODE) { throw 'Rollback restore failed.' }
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
Invoke-RehearsalPsql -Db $rollbackDb -Arguments @('-q','-At','-F','|','-f',$fingerprint) |
    Set-Content -Encoding UTF8 "$evidence\data-rollback.tsv"
$rollbackDiff = @(Compare-Object (Get-Content "$evidence\data-before.tsv") (Get-Content "$evidence\data-rollback.tsv"))
if ($rollbackDiff.Count) { $rollbackDiff; throw 'Rollback data differs from the original restore.' }
Invoke-RehearsalPsql -Db $rollbackDb -Arguments @('-f',$auditSql) |
    Set-Content -Encoding UTF8 "$evidence\schema-rollback.txt"
Invoke-RehearsalPsql -Db $rollbackDb -Arguments @('-c',"SELECT status, count(*) FROM public.zoom_recordings GROUP BY status ORDER BY status;") |
    Set-Content -Encoding UTF8 "$evidence\zoom-rollback.txt"
if (Compare-Object (Get-Content "$evidence\zoom-before.txt") (Get-Content "$evidence\zoom-rollback.txt")) {
    throw 'Rollback Zoom statuses differ from the initial restore.'
}

Set-Location $oldApp
Set-RehearsalUrls $rollbackDb
Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
npm.cmd ci --include=dev
if ($LASTEXITCODE) { throw 'Rollback dependencies failed.' }
npm.cmd run build
if ($LASTEXITCODE) { throw 'Rollback build failed.' }
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
~~~

Compare schema-rollback.txt with schema-before.txt and account for the test database name. Repeat the login and core read tests against this old-code/old-schema pair, including Materials and Career separately to capture any preexisting P2022. Then stop the old app with Ctrl+C and start the same old build against the repaired rehearsal database to test app-only rollback.

~~~powershell
Set-Location $oldApp
Set-RehearsalUrls $testDb
Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
Invoke-RehearsalPsql -Db $testDb -Mode runtime -Arguments @('-c','SELECT current_database();')
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100
~~~

Use read-only browser steps for this second comparison. If the previous build fails against the repaired schema, do not approve app-only rollback. Record preexisting failures separately and measure restore and restart time. Keep the live NSSM service untouched during the rehearsal.

## 9. Production CI/CD handoff for approval

Submit the before/after catalogs, fingerprints, Zoom counts, runtime permission report, all 16 baseline decisions, authenticated module matrix, exact Resources finding or unresolved evidence, and rollback timing and result. Keep dumps and credentials on the VPS. If approved later, schedule a write freeze, take a fresh backup, recheck the exact live database and reviewed evidence, and have the VPS DBA execute only the approved baselining steps. Then merge the reviewed revision through the existing protected GitHub Actions workflow. Verify that the migration gate, NSSM restart, health checks, and authenticated production smoke checks pass. Preserve the previous release and the recovery point.

Do not run a production command from this runbook. The exact production release-switch and rollback scripts are maintained on the VPS. Have the VPS team attach their reviewed procedure and verify its commands against the isolated rehearsal before approving deployment. If rollback needs a separate database restore, reconcile writes made after the recovery point before a live switch.
