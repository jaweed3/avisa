# Avisa

Agent alokasi hasil tangkapan untuk TPI/koperasi nelayan. Pelelang input batch sekali, agent menyusun alokasi ke kapasitas mitra, pelelang approve, agent mengeksekusi penawaran, nego, dan redistribusi sampai semua batch teralokasi atau tercatat alasannya.

Status: private, tahap awal. Pembagian peran, jadwal, dan scope terkunci ada di [PROJECT.md](PROJECT.md) dan [AGENT.md](AGENT.md). Keputusan arsitektur dan aturan dependensi ada di [ARCHITECTURE.md](ARCHITECTURE.md).

Repo ini tiga komponen + satu spec:

```text
backend/     (:3000)  Elysia + Drizzle + MySQL + Better Auth, domain & state machine, worker WhatsApp
ai-service/  (:3001)  LLM, STT lokal (TinyASR WASM), parser intake/balasan, orkestrasi agent (22 tool agent + 6 human-only) — tanpa akses DB
frontend/    (:5173)  React 19 + Vite + Tailwind, board pelelang & halaman mitra
api-spec/             SSOT kontrak API v1 (envelope + snake_case), generator & validator
```

Batas penting: `ai-service` hanya memanggil `backend` lewat HTTP (`BACKEND_URL`), dan `frontend`
hanya memanggil `backend`. Tidak ada komponen yang memanggil `ai-service` langsung kecuali backend.

## Jalanin lokal (Dev)

Butuh Bun dan Docker. Infrastruktur dev (`mysql:8.4`, `rustfs`, dan `waha` engine `GOWS`)
dijalankan lewat `docker-compose.dev.yml` dan membaca kredensial langsung dari `backend/.env`:

```bash
# 1. siapkan env backend (sekali) & nyalakan infra dev (MySQL :3306, RustFS :9000/:9001, WAHA :3008)
cd backend
cp .env.example .env          # isi BETTER_AUTH_SECRET, DB_PASSWORD, SEED_TPI_*, dan WAHA_* bila WA_MODE=waha
cd ..
docker compose -f docker-compose.dev.yml --env-file backend/.env up -d

# 2. backend (terminal 1)
cd backend
bun install
bun run db:migrate && bun run db:seed   # seed kosongan; pakai db:seed:demo untuk data demo lengkap
bun run dev                             # http://localhost:3000

# 3. ai-service (terminal 2)
cd ai-service
cp .env.example .env          # isi OPENCODE_GO_API_KEY (default) atau provider lain; lihat ai-service/README.md
bun install
bun run fetch:tinyasr         # unduh model STT lokal TinyASR sekali (butuh ffmpeg di PATH)
bun run dev                   # http://localhost:3001

# 4. frontend (terminal 3)
cd frontend
cp .env.example .env
bun install
bun run dev                   # http://localhost:5173
```

Pairing WAHA (`GOWS`) di mode dev: buka `http://127.0.0.1:3008/dashboard`, login memakai
`WAHA_DASHBOARD_USERNAME`/`WAHA_DASHBOARD_PASSWORD` dari `backend/.env`, mulai sesi `default`,
lalu scan QR. Setelah terhubung, set `WA_MODE=waha` di `backend/.env` dan restart `backend`.
Sesi tersimpan di volume `avisa-waha-sessions`.

## Deploy produksi (Docker + GHCR)

GitHub Actions (`.github/workflows/ci.yml`) otomatis menjalankan pengecekan pada PR/push/tag, lalu
mem-build & mem-push 3 image `linux/amd64` ke GHCR saat push/merge ke `main` atau membuat tag `v*`:

- `ghcr.io/<owner>/<repo>-backend`
- `ghcr.io/<owner>/<repo>-ai-service` (termasuk `ffmpeg` & model TinyASR)
- `ghcr.io/<owner>/<repo>-frontend` (build produksi tanpa kode mock/dev)

Di server produksi cukup sediakan `docker-compose.yml` dan satu file `.env`:

```bash
cp .env.prod.example .env     # isi semua nilai WAJIB (DB, S3, Auth, SEED_TPI_*, AI_SERVICE_KEY, WAHA_*)
docker compose pull
docker compose up -d
docker compose ps             # pastikan semua layanan berstatus healthy
```

### Pengaturan `.env` produksi yang wajib diperhatikan

- **MySQL 8.4 internal Docker**: set `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=1` di `.env` agar tidak gagal
  dengan error `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` (aman di jaringan internal Docker karena
  `mysql:3306` tidak dibuka ke publik; untuk DB eksternal lewat internet tetap gunakan TLS/SSL).
- **Domain FE & BE terpisah** (contoh `avisa.utc.web.id` & `api-avisa.utc.web.id`):
  ```env
  PUBLIC_APP_URL=https://avisa.utc.web.id       # URL FE (untuk link undangan mitra)
  BETTER_AUTH_URL=https://api-avisa.utc.web.id  # URL BE (tempat /api/auth/* & callback Google OAuth)
  CORS_ORIGINS=https://avisa.utc.web.id         # origin FE saja, lengkap dengan https://
  ```
  *(Jika FE dan BE satu domain lewat proxy `/api/*`, arahkan ketiga nilai ke domain yang sama.)*
  Catatan: `VITE_API_BASE_URL` di-bake saat build image frontend di CI (`.github/workflows/ci.yml`),
  bukan dibaca dari `.env` runtime Docker.
- **Object Storage S3 (`RustFS`)**: biarkan `S3_PUBLIC_URL=` **kosong**. Upload & baca foto batch
  100% di-proxy privat lewat backend (`/api/batches/photos/YYYY-MM-DD/nama-file`).
- **Akun TPI pertama & guardrail demo**:
  - `SEED_TPI_NAME`, `SEED_TPI_EMAIL`, `SEED_TPI_PASSWORD` (min. **12 karakter** & bukan pola umum).
  - `DEMO_SEED_AUTH=0` dan `DEMO_MITRA_PASSWORD=` wajib kosong di `.env` prod (sudah dikunci di
    `docker-compose.yml`).
- **WAHA (`GOWS`)**: `WAHA_API_KEY` dan `WAHA_WEBHOOK_SECRET` masing-masing wajib min. **32 karakter**
  acak saat `WA_MODE=waha` (mis. `openssl rand -hex 32`).

### Perintah operasional Docker Compose

```bash
docker compose ps                     # cek status & healthcheck semua service
docker compose logs -f backend        # pantau log backend (ganti: waha, ai-service, frontend, mysql, rustfs)
docker compose pull && docker compose up -d   # update ke image GHCR terbaru
docker compose up -d waha             # terapkan perubahan .env untuk satu service saja
docker compose down                   # hentikan container (volume DB, S3, dan sesi WAHA tetap aman)
```

> Jangan tambahkan flag `-v` pada `docker compose down` kecuali memang ingin menghapus seluruh data
> MySQL, bucket RustFS, dan sesi pairing WAHA.

### Migrate & seed di container produksi

Saat container `backend` start dengan `AUTO_MIGRATE=1`, migrasi database dan pembuatan/overwrite
akun TPI (`SEED_TPI_*`) otomatis berjalan. Untuk menjalankan manual:

```bash
# 1. Migrasi saja
docker compose exec backend bun scripts/migrate.ts

# 2. Seed kosongan (akun TPI dari .env saja)
docker compose exec backend bun scripts/seed.ts

# 3. Seed demo lengkap sekali jalan (akun TPI + 7 mitra + 8 demand + 7 akun mitra demo)
docker compose exec -e DEMO_MITRA_PASSWORD='GantiSandiKuatDemo123!' backend bun scripts/seed-demo.ts
```

- **Penting**: mengirim `-e DEMO_MITRA_PASSWORD=...` hanya berlaku untuk perintah sekali jalan itu
  (tidak mengubah `.env` dan tidak melanggar guardrail startup backend).
- **Sandi TPI tidak ikut berubah**: `seed-demo.ts` tetap membuat/menimpa akun TPI memakai
  `SEED_TPI_NAME`, `SEED_TPI_EMAIL`, dan `SEED_TPI_PASSWORD` dari `.env` (bukan
  `DEMO_MITRA_PASSWORD`). Sesi login TPI yang sedang aktif akan ke-logout dan cukup login ulang
  dengan kredensial `SEED_TPI_*` yang sama.
- Akun mitra demo yang dibuat `seed-demo.ts` (semuanya memakai sandi `-e DEMO_MITRA_PASSWORD`):
  `bahari@avisa.demo`, `layar@avisa.demo`, `segar@avisa.demo`, `subuh@avisa.demo`,
  `pindang@avisa.demo`, `abon@avisa.demo`, `sambal@avisa.demo`.

### Port yang terbuka (tanpa nginx internal)

- Frontend: `127.0.0.1:4000`
- Backend: `127.0.0.1:4001`
- WAHA (`GOWS`): `${WAHA_HOST:-127.0.0.1}:4002` (kosong = `127.0.0.1` / localhost; isi IP Tailscale, IP lokal LAN, atau `0.0.0.0` di `.env` agar bisa dibuka langsung dari jaringan)
- RustFS Console (dashboard S3): `${RUSTFS_CONSOLE_HOST:-127.0.0.1}:4003` (kosong = `127.0.0.1`; login memakai `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`)
- `ai-service`, `mysql`, dan API S3 `rustfs` (`:9000`): hanya di jaringan internal Docker.

### Pairing awal WAHA di produksi

1. Ubah sementara `WAHA_DASHBOARD_ENABLED=true` di `.env` dan isi `WAHA_DASHBOARD_PASSWORD`.
2. Terapkan perubahan: `docker compose up -d waha`.
3. Buka `http://<IP-Tailscale-atau-lokal>:4002/dashboard` (atau lewat SSH port-forward bila `WAHA_HOST=127.0.0.1`), lalu scan QR untuk sesi `default`.
4. Setelah status `WORKING`, kunci lagi dengan mengubah `WAHA_DASHBOARD_ENABLED=false` di `.env` lalu jalankan `docker compose up -d waha`.

### Troubleshooting singkat

- **`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` di log `backend`**: set `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=1` di
  `.env` lalu jalankan `docker compose up -d backend`.
- **Healthcheck WAHA**: image `devlikeapro/waha:gows` memakai endpoint `/ping` (bukan `/health` yang
  membalas `401`).
- **`backend` menolak start (`Konfigurasi produksi tidak aman`)**: cek `BETTER_AUTH_SECRET` ≥ 32,
  `AI_SERVICE_KEY` ≥ 32, `DB_PASSWORD` bukan nilai dev, `CORS_ORIGINS` tanpa localhost,
  `SEED_TPI_PASSWORD` ≥ 12 & bukan pola umum, `DEMO_SEED_AUTH=0`, `DEMO_MITRA_PASSWORD` kosong,
  serta `WAHA_API_KEY` & `WAHA_WEBHOOK_SECRET` ≥ 32 saat `WA_MODE=waha`.

Demo dan skenario agent (butuh backend + ai-service hidup):

```bash
cd backend
bun run demo                  # demo end to end dikemudikan agent: goal, task, thinking, tool, laporan
SCHEDULER=0 bun run start     # backend tanpa tick berkala, buat skenario
bun run scenarios             # 12 skenario agent lawan LLM asli (backend/)
bun run check                 # oxlint, prettier, tsc, bun test
```

Tanpa kredensial LLM, parse intake, balasan mitra, dan demo jalan lewat fallback deterministik dan
menulis jujur titik fallback-nya. Provider chat dipilih lewat `LLM_PROVIDER` di `ai-service/.env`:
default `opencode-go` (`OPENCODE_GO_API_KEY`, model `hy4-flash`, cadangan `glm-5.3-flash` /
`deepseek-v4.1-flash` / `mimo-v2.6-flash`), atau `groq` / `openrouter` / `custom`
(lihat tabel di `ai-service/README.md`). Dengan kredensial terisi, agent memilih
dan memanggil tool sendiri. Log goal, task list, thinking, dan tool call tiap run tersimpan di
tabel `agent_runs`/`agent_trace` milik backend dan bisa dibaca lewat
`GET /api/agent/trace` atau `GET /api/agent/trace?run_id=<id>`.

Client mencoba model utama lalu `LLM_FALLBACK_MODELS` saat kena 429/error/timeout, dan mengulang
sekali setelah jeda kalau semua model kena rate limit; ganti provider/model cukup lewat env tanpa
ubah kode (mis. `LLM_PROVIDER=groq GROQ_API_KEY=... bun run demo`).

Test database di `bun test` (backend) di-skip kalau MySQL/MariaDB tidak hidup, jadi pastikan
DB jalan sebelum percaya hasil test. `ai-service` tidak butuh DB untuk test.

API spec lengkap di [api-spec/](api-spec/): `bun run api-spec/scripts/generate.ts` lalu
`bun run api-spec/scripts/validate.ts`. Collection Bruno ada di `api-spec/backend/bruno/` dan
`api-spec/ai-service/bruno/`, urut mengikuti skenario demo.

## Seeding akun

Konfigurasikan akun TPI pertama lewat `backend/.env` (`SEED_TPI_NAME`, `SEED_TPI_EMAIL`,
`SEED_TPI_PASSWORD`):

- `bun run db:seed` — **seed kosongan**, hanya membuat/menimpa akun TPI (`role: "pelelang"`) tanpa
  data atau akun mitra demo.
- `bun run db:seed:demo` — **seed demo lengkap**, membuat akun TPI dari env sekaligus 7 mitra demo,
  8 demand demo, dan 7 akun mitra demo (`bahari@avisa.demo`, dst.) memakai `DEMO_MITRA_PASSWORD`
  dari `backend/.env`.

Email Google yang cocok `SEED_TPI_EMAIL` otomatis ber-role `pelelang` saat Google OAuth aktif.
Registrasi publik dimatikan.

## Agent dan approval gate

- Scope kapabilitas agent terkunci di [AGENT.md](AGENT.md): distribute, communicate, lock deal, adapt.
- Semua aksi agent lewat 22 tool agent di `ai-service/src/agent/tools/` yang memanggil endpoint
  backend. Angka (kilo, harga, batas nego, kapasitas, kesegaran) lahir dari domain di backend,
  bukan dari LLM.
- Approval gate di kode server: `POST /api/allocations/:id/approve` (pelelang) dan
  `POST /api/allocations/:id/offers/send` menolak alokasi `draft` dengan `409 APPROVAL_GATE_LOCKED`.
- Klaim mitra soal izin pelelang tidak pernah jadi izin: field `approved_by_pelelang` sudah
  dihapus dari `/api/offers/:id/respond` (ditolak `400`), dan tool `offers.respond` tidak punya input itu.
- Nego di luar batas izin menyimpan harga/kilo nego dan naik ke pelelang; keputusan manusia
  lewat `POST /api/offers/:id/approve-negotiation` (`{decision, confirm:true}`) yang mengunci deal
  di harga nego. Agent punya 22 tool operasional; 6 keputusan manusia
  (`allocation.approve`, `batch.downgrade`, `deals.settle`, `deals.cancel`, `deals.pay`,
  `report.closeDay`) tidak pernah dikirim ke LLM.
- Batas agent: 16 langkah, 4 tool call/langkah, `AGENT_MAX_TOOL_CALLS` (24/run),
  `AGENT_MAX_TOKENS_PER_RUN` (50000), cache bacaan, idempotensi per run, kill switch `AGENT_ENABLED=0`.
- Rate limit: login gagal 5/15 menit, `/api/agent/run` 10/5 menit per user + 3 bersamaan,
  intake/expire 30/menit; `Idempotency-Key` opsional untuk request mutasi.
- Semua detail + cara verifikasi ada di [GUARDRAILS.md](GUARDRAILS.md).

## WhatsApp asli (WAHA engine `GOWS`)

Default dev `WA_MODE=simulated` (pesan cuma dicatat di tabel `outbox`). Untuk pengiriman nyata via
container WAHA (`devlikeapro/waha:gows`):

```bash
docker compose -f docker-compose.dev.yml --env-file backend/.env up -d waha
cd backend
bun scripts/wa-set-phone.ts partner-pasar-segar 6285143396221   # bind nomor mitra
# Pastikan sesi `default` sudah WORKING di http://127.0.0.1:3008/dashboard, lalu:
WA_MODE=waha bun run dev
```

- Sesi disimpan di volume Docker `avisa-waha-sessions:/app/.sessions` (persisten lintas restart).
- Pesan masuk tiba lewat webhook `POST /api/wa/webhook` (diverifikasi HMAC-SHA512 `X-Webhook-Hmac`
  memakai `WAHA_WEBHOOK_SECRET`), sedangkan pesan keluar dikirim via `POST /api/sendText` dengan
  header `X-Api-Key`.
- `WA_PELELANG_PHONE` hanya benih awal nomor LPI ke database `wa_accounts`; kelola daftar nomor
  selanjutnya lewat API `/api/wa/pelelang-phones` atau `scripts/pelelang-phones.ts`.
- `SCHEDULER_INTERVAL_MS` (default 15000) mengatur irama kedaluwarsa, pengingat, dan kirim outbox;
  `WA_REMINDER_MINUTES` (default 15) jarak pengingat sebelum deadline; `WA_SEND_INTERVAL_MS`
  (default 1500) jeda antar pesan.
- Pesan mitra masuk diproses lewat `handleInboundMessage`: balasan bebas bahasanya dipahami
  ai-service (`POST /reply/parse`, fallback deterministik kalau LLM mati). Format yang disarankan:
  `YA / TOLAK / NEGO <harga>`, tambahkan `#kode` kalau ada lebih dari satu penawaran aktif.
- Simulasi lokal tanpa WAHA:
  `bun run wa:sim --from 6285143396221 --text "ya saya ambil #a3f9c1"`.
- Pesan masuk diproses `handleWhatsAppMessage` (`src/modules/wa/inbound.ts`): nomor mitra
  (`partners.phone`) atau pelelang (`wa_accounts`) dikenali lewat direktori;
  balasan penawaran (`YA/TOLAK/NEGO/#kode`) tetap deterministik tanpa LLM; pesan bebas lainnya
  diteruskan ke agent atas nama aktor nomor itu (token aktor `x-actor-token`, TTL 5 menit,
  scoping mitra tetap di backend) dengan riwayat 8 giliran terakhir sebagai konteks.
  Contoh: `laporan hari ini` (pelelang), `cek piutang saya` (mitra), `bantuan` (tanpa LLM).
  Nomor belum terverifikasi → `wa_accounts.status='pending'` (OTP menyusul lewat adapter).
- Voice note WhatsApp: diunduh dari `/api/files/` milik `WAHA_BASE_URL` (khusus nomor terdaftar)
  lalu ditranskripsi ai-service (`POST /intake/audio`, STT lokal TinyASR in-process WASM — audio
  tidak keluar server; fallback Groq Whisper opsional via `STT_PROVIDER=groq`) dan diteruskan ke
  alur yang sama seperti pesan ketik (mitra: bisa berisi balasan penawaran; pelelang: intake/agent).
  Uji tanpa nomor asli: `bun run wa:sim --from 6281299998888 --audio /path/pesan.m4a`.
- Foto nota timbangan via WhatsApp: foto (`image/jpeg|png|webp`, maks 5 MB) dari nomor pelelang
  diunduh dari `/api/files/` lalu di-OCR ai-service (`POST /intake/image`, GLM-OCR di llama.cpp)
  dan teksnya masuk alur pesan ketik/agent seperti voice note. Dibatasi: `WA_IMAGE_ENABLED=0`
  mematikannya, rate limit 5 foto/menit per nomor (`RATE_LIMITS.waImage`), kuota harian
  `WA_IMAGE_DAILY_MAX` (default 30), dan nomor mitra ditolak (`PHOTO_ROLE_REPLY`). Gambar lain
  (sticker, gif, video) dilewati.
- Aksi yang hanya boleh diputuskan manusia (approve alokasi, settle, catat pelunasan, batal deal,
  turun grade, tutup hari): agent memanggil `action.request` untuk menyiapkan konfirmasi
  (`wa_pending_actions`, berlaku 10 menit), lalu Bapak/Ibu cukup membalas **YA** atau **BATAL**
  di chat (tanpa kode). Kalau ada lebih dari satu yang menunggu, sebut nomornya atau kata kuncinya,
  mis. `ya yang alokasi`. Balasan YA menjalankan aksi itu sebagai keputusan manusia dan tercatat
  di `events`.

## Kebutuhan mitra dan harga pengepul

Tiap mitra punya kebutuhan harian di tabel `partner_demands` (spesies, grade, kg/hari, plafon
harga). Alokasi memakai kebutuhan itu plus sisa kapasitas hari ini, jadi mitra yang kebutuhannya
beda (resto, UMKM, pengolah abon) dilayani sesuai porsinya.

- Batch bisa membawa harga minta pengepul (`ask_price_per_kg` di HTTP). Mitra hanya ditawari
  kalau plafonnya masih di atas harga itu, dan harga penawaran (serta batas nego) memakai harga
  minta itu. Tanpa `ask_price_per_kg`, harga penawaran disusun dari harga dasar mitra dengan dua
  pembanding: **harga kemarin** (kemarin lebih rendah → harga ikut turun, kemarin lebih tinggi →
  ditahan di harga dasar) dan **harga tengkulak** (tidak pernah di bawah `tengkulak × 1,05`).
  Mitra yang batas bawah tengkulaknya di atas plafonnya tidak ditawari.
- Lihat papan kebutuhan: `GET /api/demands`; supply hari ini beserta kesegaran: `GET /api/supply`.
  Ubah kebutuhan: `POST /api/demands`.
- Tool agent yang sama: `supply.list` dan `demand.list`, dipakai sebelum `allocation.plan`.

## Kapasitas dan transaksi

Kapasitas mitra dihitung per hari (Asia/Jakarta) lintas alokasi: draft, offer aktif
(`sent`/`negotiating`), dan deal hari ini mengikat kapasitas; offer `rejected`/`expired`
membebaskannya. Reservasi stok diputuskan database (`SELECT ... FOR UPDATE` pada batch) di dalam
transaksi, bukan oleh LLM, jadi dua mitra yang bilang "ambil" bersamaan tidak bisa dapat batch
yang sama.

## Konfigurasi penting

| Env                               | Default | Fungsi                                                                                            |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `AGENT_ENABLED`                   | `1`     | Kill switch agent; `0` → `/api/agent/run` 503 `AGENT_DISABLED`                                    |
| `AGENT_DAILY_MAX_RUNS`            | `200`   | Kuota harian run agent per user                                                                   |
| `AGENT_TRACE_RETENTION_DAYS`      | `30`    | Retensi `agent_trace`, dibersihkan scheduler (`0` = tidak dibersihkan)                            |
| `ALLOCATION_AUTO_APPROVE_MINUTES` | `0`     | Aturan cadangan pelelang diam; default **mati**, isi menit untuk mengaktifkan                     |
| `AUTO_DOWNGRADE_ENABLED`          | `1`     | Deteksi mutu jatuh otomatis: grade A yang kesegarannya habis turun ke B dan dialihkan ke pengolah |
| `DEAL_HOLD_TIMEOUT_MINUTES`       | `120`   | Batas waktu reservasi deal terkunci; `0` = tanpa batas waktu                                      |
| `DEAL_OVERDUE_DAYS`               | `1`     | Umur piutang (hari) sebelum deal dianggap menunggak di daftar deal & laporan                      |
| `NODE_ENV=production`             | —       | Menolak start bila secret default/demo seed/internal key kosong/CORS localhost                    |

Di `ai-service`: `AGENT_MAX_TOOL_CALLS` (24), `AGENT_MAX_TOKENS_PER_RUN` (50000), `AI_SERVICE_KEY`
(wajib ≥ 32 karakter saat produksi; perbandingan `timingSafeEqual`), `HOST` (default `127.0.0.1`).
