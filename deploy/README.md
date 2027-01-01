# Deploy Avisa (server `weddd` / `pc-putih-linux`)

Server: WSL2 di PC `pc-putih` (`ssh weddd` → user `wedjaw`; `ssh pc-putih-linux` → user
`master_core_ti`). Publik lewat Cloudflare Tunnel `wedjaw` di
`https://avisa.wedjaw.my.id`.

## Peta layanan

| Unit systemd (user `wedjaw`) | Port | Isi |
|---|---|---|
| `avisa-backend.service` | 3100 | Elysia + Better Auth + worker WhatsApp Baileys + scheduler |
| `avisa-ai.service` | 3101 | ai-service (agent, LLM, STT) |
| `avisa-web.service` | 3102 | Frontend statis `frontend/dist` (`deploy/serve-frontend.ts`) |
| `avisa-rustfs.service` | 9000 (console 9001) | Object storage S3 (foto batch) |
| `mariadb.service` (system) | 3306 | MariaDB 11.8, database `avisa` utf8mb4 |

Cloudflare Tunnel (user `master_core_ti`, `~/.cloudflared/config.yml`):

```yaml
- hostname: avisa.wedjaw.my.id
  path: ^/api(/|$).*
  service: http://localhost:3100   # /api/* → backend
- hostname: avisa.wedjaw.my.id
  service: http://localhost:3102   # sisanya → frontend SPA
```

DNS (Cloudflare, proxied): `avisa.wedjaw.my.id` CNAME
`4294d6af-ef55-4033-b35c-493a1d5b242d.cfargotunnel.com`.

## Struktur direktori server

```text
/home/wedjaw/avisa/
  app/            # repo hasil deploy/sync.sh (backend/, ai-service/, frontend/, deploy/)
  env/backend.env # rahasia + konfigurasi backend (chmod 600, di luar repo)
  env/ai-service.env
  .secrets.env    # DB_PASSWORD, kredensial RustFS
  bin/            # rustfs, avisa.sh, wa-pair.sh
  data/wa-auth/   # sesi WhatsApp Baileys (persisten; jangan dihapus tanpa pairing ulang)
  data/rustfs/    # data bucket S3
  logs/
```

## Deploy / update

Dari mesin lokal (repo): `./deploy/sync.sh` — rsync kode, lalu `deploy/remote-deploy.sh` di
server: `bun install`, `vite build` produksi, migrasi DB, restart
`avisa-ai`/`avisa-backend`/`avisa-web`, cek health.

Frontend dibangun dengan `VITE_APP_ENV=prod VITE_USE_MOCK=false VITE_API_BASE_URL=`
(same-origin, `/api` diproxy Cloudflare Tunnel ke backend).

## Env yang perlu diisi manual

`/home/wedjaw/avisa/env/backend.env`:

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — OAuth client Google Cloud (tipe Web).
  Redirect URI yang didaftarkan: `https://avisa.wedjaw.my.id/api/auth/callback/google`.
- `LPI_GOOGLE_EMAILS` — email Google yang otomatis jadi role `pelelang` (LPI), pisah koma.
- `WA_PELELANG_PHONE` — nomor WhatsApp pribadi LPI/pelelang (format `628xxx`) supaya pesan
  WhatsApp dari nomor itu dikenali sebagai pelelang.

Setelah mengubah env: `~/avisa/bin/avisa.sh restart`.

## WhatsApp agent (Baileys)

1. Pairing sekali (nomor khusus agent) — jalankan sebagai user `wedjaw` (`ssh weddd`):
   - `~/avisa/bin/wa-pair-safe.sh 628xxxxxxxxxx` → hentikan backend sebentar, minta kode 8
     karakter; masukkan di WhatsApp nomor agent: Perangkat tertaut → Tautkan dengan nomor
     telepon → kode itu. Backend dinyalakan lagi otomatis.
   - atau `~/avisa/bin/wa-pair-safe.sh` → scan QR di terminal.
   - `wa-pair-safe.sh` dipakai supaya sesi Baileys tidak dibuka dua proses sekaligus.
2. Sesi tersimpan di `/home/wedjaw/avisa/data/wa-auth` (SQLite). Restart tidak perlu QR lagi.
3. Cek status: `~/avisa/bin/avisa.sh status`, log: `~/avisa/bin/avisa.sh logs backend`.
4. Nomor pelelang: `WA_PELELANG_PHONE` boleh berisi beberapa nomor dipisah koma. Semua nomor
   itu dikenali sebagai pelelang, notifikasi pelelang dikirim ke semuanya, dan balasan chat
   hanya dikirim ke nomor yang sedang menulis. `LPI_GOOGLE_EMAILS` juga daftar dipisah koma;
   email di dalamnya otomatis dapat role `pelelang` saat pertama login Google.

## Operasional

```bash
~/avisa/bin/avisa.sh status
~/avisa/bin/avisa.sh restart
~/avisa/bin/avisa.sh logs backend
~/.bun/bin/bun --env-file=/home/wedjaw/avisa/env/backend.env /home/wedjaw/avisa/app/backend/scripts/migrate.ts
```

Catatan: test backend (`bun run check`) mengosongkan tabel domain — jangan dijalankan
dengan env produksi.
