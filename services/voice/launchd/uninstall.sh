#!/usr/bin/env bash
# Remove the Glassick launchd agents from this Mac mini.
set -euo pipefail
AGENTS="$HOME/Library/LaunchAgents"
for label in com.glassick.greeter com.glassick.index com.glassick.wake; do
  launchctl unload "$AGENTS/$label.plist" 2>/dev/null || true
  rm -f "$AGENTS/$label.plist"
  echo "removed $label"
done
