#!/usr/bin/env bash
# Deploy the last commit (HEAD) to the Boi-O server (AWS ap-south-1, docs/01-decisions.md D-014, D-103).
# Usage (Git Bash, Docker Desktop running): bash scripts/deploy.sh
#
# The app is built and tried out in a Linux container here, never on the server: its 1 GB is shared with
# PostgreSQL, and a build there kept the site offline for minutes. The server unpacks the finished build beside
# the running app, swaps folders and restarts (seconds). If the new version does not answer, the old one goes back.
#
# Never ships uncommitted edits, .env* or .data/ (the server keeps its own).
# Host and key come from the environment or internal/deploy.env (git-ignored).
set -euo pipefail

cd "$(dirname "$0")/.."
if [ -f internal/deploy.env ]; then set -a; . internal/deploy.env; set +a; fi
HOST="${BOIO_HOST:?set BOIO_HOST (user@host) or create internal/deploy.env}"
KEY="${BOIO_KEY:?set BOIO_KEY (path to the SSH key) or create internal/deploy.env}"
# The server's Node major version and C library; processor-specific packages are installed there, not shipped.
IMAGE="node:22-bookworm-slim"
docker info >/dev/null 2>&1 || { echo "Start Docker Desktop first: the build runs in a container."; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
step() { echo "[$(date +%H:%M:%S)] $*"; }

git diff --quiet HEAD -- || echo "Note: uncommitted changes are not deployed (shipping $(git rev-parse --short HEAD))."
git archive --format=tar.gz -o "$TMP/boio.tgz" HEAD -- . ':(exclude,glob)**/*.docx' ':(exclude,glob)**/*.xlsx' ':(exclude,glob)**/*.pptx'

# NEXT_PUBLIC_* values are written into the browser code at build time: take the server's, the one place they are kept.
PUBLIC=()
while IFS= read -r line; do [ -n "$line" ] && PUBLIC+=(-e "$line"); done < <(
  ssh -n -i "$KEY" "$HOST" "grep '^NEXT_PUBLIC_' /opt/boio/.env.production" | tr -d "\r\"'")
[ ${#PUBLIC[@]} -gt 0 ] || { echo "Could not read NEXT_PUBLIC_* from the server."; exit 1; }

step "Building $(git rev-parse --short HEAD) here"
# Same path as on the server. The volumes only make the next build faster. Pages that read a database are rendered
# on request, so the build needs none. MSYS_NO_PATHCONV: Git Bash must not rewrite the container's paths.
MSYS_NO_PATHCONV=1 docker run --rm -i "${PUBLIC[@]}" -e NEXT_TELEMETRY_DISABLED=1 \
  -v boio-build-npm:/root/.npm -v boio-build-next:/opt/boio/.next/cache -w /opt/boio "$IMAGE" bash -c '
  set -euo pipefail
  exec 3>&1 1>&2   # stdout carries the build
  tar -xzf -
  npm ci --no-audit --no-fund --loglevel=error
  npm run --silent build > /tmp/build.log 2>&1 || { tail -60 /tmp/build.log; exit 1; }
  # Try it before it goes anywhere: a page and its script must load.
  NODE_ENV=production npx next start -H 127.0.0.1 -p 3000 > /tmp/start.log 2>&1 &
  node -e "
    const at = \"http://127.0.0.1:3000\";
    (async () => {
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const page = await fetch(at + \"/login\").catch(() => null);
        if (!page) continue;
        const js = (await page.text()).match(/\/_next\/static\/[^\x22]+\.js/);
        const script = js && (await fetch(at + js[0]));
        if (page.status === 200 && script?.status === 200) process.exit(0);
        break;
      }
      process.exit(1);
    })();" || { echo "The build does not start:"; tail -40 /tmp/start.log; exit 1; }
  tar -czf - --exclude=.next/cache --exclude=.next/trace .next >&3
' < "$TMP/boio.tgz" > "$TMP/build.tgz"

step "Uploading $(du -h "$TMP/build.tgz" | cut -f1) build"
scp -i "$KEY" -q "$TMP/boio.tgz" "$TMP/build.tgz" "$HOST:/tmp/"

step "Installing on the server"
ssh -i "$KEY" "$HOST" 'bash -s' <<'REMOTE'
set -euo pipefail
cd /opt/boio
NEW=/opt/boio/.staging
OLD=/opt/boio/.previous   # kept until the next deploy
rm -rf /opt/boio/.staging
mkdir "$NEW"
tar -xzf /tmp/boio.tgz -C "$NEW"
tar -xzf /tmp/build.tgz -C "$NEW"
rm /tmp/boio.tgz /tmp/build.tgz

SWAP=(.next public src scripts docs package.json package-lock.json next.config.ts)
if ! cmp -s package-lock.json "$NEW/package-lock.json" || [ ! -d node_modules ]; then
  (cd "$NEW" && npm ci --no-audit --no-fund --loglevel=error < /dev/null)   # stdin is this script
  SWAP+=(node_modules)
fi
ln -s ../.env.production "$NEW/.env.production"
(cd "$NEW" && node scripts/db/migrate.mjs < /dev/null && node scripts/db/characters.mjs < /dev/null)
rm "$NEW/.env.production"

healthy() {
  for _ in $(seq 1 40); do
    [ "$(curl -s -o /dev/null -m 5 -w '%{http_code}' http://127.0.0.1:3000/login)" = 200 ] && return 0
    sleep 0.5
  done
  return 1
}
rm -rf /opt/boio/.previous
mkdir "$OLD"
FROM=$(date +%s)
sudo systemctl stop boio
for f in "${SWAP[@]}"; do
  if [ -e "$f" ]; then mv "$f" "$OLD/"; fi
  mv "$NEW/$f" .
done
# The catalog's pages and rails cached on disk stay warm (keyed by snapshot, not by build).
if [ -d "$OLD/.next/cache/fetch-cache" ]; then mkdir -p .next/cache && mv "$OLD/.next/cache/fetch-cache" .next/cache/; fi
sudo systemctl start boio
if healthy; then
  echo "Offline for about $(( $(date +%s) - FROM )) s"
  cp -a "$NEW/." .   # the rest: catalog/, db/, configs
  rm -rf /opt/boio/.staging /opt/boio/.previous/.next/cache
else
  echo "The new version does not answer: putting the old one back."
  sudo journalctl -u boio -n 30 --no-pager
  sudo systemctl stop boio
  for f in "${SWAP[@]}"; do
    mv "$f" "$NEW/"
    if [ -e "$OLD/$f" ]; then mv "$OLD/$f" .; fi
  done
  sudo systemctl start boio
  if healthy; then echo "The old version is back."; else echo "THE SITE IS DOWN: the old version does not answer either."; fi
  exit 1
fi
REMOTE

step "Warming the catalog caches"
# So no visitor waits for them (genre counts, Discover and genre rails). Run again after `snapshot load`.
ssh -n -i "$KEY" "$HOST" 'for p in discover authors publishers genre/novel genre/short-stories genre/poetry genre/classics genre/thriller-mystery genre/sf-fantasy genre/romance genre/historical-fiction; do curl -s -o /dev/null -m 120 "http://127.0.0.1:3000/$p" || true; done'
step "Deployed: https://65-0-242-101.sslip.io"
