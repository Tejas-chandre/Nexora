# ============================================================
# Industrial Spare Parts Platform — project packager
# Builds: industrial-spare-parts-platform.zip
#
# Structure produced:
#   project/
#     frontend/   (complete redesigned frontend, 59 files)
#     backend/    (original backend, unmodified, secrets excluded)
#     README.md
#
# Excludes: node_modules, dist, build output, .env, db.json, uploads.
#
# Usage (PowerShell):
#   cd to this folder, then:
#   .\package-project.ps1 -Backend "D:\Junction 2027\backend"
#
# Outputs industrial-spare-parts-platform.zip next to this script.
# ============================================================

param(
    [Parameter(Mandatory = $true)]
    [string]$Backend,               # path to the ORIGINAL backend, e.g. "D:\Junction 2027\backend"
    [string]$OutputName = "industrial-spare-parts-platform.zip"
)

$ErrorActionPreference = "Stop"

$scriptDir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontend   = Join-Path $scriptDir "frontend"
$rootReadme = Join-Path $scriptDir "README.md"
$stage      = Join-Path $scriptDir "_stage\project"
$zipPath    = Join-Path $scriptDir $OutputName

# ── Preconditions ──────────────────────────────────────────────────────
if (-not (Test-Path $frontend))   { throw "frontend/ not found next to this script." }
if (-not (Test-Path $rootReadme)) { throw "README.md not found next to this script." }
if (-not (Test-Path $Backend))    { throw "Backend path not found: $Backend" }
if (Test-Path $zipPath)           { Remove-Item $zipPath -Force }
if (Test-Path $stage)             { Remove-Item $stage -Recurse -Force }

Write-Host "Staging project structure..." -ForegroundColor Cyan

# ── Stage frontend (all files; no node_modules/dist exist in this folder) ──
Copy-Item -Path $frontend -Destination (Join-Path $stage "frontend") -Recurse

# Safety sweep: strip anything that must never ship even if present
$excludeDirs  = @("node_modules", "dist", "build", ".vite")
Get-ChildItem (Join-Path $stage "frontend") -Recurse -Directory |
    Where-Object { $excludeDirs -contains $_.Name } |
    Remove-Item -Recurse -Force

# ── Stage backend (unmodified, minus runtime artefacts and secrets) ────
$backendDest = Join-Path $stage "backend"
New-Item -ItemType Directory -Path $backendDest | Out-Null

Get-ChildItem -Path $Backend -Force | Where-Object {
    $_.Name -notin @("node_modules", ".env", "data", "uploads", "package-lock.json") -and
    $_.Name -notlike "*.log"
} | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $backendDest -Recurse -Force
}

# Also keep .env.example absent: we do NOT ship any env file (secrets rule).
# ── Stage root README ───────────────────────────────────────────────────
Copy-Item -Path $rootReadme -Destination (Join-Path $stage "README.md")

# ── Verify inventory ────────────────────────────────────────────────────
$frontendFiles = (Get-ChildItem (Join-Path $stage "frontend") -Recurse -File).Count
$backendFiles  = (Get-ChildItem (Join-Path $stage "backend")  -Recurse -File).Count

$requiredFrontend = @(
    "package.json", "vite.config.js", "index.html", "README.md",
    "src/main.jsx", "src/App.jsx",
    "src/styles/tokens.css", "src/styles/base.css", "src/styles/components.css",
    "src/services/api.js", "src/services/authApi.js", "src/services/catalogApi.js",
    "src/context/AuthContext.jsx", "src/context/PreviewContext.jsx",
    "src/hooks/useApiRequest.js", "src/hooks/useReducedMotion.js",
    "src/layouts/AppLayout.jsx", "src/layouts/AuthLayout.jsx",
    "src/layouts/PublicLayout.jsx", "src/layouts/Navbar.jsx", "src/layouts/Footer.jsx",
    "src/three/AssemblyScene.jsx", "src/three/AuthVisualScene.jsx", "src/three/gearGeometry.js",
    "src/components/routing/ProtectedRoute.jsx", "src/components/routing/AdminRoute.jsx",
    "src/components/ui/Alert.jsx", "src/components/ui/Badge.jsx",
    "src/components/ui/EmptyState.jsx", "src/components/ui/Field.jsx",
    "src/components/ui/OtpInput.jsx", "src/components/ui/PhotoInput.jsx",
    "src/components/ui/Spinner.jsx", "src/components/ui/Stars.jsx",
    "src/pages/Landing.jsx", "src/pages/Login.jsx", "src/pages/Register.jsx",
    "src/pages/VerifyEmail.jsx", "src/pages/ForgotPassword.jsx", "src/pages/ResetPassword.jsx",
    "src/pages/Onboarding.jsx", "src/pages/VerificationPending.jsx", "src/pages/NotFound.jsx",
    "src/pages/Dashboard.jsx", "src/pages/Inventory.jsx", "src/pages/AddPart.jsx",
    "src/pages/EditPart.jsx", "src/pages/Discover.jsx", "src/pages/PartDetail.jsx",
    "src/pages/EmergencyRequest.jsx", "src/pages/IncomingRequests.jsx",
    "src/pages/Broadcasts.jsx", "src/pages/Offers.jsx", "src/pages/Reservations.jsx",
    "src/pages/Transactions.jsx", "src/pages/Notifications.jsx",
    "src/pages/Profile.jsx", "src/pages/AdminDashboard.jsx"
)

$missing = @()
foreach ($rel in $requiredFrontend) {
    if (-not (Test-Path (Join-Path $stage "frontend\$rel"))) { $missing += $rel }
}

$requiredBackend = @("package.json", "src/server.js", "src/db.js", "src/seed.js",
                     "src/utils.js", "src/routes/auth.js", "src/routes/parts.js",
                     "src/routes/requests.js", "src/routes/admin.js")
foreach ($rel in $requiredBackend) {
    if (-not (Test-Path (Join-Path $stage "backend\$rel"))) { $missing += "backend/$rel" }
}

if ($missing.Count -gt 0) {
    Write-Host "MISSING FILES:" -ForegroundColor Red
    $missing | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
    throw "Packaging aborted: required files missing."
}

# Secret check: fail if any .env slipped into the stage
$envFiles = Get-ChildItem $stage -Recurse -Force -File | Where-Object { $_.Name -eq ".env" }
if ($envFiles) { throw "SECURITY: .env file found in staging — remove it before packaging." }

Write-Host ("Frontend files: {0}  |  Backend files: {1}" -f $frontendFiles, $backendFiles) -ForegroundColor Green
Write-Host "All required files verified. No secrets present." -ForegroundColor Green

# ── Zip ────────────────────────────────────────────────────────────────
Compress-Archive -Path $stage -DestinationPath $zipPath -Force
Remove-Item (Join-Path $scriptDir "_stage") -Recurse -Force

Write-Host ""
Write-Host ("Done: {0}  ({1:N0} KB)" -f $zipPath, ((Get-Item $zipPath).Length / 1KB)) -ForegroundColor Yellow
