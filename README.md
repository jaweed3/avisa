# Avisa

Agent alokasi hasil tangkapan untuk TPI/koperasi nelayan. Pelelang input batch sekali, agent menyusun alokasi ke kapasitas mitra, pelelang approve, agent mengeksekusi penawaran, nego, dan redistribusi sampai semua batch teralokasi atau tercatat alasannya.

Status: private, tahap awal. Pembagian kerja dan scope terkunci ada di [PM.md](PM.md).

Dokumen: [PM.md](PM.md) pembagian kerja, [AGENT.md](AGENT.md) scope kemampuan agent terkunci, [ARCHITECTURE.md](ARCHITECTURE.md) keputusan monolith modular dan stack, [api-collection/](api-collection/) spec API buat Bruno.

## Jalanin lokal

Butuh Bun dan MySQL/MariaDB.

```bash
docker compose up -d mysql   # atau MariaDB lokal
cp .env.example .env         # isi LLM_API_KEY kalau mau LLM asli (Groq default)
bun install
bun run db:migrate
bun run db:seed
bun run demo                 # skenario demo end to end, fake LLM kalau tanpa key
bun run dev                  # API di http://localhost:3000
bun run check                # oxlint, prettier, tsc, bun test
```

Tanpa `LLM_API_KEY`, parse intake dan nego jalan lewat fallback deterministik.
WhatsApp masih outbox simulasi (status `simulated`), belum Baileys asli.
Board React dan auth Better Auth bagian peran B, belum ada di repo ini.
API spec lengkap di [api-collection/](api-collection/), urutan request mengikuti skenario demo.
