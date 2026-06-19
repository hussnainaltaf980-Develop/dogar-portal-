#!/usr/bin/env bash
set -euo pipefail

# Script: scripts/setup_deploy.sh
# Purpose: Help set GitHub secrets and trigger the auto-deploy workflow.
# Usage: Run this locally where you are authenticated with GitHub CLI (gh).

REPO="hussnainaltaf980-Develop/dogar-portal-"
WORKFLOW_FILE="deploy.yml"

echo "== Dogar Portal — Deploy helper =="

# Check dependencies
if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install from https://cli.github.com/"
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is required to generate the SECRET_KEY."
  exit 1
fi

# Ensure gh is authenticated
if ! gh auth status --show-token >/dev/null 2>&1; then
  echo "Please login with: gh auth login"
  exit 1
fi

# Generate SECRET_KEY
SECRET_KEY=$(python3 - <<'PY'
import secrets
print(secrets.token_hex(32))
PY
)

echo "Generated SECRET_KEY: $SECRET_KEY"

read -p "Do you want to set this SECRET_KEY as a GitHub repository secret? (y/n) "> /dev/tty
if [[ "$REPLY" =~ ^[Yy]$ ]]; then
  printf '%s' "$SECRET_KEY" | gh secret set SECRET_KEY --repo "$REPO"
  echo "-> SECRET_KEY set as repo secret"
else
  echo "Skipped setting SECRET_KEY. You can set it manually later."
fi

# Prompt for Render API Key
read -p "Enter your Render API key (press Enter to skip): " RENDER_API_KEY
if [ -n "$RENDER_API_KEY" ]; then
  printf '%s' "$RENDER_API_KEY" | gh secret set RENDER_API_KEY --repo "$REPO"
  echo "-> RENDER_API_KEY set as repo secret"
else
  echo "Skipping Render API key. You can set RENDER_API_KEY later in repo secrets."
fi

# Prompt for Render Service ID
read -p "Enter your Render Service ID (press Enter to skip): " RENDER_SERVICE_ID
if [ -n "$RENDER_SERVICE_ID" ]; then
  printf '%s' "$RENDER_SERVICE_ID" | gh secret set RENDER_SERVICE_ID --repo "$REPO"
  echo "-> RENDER_SERVICE_ID set as repo secret"
else
  echo "Skipping Render Service ID. You can set RENDER_SERVICE_ID later in repo secrets."
fi

# Optional: set DEFAULT_ADMIN_EMAIL and DEFAULT_ADMIN_PASSWORD
read -p "Set DEFAULT_ADMIN_EMAIL (press Enter to skip): " ADMIN_EMAIL
if [ -n "$ADMIN_EMAIL" ]; then
  printf '%s' "$ADMIN_EMAIL" | gh secret set DEFAULT_ADMIN_EMAIL --repo "$REPO"
  echo "-> DEFAULT_ADMIN_EMAIL set as repo secret"
fi

read -p "Set DEFAULT_ADMIN_PASSWORD (press Enter to skip): " -s ADMIN_PASS
echo
if [ -n "$ADMIN_PASS" ]; then
  printf '%s' "$ADMIN_PASS" | gh secret set DEFAULT_ADMIN_PASSWORD --repo "$REPO"
  echo "-> DEFAULT_ADMIN_PASSWORD set as repo secret"
fi

# Trigger the GitHub Actions workflow (workflow_dispatch)
read -p "Do you want to trigger the deploy workflow now? (y/n) " -n 1 -r
echo
if [[ "$REPLY" =~ ^[Yy]$ ]]; then
  echo "Triggering workflow: $WORKFLOW_FILE on ref main"
  gh workflow run "$WORKFLOW_FILE" --repo "$REPO" --ref main
  echo "Workflow dispatched. Check Actions tab in the repo for progress." 
else
  echo "You can trigger the workflow later from the Actions tab or by pushing a commit to main."
fi

echo "Done. If any secrets were skipped, set them in GitHub → Settings → Secrets → Actions." 
