# Avisa

Agent alokasi hasil tangkapan untuk TPI/koperasi nelayan. Pelelang input batch sekali, agent menyusun alokasi ke kapasitas mitra, pelelang approve, agent mengeksekusi penawaran, nego, dan redistribusi sampai semua batch teralokasi atau tercatat alasannya.

Status: private, tahap awal. Pembagian peran, jadwal, dan scope terkunci ada di [PROJECT.md](PROJECT.md) dan [AGENT.md](AGENT.md).

Dokumen: [PROJECT.md](PROJECT.md) jadwal dan pembagian peran, [AGENT.md](AGENT.md) scope kemampuan agent terkunci, [ARCHITECTURE.md](ARCHITECTURE.md) keputusan monolith modular, struktur, dan aturan dependensi, [api-collection/](api-collection/) spec API buat Bruno.

## Jalanin lokal

Butuh Bun dan MySQL/MariaDB.

```bash
docker compose up -d mysql   # atau MariaDB lokal
cp .env.example .env         # isi LLM_API_KEY kalau mau LLM asli (Groq default)
bun install
bun run db:migrate
bun run db:seed
bun run demo                 # demo end to end dikemudikan agent: goal, task, thinking, tool, laporan
bun run scenarios            # enam skenario agent lawan LLM asli
bun run dev                  # API di http://localhost:3000
bun run check                # oxlint, prettier, tsc, bun test
```

Tanpa `LLM_API_KEY`, parse intake dan nego jalan lewat fallback deterministik, dan demo
menulis jujur titik fallback-nya. Dengan key Groq sendiri di `.env`
(`LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-20b`),
demo dan skenario jalan lawan LLM asli. Log goal, task list, thinking, dan tool call
tiap run tersimpan di tabel `agent_runs` dan `agent_trace`, bisa dibaca di
`GET /api/agent/trace` atau `GET /api/agent/trace?runId=<id>`.
Tier gratis Groq kena rate limit 10 RPM / 8000 TPM dan kuota harian 100 request per
model. Client menunggu dan mengulang otomatis saat 429, jadi demo bisa makan waktu
beberapa menit. Kalau kuota harian satu model habis, ganti model lewat env tanpa ubah
kode, misalnya `LLM_MODEL=openai/gpt-oss-120b bun run demo`.
Kapasitas mitra dihitung per hari lintas alokasi: draft, offer aktif, dan deal hari ini
mengikat kapasitas, jadi intake berikutnya tidak mengalokasikan mitra yang sudah penuh.
WhatsApp: default `WA_MODE=simulated` (pesan cuma dicatat di tabel `outbox`). Untuk pengiriman
nyata pakai Baileys, lihat bagian di bawah.
Board React dan auth Better Auth bagian peran B, belum ada di repo ini.
Test database di `bun test` di-skip kalau MySQL/MariaDB tidak hidup, jadi pastikan
`bun run db:migrate` dan DB jalan sebelum percaya hasil test.
API spec lengkap di [api-collection/](api-collection/), urutan request mengikuti skenario demo.

## WhatsApp asli (Baileys)

Default-nya simulasi supaya test dan demo darurat tidak butuh nomor hidup. Untuk mode nyata:

```bash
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
  `WA_REMINDER_MINUTES` (default 15) jarak pengingat sebelum deadline; `WA_SEND_INTERVAL_MS` (default 1500) jeda antar pesan.
- Pesan mitra masuk diproses lewat `handleInboundMessage`: balasan bebas bahasanya dipahami LLM
  (fallback deterministik kalau LLM mati). Format yang disarankan tercantum di pesan penawaran:
  `YA / TOLAK / NEGO <harga>`, tambahkan `#kode` kalau ada lebih dari satu penawaran aktif.
- Script bantu: `bun scripts/wa-send-test.ts partner-pasar-segar "teks"` (uji kirim),
  `bun scripts/wa-listen.ts 120 --no-llm` (dengar pesan masuk tanpa scheduler),
  `bun scripts/wa-simulate-inbound.ts 6285143396221 "ya saya ambil #a3f9c1"` (uji inbound tanpa WhatsApp).
- Batasan saat ini: `getMessage` belum diisi (balasan retry receipt setelah restart bisa
  "Waiting for this message"), dan `WA_SEND_INTERVAL_MS` belum membatasi laju per nomor secara ketat.

## Kebutuhan mitra dan harga pengepul

Tiap mitra punya kebutuhan harian di tabel `partner_demands` (spesies, grade, kg/hari, plafon
harga). Alokasi memakai kebutuhan itu plus sisa kapasitas hari ini, jadi mitra yang
kebutuhannya beda (resto, UMKM, pengolah abon) dilayani sesuai porsinya.

- Batch bisa membawa harga minta pengepul: `POST /api/batches` dengan `askPricePerKg`. Mitra
  hanya ditawari kalau plafonnya masih di atas harga itu, dan harga penawaran (serta batas
  nego) memakai harga minta itu. Tanpa `askPricePerKg`, perilakunya sama seperti sebelumnya
  (harga dasar mitra).
- Lihat papan kebutuhan: `GET /api/demands`, supply hari ini: `GET /api/supply`.
  Ubah kebutuhan: `POST /api/demands` (`partnerId`, `species` atau `null`, `grade`,
  `kgPerDay`, `maxPricePerKg`).
- Tool agent yang sama: `supply.list` dan `demand.list`, dipakai sebelum `allocation.plan`
  supaya agent bisa "cek supply, cek kebutuhan mitra, susun rencana, tunggu approval".
- Seed demo menambah Pengolah Abon dan UMKM Sambal (grade B, kapasitas lebih kecil) beserta
  kebutuhannya; mitra demo lama tetap dapat porsi yang sama seperti sebelumnya.

