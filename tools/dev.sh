#!/usr/bin/env bash
# Launch Zen for Zentree development: with Marionette (for tools/mz.py) and
# chrome console.log routed to stdout, captured to a logfile we can tail.
#
# Usage:  tools/dev.sh "<profile-name-or-path>"
#   - If the arg contains a slash it is treated as a profile *directory* (--profile),
#     otherwise as a named profile (-P).
# Env:
#   ZEN_BIN   override the Zen binary (default: /Applications/Zen.app/Contents/MacOS/zen)
#   LOG       override the log path  (default: <repo>/.zen.log)
set -euo pipefail

ZEN_BIN="${ZEN_BIN:-/Applications/Zen.app/Contents/MacOS/zen}"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG="${LOG:-$REPO/.zen.log}"
PROFILE="${1:-}"

if [[ -z "$PROFILE" ]]; then
  echo "usage: tools/dev.sh <profile-name-or-path>" >&2
  exit 2
fi

if [[ "$PROFILE" == */* ]]; then
  PROF_ARGS=(--profile "$PROFILE")
else
  PROF_ARGS=(-P "$PROFILE")
fi

echo "Launching Zen"
echo "  binary : $ZEN_BIN"
echo "  profile: $PROFILE"
echo "  log    : $LOG"
echo "  marionette: 127.0.0.1:2828"

: > "$LOG"
# --marionette enables the automation port. MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 is
# REQUIRED for Marionette's *chrome* context (gBrowser/gZenFolders); without it
# SetContext('chrome') fails with "System access is required".
export MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1
exec "$ZEN_BIN" "${PROF_ARGS[@]}" --marionette --no-remote >>"$LOG" 2>&1
