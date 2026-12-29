# Arsitektur Avisa

Keputusan terkunci: **monolith modular, satu bahasa TypeScript, satu package, satu deploy.** Bukan microservice, bukan engine Python terpisah.

## Tech stack

- **Runtime**: Bun
- **Frontend**: React + Vite (SPA), React Router mode library, Zustand buat state client, Axios buat panggil API
- **Backend**: Elysia, validasi Zod
- **Auth**: Better Auth, email dan password, role `pelelang` dan `mitra`, session cookie
- **Database**: MySQL, ORM Drizzle, migrasi drizzle-kit
- **Lint**: oxlint
- **LLM**: fetch ke endpoint OpenAI-compatible, provider bisa diganti lewat env. Speech-to-text lewat API, input ketik selalu jadi fallback.

Catatan pilihan:

- React Router dipakai sebagai router SPA, bukan framework mode SSR. Backend-nya sudah Elysia, tidak perlu dua server.
- Better Auth di-mount di Elysia pada `/api/auth/*`, adapter Drizzle provider `mysql`. Tabel auth hasil generate CLI masuk schema Drizzle yang sama.
- Schema Zod di `src/shared` dipakai dua kali: validasi body route dan validasi input tool agent. Satu definisi, tidak drift.
- Axios satu instance dengan `withCredentials`, cookie session Better Auth ikut terkirim.
- MySQL berarti deploy butuh instance MySQL dan `DATABASE_URL` di env. Lokal cukup docker compose satu service MySQL.

Tidak dipakai: LangChain/LangGraph (loop agent pendek, tulis sendiri biar trace terkontrol), Redis/queue (poller baca state database cukup), Python (baru masuk kalau ada forecasting, optimasi OR-Tools, atau grading kesegaran pakai computer vision).

## Struktur codebase

```text
src/
  client/            React SPA
    main.tsx         entry, mount router
    router.tsx       definisi route
    pages/           login, board pelelang, detail alokasi, laporan, halaman mitra
    components/      komponen UI bersama
    stores/          Zustand store
    lib/             api.ts (Axios), auth-client.ts (Better Auth)
  server/            Elysia
    index.ts         entry, serve build client dan /api
    auth.ts          instance Better Auth
    routes/          partners, batches, allocations, offers, deals, reports
  agent/             loop agent, tools registry, prompt, guardrail, trace
  domain/            allocation, freshness, pricing, reservation (murni, gampang dites)
  db/                schema.ts (Drizzle MySQL), index.ts, seed.ts, migrations/
  shared/            schema Zod dan tipe bersama frontend dan backend
tests/               test domain dan agent
api-collection/      spec API Bruno
```

Satu `package.json`. Dev: Vite jalan sendiri dan proxy `/api` ke Elysia. Production: Elysia serve hasil build client sekalian, jadi satu proses dan satu domain, cookie auth tidak kena masalah cross-origin.

## Aturan main

1. **LLM tidak pernah sentuh database.** LLM parse input, memahami nego, dan memilih di antara opsi valid. Semua aksi lewat tools, yaitu fungsi TypeScript bertipe yang memanggil domain langsung in-process, bukan lewat route HTTP.
2. **Angka lahir dari domain, bukan LLM.** Alokasi kilo, harga, jam kesegaran, dan batas izin dihitung deterministik di `src/domain`. LLM boleh mengusulkan, domain yang memutuskan valid atau tidak.
3. **State machine di database.** Status batch, alokasi, penawaran, dan deal tersimpan di MySQL, jadi loop adapt (mitra diam, menolak, mutu turun) tetap jalan walau server restart. Poller sederhana mengecek penawaran yang lewat batas waktu lalu memicu redistribusi.
4. **Reservasi stok lewat transaksi MySQL.** Dua mitra bilang "ambil" bersamaan tidak boleh dapat batch yang sama: transaksi InnoDB dengan `SELECT ... FOR UPDATE` pada baris batch. Ini keputusan database, bukan LLM.
5. **Approval gate dan auth di server.** Tidak ada penawaran terkirim dan stok terkunci sebelum pelelang approve. Route pelelang dan mitra dipisah role Better Auth, mitra hanya bisa respons penawaran miliknya. Klaim mitra soal izin pelelang tidak pernah dianggap izin.
6. **Semua tool call tercatat** di tabel trace, biar demo dan juri bisa lihat agent benar-benar kerja, bukan sulap.

## Entitas data

Tabel domain: `partners` (mitra dan kapasitas), `batches`, `allocations` (rencana dan status approval), `offers` (penawaran ke mitra dan responsnya), `deals` (deal terkunci dan piutang), `agent_trace`. Di luar itu tabel auth bawaan Better Auth: `user`, `session`, `account`, `verification`, dengan tambahan field `role` dan `partnerId` di `user`.

Status inti:

- Batch: `draft` -> `confirmed` -> `allocated` / `expired`
- Alokasi: `draft` -> `approved` -> `done`
- Penawaran: `sent` -> `accepted` / `rejected` / `negotiating` / `expired`
- Deal: `locked` -> `settled` / `cancelled`

## Kontrak antar peran

Peran A pegang `src/agent` dan `src/domain`. Peran B pegang `src/client`, `src/server`, dan `src/db`. Ketemunya di tiga tempat: definisi tools, schema Zod di `src/shared`, dan API spec di `api-collection/`. Tidak ada yang menunggu service sebelah jadi.

API spec: buka folder `api-collection/` di Bruno, urutan request-nya mengikuti skenario demo.
