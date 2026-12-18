#!/usr/bin/env bash
#
# Removes the app and its LaunchAgents. Your data is kept unless you pass
# --purge, because years of applications are hard to replace.
set -euo pipefail

APP_NAME="Total Submission"
LABEL="ie.totalsubmission.agent"
MENUBAR_LABEL="ie.totalsubmission.menubar"
UID_NUM="$(id -u)"

SUPPORT="$HOME/Library/Application Support/$APP_NAME"
AGENTS="$HOME/Library/LaunchAgents"

echo "→ Stopping agents"
launchctl bootout "gui/$UID_NUM/$MENUBAR_LABEL" 2>/dev/null || true
launchctl bootout "gui/$UID_NUM/$LABEL" 2>/dev/null || true
rm -f "$AGENTS/$LABEL.plist" "$AGENTS/$MENUBAR_LABEL.plist"

echo "→ Removing application files"
rm -rf "$SUPPORT/app" "$SUPPORT/bin"

if [ "${1:-}" = "--purge" ]; then
  echo "→ Purging data at $SUPPORT"
  rm -rf "$SUPPORT"
else
  echo "✓ Uninstalled. Data kept at: $SUPPORT/data"
  echo "  Re-run with --purge to delete it."
fi
