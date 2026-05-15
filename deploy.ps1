# Interactive CLI Launcher (Windows)
# Checks Node.js/CDK prerequisites and launches the interactive CLI

$ErrorActionPreference = "Stop"

# ── Navigate to script directory ─────────────────────────────────────
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# ── Helper: refresh PATH from registry (picks up new installs) ───────
function Refresh-Path {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath    = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path    = "$machinePath;$userPath"
}

# Auto-trust mise config if mise is installed
if (Get-Command mise -ErrorAction SilentlyContinue) {
    mise trust --quiet 2>$null
}

Write-Host ""
Write-Host "  Preflight & Prerequisites Check" -ForegroundColor Cyan
Write-Host ""

# ── Check for Node.js >= 22 ──────────────────────────────────────────
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "X Node.js 22.x is required but was not found." -ForegroundColor Red
    Write-Host ""
    Write-Host "  Install from https://nodejs.org/" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  Quick install alternatives:" -ForegroundColor DarkGray
    Write-Host "    winget install OpenJS.NodeJS.LTS" -ForegroundColor DarkGray
    Write-Host "    nvm install 22" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  After installing, close and reopen PowerShell, then re-run:" -ForegroundColor Yellow
    Write-Host "    .\deploy.ps1" -ForegroundColor DarkGray
    exit 1
}

$NodeMajor = [int]((node -v) -replace 'v(\d+)\..*', '$1')
if ($NodeMajor -lt 22) {
    $nodeVer = node -v
    Write-Host "X Node.js 22.x or later is required (found $nodeVer)." -ForegroundColor Red
    Write-Host ""
    Write-Host "  Upgrade from https://nodejs.org/" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  Quick install alternatives:" -ForegroundColor DarkGray
    Write-Host "    winget upgrade OpenJS.NodeJS.LTS" -ForegroundColor DarkGray
    Write-Host "    nvm install 22 && nvm use 22" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  Then re-run:" -ForegroundColor Yellow
    Write-Host "    .\deploy.ps1" -ForegroundColor DarkGray
    exit 1
}
$nodeVer = node -v
Write-Host "  OK Node.js $nodeVer" -ForegroundColor Green

# ── Check for npx ────────────────────────────────────────────────────
if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
    Write-Host "X npx is required but was not found." -ForegroundColor Red
    Write-Host "  npx ships with Node.js. Try reinstalling Node.js 22.x." -ForegroundColor Yellow
    exit 1
}
Write-Host "  OK npx available" -ForegroundColor Green

# ── Check for AWS CLI ────────────────────────────────────────────────
# Refresh PATH first in case AWS CLI was just installed in this session
Refresh-Path

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
    Write-Host "X AWS CLI is required but was not found." -ForegroundColor Red
    Write-Host ""
    Write-Host "  Install from https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "  Quick install alternative:" -ForegroundColor DarkGray
    Write-Host "    winget install Amazon.AWSCLI" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  NOTE: After installing, close and reopen PowerShell so the" -ForegroundColor Magenta
    Write-Host "  PATH is updated, then re-run:" -ForegroundColor Magenta
    Write-Host "    .\deploy.ps1" -ForegroundColor DarkGray
    exit 1
}
$awsVer = (aws --version 2>&1) -replace 'aws-cli/(\S+).*', '$1'
$MIN_AWS_CLI_VERSION = "2.22.0"
$awsVerParts = $awsVer.Split('.')
$minVerParts = $MIN_AWS_CLI_VERSION.Split('.')
$awsVerOk = $true
for ($i = 0; $i -lt 3; $i++) {
    $cur = [int]$awsVerParts[$i]
    $min = [int]$minVerParts[$i]
    if ($cur -gt $min) { break }
    if ($cur -lt $min) { $awsVerOk = $false; break }
}
if (-not $awsVerOk) {
    Write-Host "X AWS CLI $awsVer is below the minimum required version ($MIN_AWS_CLI_VERSION)." -ForegroundColor Red
    Write-Host ""
    Write-Host "  Update with:" -ForegroundColor Yellow
    Write-Host "    winget upgrade Amazon.AWSCLI" -ForegroundColor DarkGray
    Write-Host "    Or: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html" -ForegroundColor DarkGray
    exit 1
}
Write-Host "  OK AWS CLI $awsVer" -ForegroundColor Green

# ── Check for AWS credentials ────────────────────────────────────────
$stsOutput = $null
try {
    $stsOutput = & aws sts get-caller-identity 2>$null
} catch {
    # Ignore — we check $stsOutput below
}

if (-not $stsOutput) {
    Write-Host "X AWS credentials are not configured or have expired." -ForegroundColor Red
    Write-Host ""
    Write-Host "  Set up credentials (pick one):" -ForegroundColor Yellow
    Write-Host "    aws login                              # browser-based login (easiest)" -ForegroundColor DarkGray
    Write-Host "    aws configure                          # long-term credentials" -ForegroundColor DarkGray
    Write-Host "    aws configure sso                      # SSO login" -ForegroundColor DarkGray
    Write-Host '    $env:AWS_PROFILE = "your-profile"      # use a named profile' -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  Verify with:" -ForegroundColor Yellow
    Write-Host "    aws sts get-caller-identity" -ForegroundColor DarkGray
    Write-Host ""
    Write-Host "  Then re-run:" -ForegroundColor Yellow
    Write-Host "    .\deploy.ps1" -ForegroundColor DarkGray
    exit 1
}
$accountId = ($stsOutput | ConvertFrom-Json).Account
Write-Host "  OK AWS credentials configured (account: $accountId)" -ForegroundColor Green

Write-Host ""

# ── Install npm dependencies if needed ───────────────────────────────
if (-not (Test-Path "node_modules")) {
    Write-Host "Installing CDK project dependencies..." -ForegroundColor Cyan
    # npm writes informational notices to stderr; scope ErrorActionPreference
    # to Continue for this call so PowerShell doesn't treat them as fatal
    $ErrorActionPreference = "Continue"
    $npmOutput = npm install --loglevel=error 2>&1
    $npmExit = $LASTEXITCODE
    $ErrorActionPreference = "Stop"
    if ($npmExit -ne 0) {
        Write-Host "X Failed to install npm dependencies." -ForegroundColor Red
        Write-Host ($npmOutput | Out-String) -ForegroundColor Red
        Write-Host "  Try manually: npm install" -ForegroundColor Yellow
        exit 1
    }
    Write-Host "  OK CDK dependencies installed" -ForegroundColor Green
}

# ── Launch the interactive CLI ───────────────────────────────────────
npx tsx cli/main.tsx @args
