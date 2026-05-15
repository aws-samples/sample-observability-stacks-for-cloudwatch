#!/bin/bash

# Interactive CLI Launcher
# Checks Node.js/CDK prerequisites and launches the interactive CLI

set -euo pipefail

# ── Color definitions ────────────────────────────────────────────────
CYAN='\033[1;36m'
GREEN='\033[1;32m'
RED='\033[1;31m'
YELLOW='\033[1;33m'
DIM='\033[2m'
BOLD='\033[1m'
RESET='\033[0m'

# ── Navigate to script directory ─────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Auto-trust mise config if mise is installed (prevents "config not trusted" errors)
if command -v mise &>/dev/null; then
    mise trust --quiet 2>/dev/null || true
fi

echo -e "${BOLD}${CYAN}Preflight & Prerequisites Check${RESET}"
echo ""

# ── Check for Node.js ≥ 22 ───────────────────────────────────────────
if ! command -v node &>/dev/null; then
    echo -e "${RED}✗ Node.js 22.x is required but was not found.${RESET}"
    echo ""
    echo -e "${YELLOW}  Install from https://nodejs.org/${RESET}"
    echo ""
    echo -e "${DIM}  Quick install alternatives:${RESET}"
    echo -e "${DIM}    macOS:   brew install node@22${RESET}"
    echo -e "${DIM}    nvm:     nvm install 22${RESET}"
    echo ""
    echo -e "${YELLOW}  Then re-run:${RESET}"
    echo -e "${DIM}    ./deploy.sh${RESET}"
    exit 1
fi

NODE_MAJOR=$(node -v | sed 's/v//' | cut -d. -f1)
if [[ "$NODE_MAJOR" -lt 22 ]]; then
    echo -e "${RED}✗ Node.js 22.x or later is required (found $(node -v)).${RESET}"
    echo ""
    echo -e "${YELLOW}  Upgrade from https://nodejs.org/${RESET}"
    echo ""
    echo -e "${DIM}  Quick install alternatives:${RESET}"
    echo -e "${DIM}    macOS:  brew upgrade node || brew install node@22${RESET}"
    echo -e "${DIM}    nvm:    nvm install 22 && nvm use 22${RESET}"
    echo ""
    echo -e "${YELLOW}  Then re-run:${RESET}"
    echo -e "${DIM}    ./deploy.sh${RESET}"
    exit 1
fi
echo -e "${GREEN}✓${RESET} Node.js $(node -v)"

# ── Check for npx ────────────────────────────────────────────────────
if ! command -v npx &>/dev/null; then
    echo -e "${RED}✗ npx is required but was not found.${RESET}"
    echo -e "${YELLOW}  npx ships with Node.js. Try reinstalling Node.js 22.x.${RESET}"
    exit 1
fi
echo -e "${GREEN}✓${RESET} npx available"

# ── Check for AWS CLI ────────────────────────────────────────────────
if ! command -v aws &>/dev/null; then
    echo -e "${RED}✗ AWS CLI is required but was not found.${RESET}"
    echo ""
    echo -e "${YELLOW}  Install from https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html${RESET}"
    echo ""
    echo -e "${DIM}  Quick install alternative:${RESET}"
    echo -e "${DIM}    macOS:   brew install awscli${RESET}"
    echo ""
    echo -e "${YELLOW}  Then re-run:${RESET}"
    echo -e "${DIM}    ./deploy.sh${RESET}"
    exit 1
fi
AWS_VER=$(aws --version 2>&1 | awk '{print $1}' | cut -d/ -f2)
MIN_AWS_CLI_VERSION="2.22.0"
version_ge() {
    local IFS=.
    local i a=($1) b=($2)
    for ((i = 0; i < ${#b[@]}; i++)); do
        if (( ${a[i]:-0} > ${b[i]:-0} )); then return 0; fi
        if (( ${a[i]:-0} < ${b[i]:-0} )); then return 1; fi
    done
    return 0
}
if ! version_ge "$AWS_VER" "$MIN_AWS_CLI_VERSION"; then
    echo -e "${RED}✗ AWS CLI $AWS_VER is below the minimum required version ($MIN_AWS_CLI_VERSION).${RESET}"
    echo ""
    echo -e "${YELLOW}  Update from https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html${RESET}"
    echo ""
    echo -e "${DIM}  Quick install alternative:${RESET}"
    echo -e "${DIM}    macOS:   brew upgrade awscli${RESET}"
    exit 1
fi
echo -e "${GREEN}✓${RESET} AWS CLI $AWS_VER"

# ── Check for AWS credentials ────────────────────────────────────────
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text 2>/dev/null) || {
    echo -e "${RED}✗ AWS credentials are not configured or have expired.${RESET}"
    echo ""
    echo -e "${YELLOW}  Set up credentials:${RESET}"
    echo -e "${DIM}    aws configure                          # long-term credentials${RESET}"
    echo -e "${DIM}    aws configure sso                      # SSO login${RESET}"
    echo -e "${DIM}    export AWS_PROFILE=your-profile-name   # use a named profile${RESET}"
    echo ""
    echo -e "${YELLOW}  Verify with:${RESET}"
    echo -e "${DIM}    aws sts get-caller-identity${RESET}"
    echo ""
    echo -e "${YELLOW}  Then re-run:${RESET}"
    echo -e "${DIM}    ./deploy.sh${RESET}"
    exit 1
}
echo -e "${GREEN}✓${RESET} AWS credentials configured (account: ${ACCOUNT_ID})"

echo ""

# ── Install npm dependencies if needed ───────────────────────────────
if [[ ! -d "node_modules" ]]; then
    echo -e "${CYAN}Installing CDK project dependencies...${RESET}"
    npm_output=$(npm install --loglevel=error 2>&1) || {
        echo -e "${RED}✗ Failed to install npm dependencies.${RESET}"
        echo "$npm_output"
        echo -e "${YELLOW}  Try manually: npm install${RESET}"
        exit 1
    }
    echo -e "${GREEN}✓ CDK dependencies installed${RESET}"
fi

# ── Launch the interactive CLI ───────────────────────────────────────
npx tsx cli/main.tsx "$@"
