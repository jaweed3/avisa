# Deploy Avisa (server `weddd` / `pc-putih-linux`)

Server: WSL2 di PC `pc-putih` (`ssh weddd` → user `wedjaw`; `ssh pc-putih-linux` → user
`master_core_ti`). Publik lewat Cloudflare Tunnel `wedjaw` di
`https://avisa.wedjaw.my.id`.

## Peta layanan

| Unit systemd (user `wedjaw`) | Port | Isi |
|---|---|---|
| `avisa-backend.service` | 3100 | Elysia + Better Auth + worker WhatsApp Baileys + scheduler |
| `avisa-ai.service` | 3101 | ai-service (agent, LLM, STT, OCR) |
| `avisa-ocr.service` | 8090 (loopback) | llama.cpp `llama-server` + GLM-OCR Q8 (OCR nota timbangan, GPU RTX 4060) |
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

## OCR nota timbangan (GLM-OCR via llama.cpp)

Foto nota (dari app TPI) dibaca `avisa-ocr.service`: `llama-server` CUDA menjalankan
`GLM-OCR-Q8_0.gguf` + `mmproj-GLM-OCR-Q8_0.gguf` di RTX 4060, listen `127.0.0.1:8090`.
`avisa-ai` memanggilnya lewat `OCR_BASE_URL=http://127.0.0.1:8090` (endpoint OpenAI-compatible
`/v1/chat/completions`, prompt `Text Recognition:`), lalu teksnya di-parse seperti intake teks.

Pemasangan aset di `pc-putih` (sekali, di luar repo):

```bash
# biner llama.cpp CUDA 12.8 prebuilt + runtime CUDA
mkdir -p ~/llama ~/models/glm-ocr
cd ~/llama
curl -fLO https://github.com/ggml-org/llama.cpp/releases/download/b13895/llama-b13895-bin-ubuntu-cuda-12.8-x64.tar.gz
curl -fLO https://github.com/ggml-org/llama.cpp/releases/download/b13895/cudart-llama-b13895-bin-ubuntu-cuda-12.8-x64.tar.gz
tar -xzf llama-b13895-bin-ubuntu-cuda-12.8-x64.tar.gz
tar -xzf cudart-llama-b13895-bin-ubuntu-cuda-12.8-x64.tar.gz
# model GGUF
cd ~/models/glm-ocr
curl -fLO https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/main/GLM-OCR-Q8_0.gguf
curl -fLO https://huggingface.co/ggml-org/GLM-OCR-GGUF/resolve/main/mmproj-GLM-OCR-Q8_0.gguf
# unit systemd user
cp ~/avisa/app/deploy/systemd/avisa-ocr.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now avisa-ocr
curl -fsS http://127.0.0.1:8090/health
```

`~/avisa/env/ai-service.env` perlu: `OCR_BASE_URL=http://127.0.0.1:8090`, `OCR_MODEL=GLM-OCR`,
`OCR_TIMEOUT_MS=60000`. Kalau VRAM sempit (GPU dipakai aplikasi lain), turunkan `-ngl 99` di unit
atau pakai model kuantisasi lebih kecil; tanpa GPU tetap jalan di CPU tetapi ~10× lebih lambat.

## Env yang perlu diisi manual

`/home/wedjaw/avisa/env/backend.env`:

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — OAuth client Google Cloud (tipe Web).
  Redirect URI yang didaftarkan: `https://avisa.wedjaw.my.id/api/auth/callback/google`.
- `SEED_TPI_NAME`, `SEED_TPI_EMAIL`, `SEED_TPI_PASSWORD` — akun TPI/pelelang pertama (admin sistem,
  sekaligus email Google OAuth yang otomatis ber-role `pelelang`). Sandi produksi minimal 12 karakter.
- `DEMO_SEED_AUTH=0`, `DEMO_MITRA_PASSWORD=` — wajib mati dan kosong di produksi.
- `WA_PELELANG_PHONE` — benih bootstrap nomor WhatsApp LPI/pelelang (format `628xxx`,
  boleh beberapa dipisah koma). Saat backend start nomor ini disalin ke database
  (`wa_accounts`); sesudah itu database sumber kebenarannya.

Setelah mengubah env: `~/avisa/bin/avisa.sh restart`.

## WhatsApp agent (WAHA engine `GOWS`)

Avisa tidak lagi memakai Baileys. Sesi WhatsApp dikelola container `waha` (`devlikeapro/waha:gows`)
dengan volume persisten `avisa-waha-sessions:/app/.sessions`, webhook masuk ke
`POST /api/wa/webhook` (HMAC-SHA512 `X-Webhook-Hmac`), dan keluar lewat `POST /api/sendText`.

1. **Pairing awal di server (via Docker Compose + `.env`):**
   - Pastikan `WAHA_API_KEY` dan `WAHA_WEBHOOK_SECRET` (minimal 32 karakter acak) sudah terisi di `.env`.
   - Set sementara `WAHA_DASHBOARD_ENABLED=true` dan isi `WAHA_DASHBOARD_PASSWORD`, lalu jalankan:
     `docker compose up -d waha`.
   - Buka `http://<IP-Tailscale-atau-lokal>:4002/dashboard` (bila `WAHA_HOST` diisi IP Tailscale/LAN/`0.0.0.0` di `.env`), atau lewat SSH port-forward (`ssh -L 4002:127.0.0.1:4002 user@server`) bila `WAHA_HOST` dikosongkan (default `127.0.0.1`),
     start sesi `default`, lalu scan QR dari WhatsApp nomor agent (Perangkat tertaut).
   - Setelah status sesi `WORKING`, **kunci lagi**: ubah `WAHA_DASHBOARD_ENABLED=false` di `.env`,
     lalu jalankan `docker compose up -d waha`.
2. **Sesi persisten:** tersimpan di volume Docker `avisa-waha-sessions`; upgrade/recreate container
   tidak perlu scan QR ulang.
3. **Cek status:** `docker compose ps` dan `curl -fsS http://127.0.0.1:4002/ping`.
   Dashboard RustFS (S3) tersedia di `http://<RUSTFS_CONSOLE_HOST>:4003` (kosong = default `127.0.0.1:4003`, isi IP Tailscale/LAN/`0.0.0.0` di `.env` untuk akses langsung).
4. **Nomor pelelang hidup di database (`wa_accounts`, role pelelang), bukan env.**
   `WA_PELELANG_PHONE` hanya benih bootstrap awal. Tambah/hapus nomor LPI tanpa edit env dan tanpa
   restart: API `GET/POST/DELETE /api/wa/pelelang-phones` (role pelelang) atau
   `bun scripts/pelelang-phones.ts --list|--add 628xxx|--remove 628xxx`.
   Nomor terakhir tidak bisa dihapus sebelum ada pengganti. Untuk login web/Google, email yang cocok
   `SEED_TPI_EMAIL` otomatis mendapat role `pelelang`.

## Telegram (opsional, untuk yang tidak punya WhatsApp)

Kanal Telegram adalah adapter tipis di atas pipeline pesan yang sama dengan
WhatsApp (detail dan keputusan routing di `docs/telegram.md`). Long polling,
jadi tidak perlu webhook atau domain baru. Kanal mati bersih selama token
kosong.

1. Buat bot di BotFather dari akun Telegram Fatih:
   - Buka chat `@BotFather`, kirim `/newbot`.
   - Nama tampilan yang diusulkan: `Avisa TPI`.
   - Username harus berakhiran `bot` dan unik, coba `avisa_tpi_bot`, kalau
     sudah dipakai coba `avisatpi_bot` atau `avisa_tpi_id_bot`.
   - BotFather membalas token bot. Token itu rahasia, jangan ditempel di
     chat, repo, atau screenshot.
2. Masukkan token ke env server lewat jalur aman yang sama seperti secret
   lain, di `/home/wedjaw/avisa/env/backend.env` (chmod 600, di luar repo):

   ```bash
   TELEGRAM_BOT_TOKEN=<token dari BotFather>
   TELEGRAM_ENABLED=1
   ```

3. Restart layanan: `~/avisa/bin/avisa.sh restart`, lalu cek log backend
   ada baris `Worker Telegram jalan`. Token salah membuat worker berhenti
   dengan log 401, layanan lain tetap jalan.
4. Buat kode pendaftaran per orang di server (sekali pakai, default 24 jam):

   ```bash
   cd ~/avisa/app/backend
   bun --env-file=/home/wedjaw/avisa/env/backend.env scripts/telegram-code.ts --role pelelang
   bun --env-file=/home/wedjaw/avisa/env/backend.env scripts/telegram-code.ts --role mitra --partner <partnerId>
   bun --env-file=/home/wedjaw/avisa/env/backend.env scripts/telegram-code.ts --list
   ```

5. Orang yang didaftarkan membuka bot, kirim `/start`, lalu `/daftar KODE`
   di chat pribadi. Bagikan kode lewat jalur pribadi, bukan grup.
6. Matikan kanal tanpa menghapus token: set `TELEGRAM_ENABLED=0` lalu
   restart. Cabut akses satu orang: `scripts/telegram-code.ts --revoke
   <accountId|telegramUserId>`.

Catatan routing: balasan atas pesan dari Telegram kembali ke Telegram.
Notifikasi proaktif ke aktor yang terdaftar Telegram dan tidak punya alamat
WhatsApp aktif diarahkan ke Telegram. Satu pesan tidak pernah dikirim dobel
ke dua kanal. Hanya satu instance backend yang boleh polling satu bot.

## Operasional

```bash
~/avisa/bin/avisa.sh status
~/avisa/bin/avisa.sh restart
~/avisa/bin/avisa.sh logs backend
~/.bun/bin/bun --env-file=/home/wedjaw/avisa/env/backend.env /home/wedjaw/avisa/app/backend/scripts/migrate.ts
```

Catatan: test backend (`bun run check`) mengosongkan tabel domain — jangan dijalankan
dengan env produksi.
