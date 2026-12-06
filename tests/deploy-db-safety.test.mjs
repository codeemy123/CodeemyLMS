import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseDatabaseUrl, validateDatabaseTargets } from '../scripts/deploy-db-safety.mjs';

const runtimeUrl = 'postgresql://codeemy_app:runtime-test@127.0.0.1:5432/codeemy_lms';
const migrationUrl = 'postgresql://postgres:migration-test@127.0.0.1:5432/codeemy_lms';
const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const preDeploy = readFileSync(new URL('../scripts/predeploy-db.ps1', import.meta.url), 'utf8');
const postDeploySync = readFileSync(new URL('../scripts/sync-vps.ps1', import.meta.url), 'utf8');
const prismaConfig = readFileSync(new URL('../prisma7.config.js', import.meta.url), 'utf8');
const recordingMigration = readFileSync(
  new URL('../prisma/migrations/202611260002_zoom_recordings_column_mapping/migration.sql', import.meta.url),
  'utf8',
);

test('deployment DB targets require app-only runtime and separate owner migration roles', () => {
  const targets = validateDatabaseTargets(runtimeUrl, migrationUrl);

  assert.equal(targets.runtime.username, 'codeemy_app');
  assert.equal(targets.migration.username, 'postgres');
  assert.equal(targets.runtime.database, targets.migration.database);
});

test('deployment DB targets reject runtime owner credentials', () => {
  assert.throws(
    () => validateDatabaseTargets(migrationUrl, migrationUrl),
    /DATABASE_URL must authenticate as codeemy_app/,
  );
});

test('deployment DB targets reject migration through the runtime role', () => {
  assert.throws(
    () => validateDatabaseTargets(runtimeUrl, runtimeUrl),
    /MIGRATION_DATABASE_URL must use a database-owner role/,
  );
});

test('deployment DB targets must point to the same database', () => {
  const otherDatabase = migrationUrl.replace('/codeemy_lms', '/another_database');
  assert.throws(
    () => validateDatabaseTargets(runtimeUrl, otherDatabase),
    /must target the same database/,
  );
});

test('deployment DB targets must use the public schema checked by preflight', () => {
  assert.doesNotThrow(() => validateDatabaseTargets(runtimeUrl, migrationUrl + '?schema=public'));
  assert.throws(
    () => validateDatabaseTargets(runtimeUrl, migrationUrl + '?schema=other'),
    /must use the public schema/,
  );
});

test('invalid URLs are rejected without echoing credential input', () => {
  const secret = 'do-not-echo-this';
  assert.throws(
    () => parseDatabaseUrl(`not-a-url-${secret}`, 'MIGRATION_DATABASE_URL'),
    (error) => error.message.includes('valid PostgreSQL URL') && !error.message.includes(secret),
  );
});

test('URL-encoded credentials are parsed without changing the configured target', () => {
  const parsed = parseDatabaseUrl(
    'postgresql://owner:p%40ss%3Aword@localhost:5432/codeemy_lms',
    'MIGRATION_DATABASE_URL',
  );

  assert.equal(parsed.password, 'p@ss:word');
  assert.equal(parsed.database, 'codeemy_lms');
});

test('Prisma CLI has no fallback to the runtime database URL', () => {
  assert.match(prismaConfig, /process\.env\.MIGRATION_DATABASE_URL/);
  assert.doesNotMatch(prismaConfig, /process\.env\.DATABASE_URL/);
});

test('production workflow gates release deployment on database backup and migration checks', () => {
  const safetyGate = workflow.indexOf('name: Back up, verify restore, and migrate before deployment');
  const deploy = workflow.indexOf('- name: Deploy production release');
  const sync = workflow.indexOf('- name: Sync latest code, build, and restart LMSBackend');

  assert.ok(safetyGate >= 0 && safetyGate < deploy && deploy < sync);
  assert.match(workflow, /secrets\.DATABASE_URL/);
  assert.match(workflow, /secrets\.MIGRATION_DATABASE_URL/);
  assert.match(preDeploy, /git worktree add --detach/);
  assert.doesNotMatch(preDeploy, /git reset --hard/);
  assert.match(workflow, /catch \{ Write-Error \$\_; exit 1 \}/);
  assert.ok(
    preDeploy.indexOf("SetEnvironmentVariable('DATABASE_URL'") >
      preDeploy.indexOf('node scripts/deploy-db-safety.mjs'),
  );
});

test('post-deployment verification is strictly read-only and never embeds DB credentials or runs migrations', () => {
  assert.doesNotMatch(postDeploySync, /postgresql:\/\/[^/\s]+:[^@\s]+@/i);
  assert.doesNotMatch(postDeploySync, /PGPASSWORD/);
  assert.doesNotMatch(postDeploySync, /prisma migrate deploy/);
  assert.doesNotMatch(postDeploySync, /SetEnvironmentVariable/);
  assert.doesNotMatch(postDeploySync, /Add-Content/);
  assert.doesNotMatch(postDeploySync, /nssm\s+(set|restart)/i);
  assert.doesNotMatch(postDeploySync, /\bgit\s+(clone|fetch|reset)\b/i);
  assert.doesNotMatch(postDeploySync, /npm run build|next build/);
  assert.doesNotMatch(postDeploySync, /\$proc\.Kill\(\$true\)/);
});

test('recording compatibility migration renames legacy columns without discarding data', () => {
  assert.match(recordingMigration, /RENAME COLUMN size_bytes TO file_size_bytes/);
  assert.match(recordingMigration, /RENAME COLUMN lease_until TO lease_expires_at/);
  assert.doesNotMatch(recordingMigration, /\b(DROP TABLE|DELETE FROM|TRUNCATE)\b/i);
});

test('post-deployment verification enforces isolated release checks, mandatory commit SHA, dotenv resolution, Prisma disconnect, locking, and rollback', () => {
  assert.match(postDeploySync, /BUILD_ID/);
  assert.match(postDeploySync, /EXPECTED_COMMIT_SHA/);
  assert.match(postDeploySync, /Mandatory commit verification failed/);
  assert.match(postDeploySync, /Deployed commit metadata .* is missing/);
  assert.match(postDeploySync, /createRequire\(path\.join\(cwd,\s*'package\.json'\)\)/);
  assert.match(postDeploySync, /\$disconnect/);
  assert.doesNotMatch(postDeploySync, /Wi-Fi guard is active/);
  assert.match(postDeploySync, /Global\\CodeemyLmsSyncVpsLock/);
  assert.match(postDeploySync, /taskkill\.exe/);
  assert.match(workflow, /timeout-minutes:\s*30/);
  assert.match(workflow, /timeout-minutes:\s*60/);
  assert.match(workflow, /EXPECTED_SHA:\s*\$\{\{\s*github\.sha\s*\}\}/);
  assert.match(workflow, /Rollback to previous release on verification failure/);
  assert.match(workflow, /concurrency:\s*\r?\n\s*group:\s*codeemy-lms-production/);
  assert.match(workflow, /cancel-in-progress:\s*false/);
});

test('sync-vps.ps1 passes PowerShell 5.1 AST parsing and Invoke-TimedCommand terminates hung processes', (t) => {
  if (process.platform !== 'win32') {
    t.skip('PowerShell behavioral test requires Windows.');
    return;
  }
  const syncPath = fileURLToPath(new URL('../scripts/sync-vps.ps1', import.meta.url));
  const astOutput = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `$t=$null;$e=$null;$null=[System.Management.Automation.Language.Parser]::ParseFile('${syncPath.replace(/'/g, "''")}',[ref]$t,[ref]$e); if($e.Count -gt 0){$e|Format-List; exit 1}; Write-Output 'AST_OK'`,
    ],
    { encoding: 'utf8' },
  );
  assert.match(astOutput, /AST_OK/);

  // Extract Invoke-TimedCommand and verify it completes fast commands and kills hung ones cleanly
  const fnMatch = postDeploySync.match(/function Invoke-TimedCommand\s*\{[\s\S]*?\r?\n\}/);
  assert.ok(fnMatch, 'Invoke-TimedCommand function should exist in sync-vps.ps1');
  const script = `
$ErrorActionPreference = 'Stop'
${fnMatch[0]}
Invoke-TimedCommand -Name 'fast-node' -FilePath 'node' -Arguments '-e "console.log(123)"' -TimeoutSeconds 5
try {
  Invoke-TimedCommand -Name 'hung-node' -FilePath 'node' -Arguments '-e "setTimeout(() => {}, 30000)"' -TimeoutSeconds 1
  Write-Output 'UNEXPECTED_SUCCESS'
  exit 1
} catch {
  if ($_.Exception.Message -match 'timed out after 1 seconds') {
    Write-Output 'TIMEOUT_HANDLED_OK'
  } else {
    Write-Output $_.Exception.Message
    exit 1
  }
}
`;
  const behaviorOutput = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', script],
    { encoding: 'utf8', timeout: 15000 },
  );
  assert.match(behaviorOutput, /123/);
  assert.match(behaviorOutput, /TIMEOUT_HANDLED_OK/);
});
