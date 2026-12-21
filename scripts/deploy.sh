#!/usr/bin/env bash
# Redeploy the working tree to the Boi-O OTP server (AWS ap-south-1, see docs/01-decisions.md D-014).
# Usage (Git Bash): bash scripts/deploy.sh
# Ships the last commit (HEAD), never uncommitted edits. Never ships .env* or .data/ (server keeps its own).
# Runs the app database migrations (APP_DATABASE_URL in the server's .env.production) before the build.
# Host and key come from the environment or internal/deploy.env (git-ignored).
set -euo pipefail

cd "$(dirname "$0")/.."
if [ -f internal/deploy.env ]; then set -a; . internal/deploy.env; set +a; fi
HOST="${BOIO_HOST:?set BOIO_HOST (user@host) or create internal/deploy.env}"
KEY="${BOIO_KEY:?set BOIO_KEY (path to the SSH key) or create internal/deploy.env}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git diff --quiet HEAD -- || echo "Note: uncommitted changes are not deployed (shipping $(git rev-parse --short HEAD))."
git ls-tree -r --name-only HEAD | grep -vE '^~\$|\.(docx|xlsx|pptx)$' > "$TMP/files.txt"
git archive --format=tar.gz -o "$TMP/boio.tgz" HEAD $(cat "$TMP/files.txt")
scp -i "$KEY" -q "$TMP/boio.tgz" "$HOST:/tmp/boio.tgz"
ssh -i "$KEY" "$HOST" 'set -e
  cd /opt/boio
  # Replace code folders so files deleted locally disappear here too (.env*, .data/ untouched).
  rm -rf src public docs scripts
  tar -xzf /tmp/boio.tgz && rm /tmp/boio.tgz
  npm ci --no-audit --no-fund >/dev/null
  npm run --silent db:migrate
  # The 1 GB box also runs PostgreSQL: stop the app so the build has the memory (a minute or two offline).
  sudo systemctl stop boio
  NODE_OPTIONS=--max-old-space-size=1536 npm run build >/dev/null || { sudo systemctl start boio; echo "build failed"; exit 1; }
  sudo systemctl start boio && sleep 5 && systemctl is-active boio'
# Warm the catalog caches (genre counts, Discover and genre rails, kept on disk per catalog
# snapshot) so no visitor waits for them. Run again after `snapshot load`.
ssh -i "$KEY" "$HOST" 'for p in discover authors publishers genre/novel genre/short-stories genre/poetry genre/classics genre/thriller-mystery genre/sf-fantasy genre/romance genre/historical-fiction; do curl -s -o /dev/null -m 120 "http://127.0.0.1:3000/$p" || true; done'
echo "Deployed: https://65-0-242-101.sslip.io"
