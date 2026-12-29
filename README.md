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
WhatsApp masih outbox simulasi (status `simulated`), belum Baileys asli.
Board React dan auth Better Auth bagian peran B, belum ada di repo ini.
Test database di `bun test` di-skip kalau MySQL/MariaDB tidak hidup, jadi pastikan
`bun run db:migrate` dan DB jalan sebelum percaya hasil test.
API spec lengkap di [api-collection/](api-collection/), urutan request mengikuti skenario demo.
