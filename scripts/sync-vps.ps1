Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Invoke-TimedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string]$Arguments,
        [int]$TimeoutSeconds = 60
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = $Arguments
    $psi.WorkingDirectory = (Get-Location).Path
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    [void]$proc.Start()

    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()

    if (-not $proc.WaitForExit($TimeoutSeconds * 1000)) {
        try {
            & taskkill.exe /PID $proc.Id /T /F 2>$null | Out-Null
        } catch {
            try { $proc.Kill() } catch {}
        }
        try { $proc.WaitForExit(5000) | Out-Null } catch {}
        throw "$Name timed out after $TimeoutSeconds seconds and its process tree was terminated."
    }

    [void]$stdoutTask.Wait(5000)
    [void]$stderrTask.Wait(5000)
    $stdout = if ($stdoutTask.IsCompleted) { $stdoutTask.GetAwaiter().GetResult() } else { "" }
    $stderr = if ($stderrTask.IsCompleted) { $stderrTask.GetAwaiter().GetResult() } else { "" }
    if ($stdout) { Write-Host $stdout.TrimEnd() }
    if ($stderr) { Write-Host $stderr.TrimEnd() }
    if ($proc.ExitCode -ne 0) {
        throw "$Name failed with exit code $($proc.ExitCode)."
    }
}

# Prevent overlapping post-deployment verification runs
$deployMutex = New-Object System.Threading.Mutex($false, "Global\CodeemyLmsSyncVpsLock")
$lockAcquired = $false
try {
    $lockAcquired = $deployMutex.WaitOne([TimeSpan]::FromSeconds(30))
} catch [System.Threading.AbandonedMutexException] {
    $lockAcquired = $true
}
if (-not $lockAcquired) {
    throw "Another post-deployment verification is already running; aborting to prevent overlapping runs."
}

try {
    Write-Host "============================================="
    Write-Host "=== 1. VERIFY NSSM SERVICE (READ-ONLY) ==="
    Write-Host "============================================="
    $appPath = (& nssm get LMSBackend Application | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw "Failed to query LMSBackend Application (exit $LASTEXITCODE)." }
    $appDir = (& nssm get LMSBackend AppDirectory | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw "Failed to query LMSBackend AppDirectory (exit $LASTEXITCODE)." }
    $appParams = (& nssm get LMSBackend AppParameters | Out-String).Trim()
    if ($LASTEXITCODE -ne 0) { throw "Failed to query LMSBackend AppParameters (exit $LASTEXITCODE)." }
    $serviceStatus = (& nssm status LMSBackend | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $serviceStatus -ne 'SERVICE_RUNNING') {
        throw "LMSBackend is not running (status: $serviceStatus, exit: $LASTEXITCODE)."
    }

    Write-Host "LMSBackend Application: $appPath"
    Write-Host "LMSBackend AppDirectory: $appDir"
    Write-Host "LMSBackend AppParameters: $appParams"
    Write-Host "LMSBackend Status: $serviceStatus"

    if (-not $appDir -or -not (Test-Path $appDir)) {
        throw "Active LMSBackend AppDirectory does not exist: $appDir"
    }

    Write-Host "============================================="
    Write-Host "=== 2. VERIFY ISOLATED RELEASE & COMMIT ==="
    Write-Host "============================================="
    Set-Location $appDir
    $buildIdPath = Join-Path $appDir ".next\BUILD_ID"
    if (-not (Test-Path $buildIdPath)) {
        throw "Active release build is missing ($buildIdPath). Refusing to modify or rebuild active release."
    }
    $buildId = (Get-Content $buildIdPath -Raw).Trim()
    Write-Host "Verified isolated production build BUILD_ID: $buildId"

    $expectedSha = if ($env:EXPECTED_COMMIT_SHA) { $env:EXPECTED_COMMIT_SHA.Trim() } else { "" }
    if ($expectedSha -notmatch '^[0-9a-fA-F]{40}$') {
        throw "EXPECTED_COMMIT_SHA is missing or invalid ('$expectedSha'). Mandatory commit verification failed."
    }

    $deployedSha = $null
    if (Test-Path (Join-Path $appDir ".git")) {
        $deployedSha = (& git -C $appDir rev-parse HEAD 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to read git HEAD commit in active release $appDir (exit $LASTEXITCODE)."
        }
    } else {
        foreach ($marker in @(".release-commit", "COMMIT_SHA", "REVISION")) {
            $markerPath = Join-Path $appDir $marker
            if (Test-Path $markerPath) {
                $deployedSha = (Get-Content $markerPath -Raw).Trim()
                break
            }
        }
    }

    if (-not $deployedSha) {
        throw "Deployed commit metadata (.git or commit marker) is missing in $appDir. Cannot verify release commit $expectedSha."
    }
    if ($deployedSha.ToLowerInvariant() -ne $expectedSha.ToLowerInvariant()) {
        throw "Deployed commit mismatch: expected $expectedSha, found $deployedSha in $appDir."
    }
    Write-Host "Verified deployed commit matches expected SHA: $deployedSha"

    Write-Host "============================================="
    Write-Host "=== 3. VERIFY ENV KEYS (READ-ONLY) ==="
    Write-Host "============================================="
    $envFile = Join-Path $appDir ".env.local"
    if (Test-Path $envFile) {
        $envText = Get-Content $envFile -Raw
        foreach ($key in @("LMS_PUBLIC_ORIGINS", "LMS_ADMIN_EMAILS", "LMS_DATABASE_MODE", "GOOGLE_APPLICATION_CREDENTIALS", "COMPANY_PUBLIC_IP")) {
            $present = $envText -match "(?m)^\s*$key="
            Write-Host "Env key $key present in release .env.local: $present"
        }
    } else {
        Write-Host "Warning: $envFile not found in active release."
    }

    Write-Host "============================================="
    Write-Host "=== 4. RUNTIME SMOKE TEST (PRISMA & FIREBASE) ==="
    Write-Host "============================================="
    $runtimeTest = @'
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const cwd = process.cwd();
const requireFromRelease = createRequire(path.join(cwd, 'package.json'));
const { config } = requireFromRelease('dotenv');
config({ path: ['.env.production.local', '.env.local', '.env.production', '.env'], quiet: true });

const { getPrisma } = await import(pathToFileURL(path.join(cwd, 'src/lib/prisma.js')).href);
const { firebaseAuth } = await import(pathToFileURL(path.join(cwd, 'src/lib/server/firebase.js')).href);

async function test() {
  let prisma;
  try {
    console.log('Testing Prisma...');
    prisma = getPrisma();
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
  } finally {
    if (prisma && typeof prisma.$disconnect === 'function') {
      await prisma.$disconnect().catch(() => {});
    }
  }
}

test().catch(err => { console.error('Test error:', err); process.exitCode = 1; });
'@
    $tempSmokePath = Join-Path ([System.IO.Path]::GetTempPath()) ("codeemy-smoke-" + [System.Guid]::NewGuid().ToString("N") + ".mjs")
    Set-Content -Path $tempSmokePath -Value $runtimeTest -Encoding UTF8
    try {
        Invoke-TimedCommand -Name "Runtime smoke test" -FilePath "node" -Arguments "`"$tempSmokePath`"" -TimeoutSeconds 60
    } finally {
        Remove-Item -Force $tempSmokePath -ErrorAction SilentlyContinue
    }

    Write-Host "============================================="
    Write-Host "=== 5. VERIFY LOCAL SERVICE ENDPOINTS ==="
    Write-Host "============================================="
    Write-Host "--- Testing /api/auth/config ---"
    $response = & curl.exe --fail --silent --show-error --retry 5 --retry-connrefused --max-time 10 http://127.0.0.1:3000/api/auth/config
    if ($LASTEXITCODE -ne 0) {
        throw "Local backend health check failed with exit code $LASTEXITCODE."
    }
    $authConfig = $response | ConvertFrom-Json
    if ($authConfig.mode -ne 'database' -or -not $authConfig.configured) {
        throw 'LMSBackend health endpoint did not report configured database mode.'
    }

    Write-Host "--- Testing /api/auth/session Origin Check ---"
    & curl.exe -sS -i --max-time 10 -X POST http://127.0.0.1:3000/api/auth/session -H "Origin: https://lerno.codeemy.in" -H "Content-Type: application/json" -d "{}"
    if ($LASTEXITCODE -ne 0) {
        throw "Local /api/auth/session check failed with exit code $LASTEXITCODE."
    }

    Write-Host "--- Checking /api/leave/attendance/apply Auth Guard ---"
    $attResponse = & curl.exe -s -o NUL -w "%{http_code}" --max-time 10 -X POST http://127.0.0.1:3000/api/leave/attendance/apply `
        -H "Origin: https://lerno.codeemy.in" -H "Content-Type: application/json" -d "{}"
    if ($LASTEXITCODE -ne 0) {
        throw "Local /api/leave/attendance/apply check failed with exit code $LASTEXITCODE."
    }
    Write-Host "HTTP status: $attResponse"
    if ($attResponse -ne "401" -and $attResponse -ne "403" -and $attResponse -ne "503") {
        throw "Unexpected status $attResponse from /api/leave/attendance/apply — expected 401, 403, or 503."
    }

    $logDir = "C:\LMS\Backend\logs"
    if (Test-Path "$logDir\service-stderr.log") {
        Write-Host "--- Recent Service Stderr (last 50 lines) ---"
        Get-Content "$logDir\service-stderr.log" -Tail 50
    }
} finally {
    if ($lockAcquired) {
        try { $deployMutex.ReleaseMutex() } catch {}
    }
    $deployMutex.Dispose()
}
