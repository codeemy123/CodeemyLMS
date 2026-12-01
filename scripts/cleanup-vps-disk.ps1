$ErrorActionPreference = "Continue"

function Show-DiskSpace {
    param([string]$Label)
    $drive = Get-PSDrive -Name C -ErrorAction SilentlyContinue
    if ($drive) {
        $usedGb = [math]::Round($drive.Used / 1GB, 2)
        $freeGb = [math]::Round($drive.Free / 1GB, 2)
        Write-Host "[$Label] Drive C: Used = ${usedGb} GB | Free = ${freeGb} GB"
        return $freeGb
    }
    return 0
}

function Remove-DirFast {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    Write-Host "Removing: $Path"
    cmd.exe /c "rmdir /s /q `"$Path`"" 2>$null
    if (Test-Path $Path) {
        Remove-Item -Path $Path -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Write-Host "============================================="
Write-Host "=== VPS PRE-DEPLOY DISK SPACE CLEANUP ==="
Write-Host "============================================="

$freeBefore = Show-DiskSpace "Before Cleanup"

# 1. Identify currently active release directory so we NEVER delete it
$protectedPaths = New-Object System.Collections.Generic.HashSet[string]([System.StringComparer]::OrdinalIgnoreCase)

try {
    $appDir = (nssm get LMSBackend AppDirectory 2>$null)
    if ($appDir) {
        $appDir = $appDir.Trim().TrimEnd('\')
        if ($appDir) {
            [void]$protectedPaths.Add($appDir)
            $item = Get-Item -LiteralPath $appDir -ErrorAction SilentlyContinue
            if ($item -and $item.Target) {
                foreach ($t in @($item.Target)) {
                    [void]$protectedPaths.Add(($t.TrimEnd('\')))
                }
            }
        }
    }
} catch {
    Write-Host "Note: Could not query NSSM AppDirectory: $_"
}

$currentLink = "C:\LMS\Backend\Deployments\current"
if (Test-Path $currentLink) {
    [void]$protectedPaths.Add($currentLink)
    $linkItem = Get-Item -LiteralPath $currentLink -ErrorAction SilentlyContinue
    if ($linkItem -and $linkItem.Target) {
        foreach ($t in @($linkItem.Target)) {
            [void]$protectedPaths.Add(($t.TrimEnd('\')))
        }
    }
}

Write-Host "Protected active paths:"
foreach ($p in $protectedPaths) {
    Write-Host "  - $p"
}

# 2. Clean old/failed release folders in C:\LMS\Backend\Deployments\releases
$releasesRoot = "C:\LMS\Backend\Deployments\releases"
if (Test-Path $releasesRoot) {
    $releaseDirs = Get-ChildItem -Path $releasesRoot -Directory | Sort-Object Name -Descending
    Write-Host "Found $($releaseDirs.Count) release folder(s) in $releasesRoot"

    $keptRollback = $false
    foreach ($dir in $releaseDirs) {
        $fullPath = $dir.FullName.TrimEnd('\')
        if ($protectedPaths.Contains($fullPath)) {
            Write-Host "Keeping active release: $($dir.Name)"
            continue
        }

        # Keep at most 1 most recent valid release as rollback if disk has >= 3 GB free
        $isValidRelease = (Test-Path (Join-Path $fullPath "package.json")) -and (Test-Path (Join-Path $fullPath ".next"))
        $currentFree = (Get-PSDrive -Name C).Free / 1GB
        if ($isValidRelease -and (-not $keptRollback) -and ($currentFree -ge 3)) {
            Write-Host "Keeping 1 latest rollback release: $($dir.Name)"
            $keptRollback = $true
            continue
        }

        Remove-DirFast $fullPath
    }
}

# 3. Clean leftover temp_repo if any
Remove-DirFast "C:\LMS\Backend\temp_repo"

# 4. Clean .next/cache in CodeemyLMS-main (rebuilt on every deploy)
Remove-DirFast "C:\LMS\Backend\CodeemyLMS-main\.next\cache"

# 5. If still under 4 GB free, clean npm cache and old temp files
$freeMid = (Get-PSDrive -Name C).Free / 1GB
if ($freeMid -lt 4) {
    Write-Host "Free space ($([math]::Round($freeMid, 2)) GB) is under 4 GB, cleaning npm cache & temp files..."
    cmd.exe /c "npm cache clean --force" 2>$null
    if ($env:TEMP -and (Test-Path $env:TEMP)) {
        Get-ChildItem -Path $env:TEMP -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } |
            ForEach-Object {
                Remove-Item -Path $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
            }
    }
}

$freeAfter = Show-DiskSpace "After Cleanup"
if ($freeAfter -lt 0.5) {
    Write-Error "Critically low disk space remaining on C: (${freeAfter} GB). Free up space manually on the VPS."
    exit 1
}
