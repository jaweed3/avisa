#!/usr/bin/env bash
# Deploy Avisa dari mesin lokal ke server (WSL "weddd" lewat ssh pc-putih-linux).
#
#   ./deploy/sync.sh
#
# Alur: rsync kode -> jalankan deploy/remote-deploy.sh di server (install, build
# frontend produksi, migrasi, restart layanan systemd user).
# Env produksi dan data (sesi WhatsApp, env) ada di luar repo: /home/wedjaw/avisa/env.
set -euo pipefail

HOST="${AVISA_DEPLOY_HOST:-pc-putih-linux}"
DEPLOY_USER=wedjaw
REMOTE_ROOT=/home/wedjaw/avisa
LOCAL_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "== rsync kode -> $HOST:$REMOTE_ROOT/app"
ssh -o ConnectTimeout=15 "$HOST" "sudo -n -u $DEPLOY_USER mkdir -p $REMOTE_ROOT/app"
rsync -az --delete \
  --exclude node_modules \
  --exclude .git \
  --exclude dist \
  --exclude .wa-auth \
  --exclude '.wa-auth*' \
  --exclude .codebase-memory \
  --exclude .env \
  --exclude '.env.*' \
  --include '.env.example' \
  --rsync-path="sudo -n -u $DEPLOY_USER rsync" \
  "$LOCAL_ROOT"/ "$HOST:$REMOTE_ROOT/app/"

echo "== deploy di server"
ssh -o ConnectTimeout=15 "$HOST" "sudo -n -u $DEPLOY_USER bash $REMOTE_ROOT/app/deploy/remote-deploy.sh"
