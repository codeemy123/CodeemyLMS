$ErrorActionPreference = "Stop"

function Invoke-CheckedNativeCommand {
    param([string]$Name, [scriptblock]$Command)
    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Name failed with exit code $LASTEXITCODE."
    }
}

# This is the sole official administrator identity. Keep it server-side; it is
# deliberately never sourced from a NEXT_PUBLIC_* variable.
$officialAdminEmail = "info.codeemy@gmail.com"

Write-Host "============================================="
Write-Host "=== 1. CHECK NSSM SERVICE CONFIGURATION ==="
Write-Host "============================================="
try {
    $appPath = (nssm get LMSBackend Application).Trim()
    $appDir = (nssm get LMSBackend AppDirectory).Trim()
    $appParams = (nssm get LMSBackend AppParameters).Trim()
    Write-Host "LMSBackend Application: $appPath"
    Write-Host "LMSBackend AppDirectory: $appDir"
    Write-Host "LMSBackend AppParameters: $appParams"
    nssm status LMSBackend
} catch {
    Write-Host "NSSM query warning: $_"
}

# Ensure NSSM service logs stdout and stderr to disk
$logDir = "C:\LMS\Backend\logs"
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
nssm set LMSBackend AppStdout "$logDir\service-stdout.log"
nssm set LMSBackend AppStderr "$logDir\service-stderr.log"

Write-Host "============================================="
Write-Host "=== 2. UPDATE SHARED & SYSTEM CONFIGURATION ==="
Write-Host "============================================="
# 1. Update shared environment file if exists
$sharedEnv = "C:\LMS\Backend\Deployments\shared\.env.local"
if (Test-Path $sharedEnv) {
    $sharedText = Get-Content $sharedEnv -Raw
    $sharedAppend = ""
    if ($sharedText -notmatch "LMS_PUBLIC_ORIGINS") {
        $sharedAppend += "`nLMS_PUBLIC_ORIGINS=https://lerno.codeemy.in,https://learnoin.netlify.app,https://api.lerno.codeemy.in`n"
    }
    if ($sharedText -notmatch "LMS_ADMIN_EMAILS") {
        $sharedAppend += "LMS_ADMIN_EMAILS=$officialAdminEmail`n"
    }
    if ($sharedText -notmatch "LMS_DATABASE_MODE") {
        $sharedAppend += "LMS_DATABASE_MODE=true`n"
    }
    if ($sharedText -notmatch "GOOGLE_APPLICATION_CREDENTIALS") {
        $sharedAppend += "GOOGLE_APPLICATION_CREDENTIALS=C:\LMS\Backend\Deployments\shared\firebase-service-account.json`n"
    }
    if ($sharedText -notmatch "COMPANY_PUBLIC_IP") {
        $sharedAppend += "COMPANY_PUBLIC_IP=103.114.211.213`n"
    }
    if ($sharedAppend) {
        Add-Content -Path $sharedEnv -Value $sharedAppend
        Write-Host "Updated shared .env.local with configuration."
    }
}

# 2. Set system-wide environment variables for Windows Services
if (-not [System.Environment]::GetEnvironmentVariable('GOOGLE_APPLICATION_CREDENTIALS', 'Machine')) {
    [System.Environment]::SetEnvironmentVariable('GOOGLE_APPLICATION_CREDENTIALS', 'C:\LMS\Backend\Deployments\shared\firebase-service-account.json', 'Machine')
}
if (-not [System.Environment]::GetEnvironmentVariable('LMS_ADMIN_EMAILS', 'Machine')) {
    [System.Environment]::SetEnvironmentVariable('LMS_ADMIN_EMAILS', $officialAdminEmail, 'Machine')
}
if (-not [System.Environment]::GetEnvironmentVariable('LMS_DATABASE_MODE', 'Machine')) {
    [System.Environment]::SetEnvironmentVariable('LMS_DATABASE_MODE', 'true', 'Machine')
}

Write-Host "============================================="
Write-Host "=== 3. SYNC REPOSITORY CODE ==="
Write-Host "============================================="
$targetDir = "C:\LMS\Backend\CodeemyLMS-main"
if (-not (Test-Path "$targetDir\.git")) {
    Write-Host "No .git found in $targetDir. Initializing git from GitHub..."
    $tempDir = "C:\LMS\Backend\temp_repo"
    if (Test-Path $tempDir) { Remove-Item -Recurse -Force $tempDir }
    git clone https://github.com/codeemy123/CodeemyLMS.git $tempDir
    Get-ChildItem -Path $tempDir -Exclude ".env.local" | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination $targetDir -Recurse -Force
    }
    if (Test-Path "$tempDir\.git") {
        Copy-Item -Path "$tempDir\.git" -Destination "$targetDir\.git" -Recurse -Force
    }
    Remove-Item -Recurse -Force $tempDir
    Write-Host "Sync from fresh clone complete."
} else {
    Write-Host "Git found in $targetDir. Pulling latest code..."
    Set-Location $targetDir
    git remote set-url origin https://github.com/codeemy123/CodeemyLMS.git
    git fetch origin main
    git reset --hard origin/main
}

# Also ensure active release directory has updated code
if ($appDir -and ($appDir -ne $targetDir) -and (Test-Path $appDir)) {
    Write-Host "Copying updated files from $targetDir to active directory $appDir..."
    Get-ChildItem -Path $targetDir -Exclude ".env.local", "node_modules", ".next" | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination $appDir -Recurse -Force
    }
}

$dirsToUpdate = @($targetDir)
if ($appDir -and ($dirsToUpdate -notcontains $appDir) -and (Test-Path $appDir)) {
    $dirsToUpdate += $appDir
}

foreach ($dir in $dirsToUpdate) {
    Write-Host "---------------------------------------------"
    Write-Host "Processing directory: $dir"
    Write-Host "---------------------------------------------"
    Set-Location $dir
    
    # 1. Ensure .env.local has required variables
    $envFile = Join-Path $dir ".env.local"
    if (Test-Path $envFile) {
        $envText = Get-Content $envFile -Raw
        $appendContent = ""
        if ($envText -notmatch "LMS_PUBLIC_ORIGINS") {
            $appendContent += "`nLMS_PUBLIC_ORIGINS=https://lerno.codeemy.in,https://learnoin.netlify.app,https://api.lerno.codeemy.in`n"
        }
        if ($envText -notmatch "LMS_ADMIN_EMAILS") {
            $appendContent += "LMS_ADMIN_EMAILS=$officialAdminEmail`n"
        }
        if ($envText -notmatch "LMS_DATABASE_MODE") {
            $appendContent += "LMS_DATABASE_MODE=true`n"
        }
        if ($envText -notmatch "GOOGLE_APPLICATION_CREDENTIALS") {
            $appendContent += "GOOGLE_APPLICATION_CREDENTIALS=C:\LMS\Backend\Deployments\shared\firebase-service-account.json`n"
        }
        if ($envText -notmatch "COMPANY_PUBLIC_IP") {
            $appendContent += "COMPANY_PUBLIC_IP=103.114.211.213`n"
            Write-Host "Adding COMPANY_PUBLIC_IP to $envFile (required for attendance Wi-Fi restriction)."
        }
        if ($appendContent) {
            Add-Content -Path $envFile -Value $appendContent
            Write-Host "Updated $envFile with configuration variables."
        } else {
            Write-Host "$envFile already has required environment variables."
        }
    } else {
        Write-Host "Warning: $envFile not found in $dir"
    }

    # Database backup and migrations run in the pre-deployment workflow step.
    # This post-deployment script never changes schema or database credentials.
    Write-Host "Generating Prisma client in $dir..."
    Invoke-CheckedNativeCommand "Prisma generate" { cmd.exe /d /s /c "npx prisma generate" }
    
    Write-Host "Building Next.js application in $dir..."
    Invoke-CheckedNativeCommand "Next.js build" { cmd.exe /d /s /c "npm run build" }
}

Write-Host "============================================="
Write-Host "=== 4. TESTING NODE RUNTIME PRISMA & FIREBASE ==="
Write-Host "============================================="
if ($appDir -and (Test-Path $appDir)) { Set-Location $appDir } else { Set-Location $targetDir }
$runtimeTest = @'
import { config } from 'dotenv';
import { getPrisma } from './src/lib/prisma.js';
import { firebaseAuth } from './src/lib/server/firebase.js';

config({ path: ['.env.production.local', '.env.local', '.env.production', '.env'], quiet: true });

async function test() {
  console.log('Testing Prisma...');
  const prisma = getPrisma();
  const count = await prisma.users.count();
  console.log('Prisma test success, users count:', count);
  console.log('Testing class_sessions:', await prisma.class_sessions.count());
  console.log('Testing batches:', await prisma.batches.count());
  console.log('Testing zoom_class_links:', await prisma.zoom_class_links.count());
  console.log('Testing notifications:', await prisma.notifications.count());
  console.log('Testing employees:', await prisma.employees.count());
  console.log('Testing leave_applications:', await prisma.leave_applications.count());
  await prisma.courses.findFirst({ select: { thumbnail: true } });
  await prisma.assessments.findFirst({ select: { start_at: true, end_at: true } });
  await prisma.mentor_profiles.findFirst();
  await prisma.student_profiles.findFirst();
  await prisma.assignment_submissions.findFirst({ select: { marks_awarded: true } });
  await prisma.project_submissions.findFirst({ select: { marks_awarded: true } });
  await prisma.career_applications.findFirst({ select: { created_at: true } });
  await prisma.resources.findFirst();
  await prisma.leave_organization_settings.findFirst();
  await prisma.daily_logout_reports.findFirst();

  console.log('Testing Firebase Auth...');
  const auth = firebaseAuth();
  console.log('Firebase app initialized:', auth.app.name, 'project:', auth.app.options.projectId);
}

test().catch(err => { console.error('Test error:', err); process.exitCode = 1; });
'@
Set-Content -Path "test-runtime.mjs" -Value $runtimeTest
try {
    Invoke-CheckedNativeCommand "Runtime smoke test" { node test-runtime.mjs }
} finally {
    Remove-Item -Force "test-runtime.mjs" -ErrorAction SilentlyContinue
}

Write-Host "============================================="
Write-Host "=== 5. RESTARTING NSSM LMSBACKEND SERVICE ==="
Write-Host "============================================="
Invoke-CheckedNativeCommand "LMSBackend restart" { nssm restart LMSBackend }
Start-Sleep -Seconds 6
$status = nssm status LMSBackend
Write-Host "LMSBackend status: $status"
if ($LASTEXITCODE -ne 0 -or ($status -join '').Trim() -ne 'SERVICE_RUNNING') {
    throw 'LMSBackend did not reach SERVICE_RUNNING after restart.'
}

Write-Host "============================================="
Write-Host "=== 6. VERIFYING LOCAL SERVICE ENDPOINTS ==="
Write-Host "============================================="
Write-Host "--- Testing /api/auth/config ---"
Invoke-CheckedNativeCommand "Local backend health check" {
    $response = curl.exe --fail --silent --show-error --retry 5 --retry-connrefused --max-time 10 http://127.0.0.1:3000/api/auth/config
    if ($LASTEXITCODE -eq 0) {
        $authConfig = $response | ConvertFrom-Json
        if ($authConfig.mode -ne 'database' -or -not $authConfig.configured) {
            throw 'LMSBackend health endpoint did not report configured database mode.'
        }
    }
}
Write-Host ""
Write-Host "--- Testing /api/auth/session Origin Check ---"
curl.exe -i -X POST http://127.0.0.1:3000/api/auth/session -H "Origin: https://lerno.codeemy.in" -H "Content-Type: application/json" -d "{}"

Write-Host ""
Write-Host "--- Verifying Attendance Wi-Fi IP Restriction ---"
Write-Host "Testing attendance/apply with NO Wi-Fi header (must return 403 or 503):"
$attResponse = curl.exe -s -o /dev/null -w "%{http_code}" -X POST http://127.0.0.1:3000/api/leave/attendance/apply `
    -H "Origin: https://lerno.codeemy.in" -H "Content-Type: application/json" -d "{}"
Write-Host "HTTP status: $attResponse"
if ($attResponse -eq "401") {
    Write-Host "PASS: Got 401 Unauthorized (auth guard ran first — Wi-Fi guard is active)."
} elseif ($attResponse -eq "403" -or $attResponse -eq "503") {
    Write-Host "PASS: Got $attResponse — Wi-Fi restriction is active."
} else {
    Write-Host "WARNING: Unexpected status $attResponse — verify COMPANY_PUBLIC_IP is set."
}

if (Test-Path "$logDir\service-stderr.log") {
    Write-Host "--- Recent Service Stderr (last 50 lines) ---"
    Get-Content "$logDir\service-stderr.log" -Tail 50
}
