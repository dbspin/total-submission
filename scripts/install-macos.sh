#!/usr/bin/env bash
#
# Installs Total Submission as a local app that starts at login:
#   - builds the production server and copies it to Application Support
#   - builds the menu-bar controller from launcher/MenuBar.swift
#   - registers two LaunchAgents (server + menu bar)
#
# Idempotent: safe to re-run after a `git pull` to update the app.
set -euo pipefail

APP_NAME="Total Submission"
LABEL="ie.totalsubmission.agent"
MENUBAR_LABEL="ie.totalsubmission.menubar"
PORT="${TOTAL_SUBMISSION_PORT:-4317}"
UID_NUM="$(id -u)"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SUPPORT="$HOME/Library/Application Support/$APP_NAME"
LOGS="$HOME/Library/Logs/TotalSubmission"
AGENTS="$HOME/Library/LaunchAgents"
NODE_BIN="$(command -v node || true)"

if [ -z "$NODE_BIN" ]; then
  echo "node not found on PATH. Install Node 20+ first." >&2
  exit 1
fi

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc not found. Install Xcode Command Line Tools: xcode-select --install" >&2
  exit 1
fi

echo "→ Building production server"
cd "$ROOT"
npm run build >/dev/null

echo "→ Installing to $SUPPORT"
mkdir -p "$SUPPORT/app" "$SUPPORT/data" "$SUPPORT/bin" "$LOGS" "$AGENTS"
rm -rf "$SUPPORT/app"
mkdir -p "$SUPPORT/app"

cp -R "$ROOT/.next/standalone/." "$SUPPORT/app/"
mkdir -p "$SUPPORT/app/.next"
cp -R "$ROOT/.next/static" "$SUPPORT/app/.next/static"
if [ -d "$ROOT/public" ]; then
  cp -R "$ROOT/public" "$SUPPORT/app/public"
fi

echo "→ Building menu-bar app"
swiftc -O -o "$SUPPORT/bin/TotalSubmissionMenuBar" "$ROOT/launcher/MenuBar.swift" -framework AppKit

write_agent() {
  local label="$1" plist="$2"
  launchctl bootout "gui/$UID_NUM/$label" 2>/dev/null || true

  # bootout is asynchronous: launchd can still hold the job for a moment, and
  # bootstrapping too early fails with a bare "Input/output error".
  for _ in 1 2 3 4 5; do
    if ! launchctl print "gui/$UID_NUM/$label" >/dev/null 2>&1; then break; fi
    sleep 1
  done

  cat > "$plist"

  local attempt
  for attempt in 1 2 3 4 5; do
    if launchctl bootstrap "gui/$UID_NUM" "$plist" 2>/dev/null; then
      return 0
    fi
    sleep 1
  done

  echo "Could not register $label — try again in a moment." >&2
  return 1
}

echo "→ Registering LaunchAgents"
write_agent "$LABEL" "$AGENTS/$LABEL.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$SUPPORT/app/server.js</string>
  </array>
  <key>WorkingDirectory</key><string>$SUPPORT/app</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>NODE_ENV</key><string>production</string>
    <key>PORT</key><string>$PORT</string>
    <key>HOSTNAME</key><string>127.0.0.1</string>
    <key>TOTAL_SUBMISSION_DATA_DIR</key><string>$SUPPORT/data</string>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOGS/server.log</string>
  <key>StandardErrorPath</key><string>$LOGS/server.err.log</string>
</dict>
</plist>
PLIST

write_agent "$MENUBAR_LABEL" "$AGENTS/$MENUBAR_LABEL.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$MENUBAR_LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$SUPPORT/bin/TotalSubmissionMenuBar</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>TOTAL_SUBMISSION_PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$LOGS/menubar.log</string>
</dict>
</plist>
PLIST

echo "→ Waiting for the server"
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "✓ Installed — http://127.0.0.1:$PORT"
  echo "  Data:    $SUPPORT/data"
  echo "  Logs:    $LOGS"
  open "http://127.0.0.1:$PORT/research"
else
  echo "⚠ Installed, but the server did not answer yet. Check $LOGS/server.err.log" >&2
  exit 1
fi
