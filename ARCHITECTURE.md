# Arsitektur Avisa

Keputusan terkunci: **monolith modular, satu bahasa TypeScript.** Bukan microservice, bukan engine Python terpisah. Struktur folder di bawah masih usulan buat didiskusikan tim, tapi batas modulnya yang dikunci.

## Stack

- Bun + TypeScript buat semuanya
- Elysia buat route HTTP
- Solid + Vite buat web UI pelelang dan mitra
- SQLite (`bun:sqlite`) buat data dan state agent
- LLM lewat fetch ke endpoint OpenAI-compatible, provider bisa diganti lewat env
- Speech-to-text lewat API, input ketik selalu jadi fallback

Tidak dipakai: LangChain/LangGraph (loop agent pendek, tulis sendiri biar trace terkontrol), Redis/queue (poller baca state database cukup), Python (baru masuk kalau ada forecasting, optimasi OR-Tools, atau grading kesegaran pakai computer vision).

## Modul

```text
src/agent/    loop agent, tools registry, prompt, guardrail, trace
src/domain/   allocation, freshness, pricing, reservation (murni, gampang dites)
src/server/   route HTTP, tipis, cuma pintu masuk UI dan webhook
src/db/       schema dan query SQLite
src/client/   web UI
```

## Aturan main

1. **LLM tidak pernah sentuh database.** LLM parse input, memahami nego, dan memilih di antara opsi valid. Semua aksi lewat tools, yaitu fungsi TypeScript bertipe yang memanggil domain langsung in-process, bukan lewat route HTTP.
2. **Angka lahir dari domain, bukan LLM.** Alokasi kilo, harga, jam kesegaran, dan batas izin dihitung deterministik di `src/domain`. LLM boleh mengusulkan, domain yang memutuskan valid atau tidak.
3. **State machine di database.** Status batch, alokasi, penawaran, dan deal tersimpan, jadi loop adapt (mitra diam, menolak, mutu turun) tetap jalan walau server restart. Poller sederhana mengecek penawaran yang lewat batas waktu lalu memicu redistribusi.
4. **Reservasi stok lewat transaksi SQLite.** Dua mitra bilang "ambil" bersamaan tidak boleh dapat batch yang sama. Ini keputusan database, bukan LLM.
5. **Approval gate di server.** Tidak ada penawaran terkirim dan stok terkunci sebelum pelelang approve. Klaim mitra soal izin pelelang tidak pernah dianggap izin.
6. **Semua tool call tercatat** di tabel trace, biar demo dan juri bisa lihat agent benar-benar kerja, bukan sulap.

## Entitas data

Cukup enam tabel: `partners` (mitra dan kapasitas), `batches`, `allocations` (rencana dan status approval), `offers` (penawaran ke mitra dan responsnya), `deals` (deal terkunci dan piutang), `agent_trace`.

Status inti:

- Batch: `draft` -> `confirmed` -> `allocated` / `expired`
- Alokasi: `draft` -> `approved` -> `done`
- Penawaran: `sent` -> `accepted` / `rejected` / `negotiating` / `expired`
- Deal: `locked` -> `settled` / `cancelled`

## Kontrak antar peran

Peran A pegang `src/agent` dan `src/domain`. Peran B pegang `src/server`, `src/db`, dan `src/client`. Ketemunya di dua tempat: definisi tools (A yang menentukan, B tidak perlu tahu isi LLM) dan API spec di `api-collection/` (kontrak route buat UI). Tidak ada yang menunggu service sebelah jadi.

API spec: buka folder `api-collection/` di Bruno, urutan request-nya mengikuti skenario demo.
