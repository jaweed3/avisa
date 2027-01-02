#!/usr/bin/env bash
# Dijalankan DI SERVER (user wedjaw) oleh deploy/sync.sh dari mesin lokal.
# Install dependensi, build frontend produksi, migrasi database, restart layanan.
set -euo pipefail

export PATH="$HOME/.bun/bin:$PATH"
APP="$HOME/avisa/app"
ENV_DIR="$HOME/avisa/env"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"

echo "== install dependensi"
(cd "$APP/backend" && bun install --frozen-lockfile)
(cd "$APP/ai-service" && bun install --frozen-lockfile)
(cd "$APP/frontend" && bun install --frozen-lockfile)

echo "== model STT TinyASR (unduh bila belum ada; VN gagal total tanpanya)"
if [ ! -f "$APP/ai-service/models/tinyasr/tinyasr.wasm" ]; then
  (cd "$APP/ai-service" && bun run fetch:tinyasr)
fi

echo "== build frontend (produksi, same-origin /api)"
(cd "$APP/frontend" && VITE_USE_MOCK=false VITE_APP_ENV=prod VITE_API_BASE_URL= bun run build)

echo "== migrasi database"
(cd "$APP/backend" && bun --env-file="$ENV_DIR/backend.env" scripts/migrate.ts)

echo "== restart layanan"
systemctl --user restart avisa-ai avisa-backend avisa-web
sleep 2
systemctl --user is-active avisa-ai avisa-backend avisa-web

echo "== cek health"
curl -fsS -m 5 http://127.0.0.1:3100/api/health || true
echo
curl -fsS -m 5 -o /dev/null -w "frontend: %{http_code}\n" http://127.0.0.1:3102/
