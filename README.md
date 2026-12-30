# Avisa

Agent alokasi hasil tangkapan untuk TPI/koperasi nelayan. Pelelang input batch sekali, agent menyusun alokasi ke kapasitas mitra, pelelang approve, agent mengeksekusi penawaran, nego, dan redistribusi sampai semua batch teralokasi atau tercatat alasannya.

Status: private, tahap awal. Pembagian peran, jadwal, dan scope terkunci ada di [PROJECT.md](PROJECT.md) dan [AGENT.md](AGENT.md). Keputusan arsitektur dan aturan dependensi ada di [ARCHITECTURE.md](ARCHITECTURE.md).

Repo ini tiga komponen + satu spec:

```text
backend/     (:3000)  Elysia + Drizzle + MySQL + Better Auth, domain & state machine, worker WhatsApp
ai-service/  (:3001)  LLM, STT, parser intake/balasan, orkestrasi agent (16 tool) — tanpa akses DB
frontend/    (:5173)  React 19 + Vite + Tailwind, board pelelang & halaman mitra
api-spec/             SSOT kontrak API v1 (envelope + snake_case), generator & validator
```

Batas penting: `ai-service` hanya memanggil `backend` lewat HTTP (`BACKEND_URL`), dan `frontend`
hanya memanggil `backend`. Tidak ada komponen yang memanggil `ai-service` langsung kecuali backend.

## Jalanin lokal

Butuh Bun dan MySQL/MariaDB.

```bash
docker compose up -d mysql

# 1. backend
cd backend
cp .env.example .env          # isi BETTER_AUTH_SECRET, DB_PASSWORD, AI_SERVICE_URL
bun install
bun run db:migrate && bun run db:seed
bun run dev                   # http://localhost:3000

# 2. ai-service (terminal lain)
cd ai-service
cp .env.example .env          # isi LLM_API_KEY kalau mau LLM asli (Groq default)
bun install
bun run dev                   # http://localhost:3001

# 3. frontend (terminal lain)
cd frontend
cp .env.example .env
bun install
bun run dev                   # http://localhost:5173
```

Demo dan skenario agent (butuh backend + ai-service hidup):

```bash
cd backend
bun run demo                  # demo end to end dikemudikan agent: goal, task, thinking, tool, laporan
bun run scenarios             # enam skenario agent lawan LLM asli
bun run check                 # oxlint, prettier, tsc, bun test
```

Tanpa `LLM_API_KEY`, parse intake, balasan mitra, dan demo jalan lewat fallback deterministik dan
menulis jujur titik fallback-nya. Dengan key Groq di `ai-service/.env`
(`LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-20b`), agent memilih
dan memanggil tool sendiri. Log goal, task list, thinking, dan tool call tiap run tersimpan di
tabel `agent_runs`/`agent_trace` milik backend dan bisa dibaca lewat
`GET /api/agent/trace` atau `GET /api/agent/trace?run_id=<id>`.

Tier gratis Groq kena rate limit 10 RPM / 8000 TPM dan kuota harian 100 request per model. Client
menunggu dan mengulang otomatis saat 429; kalau kuota satu model habis, ganti model lewat env
tanpa ubah kode, misalnya `LLM_MODEL=openai/gpt-oss-120b bun run demo`.

Test database di `bun test` (backend) di-skip kalau MySQL/MariaDB tidak hidup, jadi pastikan
DB jalan sebelum percaya hasil test. `ai-service` tidak butuh DB untuk test.

API spec lengkap di [api-spec/](api-spec/): `bun run api-spec/scripts/generate.ts` lalu
`bun run api-spec/scripts/validate.ts`. Collection Bruno ada di `api-spec/backend/bruno/` dan
`api-spec/ai-service/bruno/`, urut mengikuti skenario demo.

## Akun demo

`bun run db:seed` di backend membuat akun Better Auth sintetis (password `demo1234`):
`pelelang@avisa.demo` untuk role pelelang, dan akun mitra seperti `bahari@avisa.demo`
(`partner-resto-bahari`). Registrasi publik dimatikan.

## Agent dan approval gate

- Scope kapabilitas agent terkunci di [AGENT.md](AGENT.md): distribute, communicate, lock deal, adapt.
- Semua aksi agent lewat 16 tool di `ai-service/src/agent/tools/` yang memanggil endpoint
  backend. Angka (kilo, harga, batas nego, kapasitas, kesegaran) lahir dari domain di backend,
  bukan dari LLM.
- Approval gate di kode server: `POST /api/allocations/:id/approve` (pelelang) dan
  `POST /api/allocations/:id/offers/send` menolak alokasi `draft` dengan `409 APPROVAL_GATE_LOCKED`.
- Klaim mitra soal izin pelelang tidak pernah jadi izin: `approved_by_pelelang` dari mitra
  dipaksa `false` di server, dan tool `offers.respond` menolak flag itu untuk run non-pelelang.
- Nego di luar batas izin menyimpan harga/kilo nego dan naik ke pelelang; approval pelelang
  mengunci deal di harga nego itu.

## WhatsApp asli (Baileys)

Default `WA_MODE=simulated` (pesan cuma dicatat di tabel `outbox`). Untuk pengiriman nyata:

```bash
cd backend
bun scripts/wa-pair.ts 62812xxxxxxx        # pairing sekali, kode 8 karakter (atau QR tanpa argumen)
bun scripts/wa-set-phone.ts partner-pasar-segar 6285143396221   # bind nomor mitra
WA_MODE=baileys bun run dev                # server + worker WhatsApp + scheduler
```

- Sesi disimpan di `.wa-auth/session.db` (SQLite, gitignored); perlakukan seperti kunci pribadi.
- Test dua nomor: pairing nomor mitra ke folder terpisah dengan `WA_AUTH_DIR=.wa-auth-partner`,
  lalu balas penawaran dari sesi itu memakai `scripts/wa-send-as.ts`.
- Kalau egress wajib lewat proxy HTTP CONNECT, set `WA_PROXY_URL` atau `HTTPS_PROXY`;
  Baileys memakainya untuk WebSocket dan fetch.
- `WA_PELELANG_PHONE` menerima notifikasi "butuh keputusan" saat mitra nego di luar batas izin.
- `SCHEDULER_INTERVAL_MS` (default 15000) mengatur irama kedaluwarsa, pengingat, dan kirim outbox;
  `WA_REMINDER_MINUTES` (default 15) jarak pengingat sebelum deadline; `WA_SEND_INTERVAL_MS`
  (default 1500) jeda antar pesan.
- Pesan mitra masuk diproses lewat `handleInboundMessage`: balasan bebas bahasanya dipahami
  ai-service (`POST /reply/parse`, fallback deterministik kalau LLM mati). Format yang disarankan:
  `YA / TOLAK / NEGO <harga>`, tambahkan `#kode` kalau ada lebih dari satu penawaran aktif.
- Script bantu: `bun scripts/wa-send-test.ts partner-pasar-segar "teks"`,
  `bun scripts/wa-listen.ts 120 --no-llm`, `bun scripts/wa-simulate-inbound.ts 6285143396221 "ya saya ambil #a3f9c1"`.

## Kebutuhan mitra dan harga pengepul

Tiap mitra punya kebutuhan harian di tabel `partner_demands` (spesies, grade, kg/hari, plafon
harga). Alokasi memakai kebutuhan itu plus sisa kapasitas hari ini, jadi mitra yang kebutuhannya
beda (resto, UMKM, pengolah abon) dilayani sesuai porsinya.

- Batch bisa membawa harga minta pengepul (`ask_price_per_kg` di HTTP). Mitra hanya ditawari
  kalau plafonnya masih di atas harga itu, dan harga penawaran (serta batas nego) memakai harga
  minta itu. Tanpa `ask_price_per_kg`, harga dasar mitra yang dipakai.
- Lihat papan kebutuhan: `GET /api/demands`; supply hari ini beserta kesegaran: `GET /api/supply`.
  Ubah kebutuhan: `POST /api/demands`.
- Tool agent yang sama: `supply.list` dan `demand.list`, dipakai sebelum `allocation.plan`.

## Kapasitas dan transaksi

Kapasitas mitra dihitung per hari (Asia/Jakarta) lintas alokasi: draft, offer aktif
(`sent`/`negotiating`), dan deal hari ini mengikat kapasitas; offer `rejected`/`expired`
membebaskannya. Reservasi stok diputuskan database (`SELECT ... FOR UPDATE` pada batch) di dalam
transaksi, bukan oleh LLM, jadi dua mitra yang bilang "ambil" bersamaan tidak bisa dapat batch
yang sama.
