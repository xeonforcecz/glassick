#!/usr/bin/env bash
# Runs ON the scrape station (daily): scrape Google Photos, shrink for the Pi,
# push the photos to the Pi. The Pi's server picks up new photos on its next poll.
set -euo pipefail
cd "$(dirname "$0")/.."

# launchd runs with a minimal PATH — make Homebrew's node/rsync findable.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

KEY="${GLASSICK_SSH_KEY:-$HOME/.ssh/glassick_pi}"
PI="${PI_HOST:-pi@raspberrypi.local}"
R="${PI_REMOTE:-glassick}"

echo "[$(date '+%F %T')] scrape"
node packages/importer/dist/index.js sync || echo "sync exited non-zero; pushing whatever is cached"

echo "[$(date '+%F %T')] face index (local InsightFace)"
VOICE_PY="services/voice/.venv/bin/python"
[ -x "$VOICE_PY" ] || VOICE_PY="$(command -v python3 || true)"
if [ -n "$VOICE_PY" ]; then
  "$VOICE_PY" services/voice/index_faces.py || echo "face index skipped/failed"
fi

echo "[$(date '+%F %T')] shrink for the Pi"
node deploy/pack-pi-cache.mjs

# Safety guard: never let an incomplete scrape shrink the album on the Pi.
# rsync --delete mirrors, so if this run produced far fewer photos than the Pi
# already has, skip the push and leave the Pi untouched.
SSHPI="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
NEWCOUNT=$(ls deploy/pi-cache/*.jpg 2>/dev/null | wc -l | tr -d ' ')
PICOUNT=$($SSHPI "$PI" "ls $R/cache/photos/*.jpg 2>/dev/null | wc -l" 2>/dev/null | tr -d ' ')
PICOUNT=${PICOUNT:-0}
if [ "$PICOUNT" -gt 50 ] && [ "$NEWCOUNT" -lt $((PICOUNT * 80 / 100)) ]; then
  echo "[$(date '+%F %T')] ABORT push: new=$NEWCOUNT < 80% of Pi's current=$PICOUNT (incomplete scrape) — Pi left unchanged"
  exit 1
fi

echo "[$(date '+%F %T')] push cache ($NEWCOUNT photos) -> $PI:~/$R"
rsync -az --delete -e "$SSHPI" deploy/pi-cache/ "$PI:$R/cache/photos/"

# Voice registries + secrets so the Pi can answer queries (faces.json already
# rode along inside the cache above).
$SSHPI "$PI" "mkdir -p $R/config $R/secrets" 2>/dev/null || true
for vf in config/people.json config/events.json secrets/voice.env; do
  if [ -f "$vf" ]; then rsync -az -e "$SSHPI" "$vf" "$PI:$R/$vf"; fi
done

echo "[$(date '+%F %T')] done"
