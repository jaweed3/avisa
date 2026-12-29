# Arsitektur Avisa

Keputusan terkunci: **monolith modular, satu bahasa TypeScript, satu package, satu deploy.** Bukan microservice, bukan engine Python terpisah.

## Tech stack

- **Runtime**: Bun
- **Frontend**: React + Vite (SPA), React Router mode library, Zustand buat state client, Axios buat panggil API — belum ada di repo, bagian peran B
- **Backend**: Elysia, validasi Zod
- **Auth**: Better Auth, email dan password, role `pelelang` dan `mitra`, session cookie — belum ada di repo, bagian peran B
- **Database**: MySQL, ORM Drizzle, migrasi lewat DDL idempoten di `src/infra/db/migrate.ts`
- **Lint**: oxlint, format prettier, tipe `tsc --noEmit`
- **LLM**: fetch ke endpoint OpenAI-compatible, provider bisa diganti lewat env. Speech-to-text lewat API, input ketik selalu jadi fallback.

Catatan pilihan:

- React Router dipakai sebagai router SPA, bukan framework mode SSR. Backend-nya sudah Elysia, tidak perlu dua server.
- Better Auth di-mount di Elysia pada `/api/auth/*`, adapter Drizzle provider `mysql`. Tabel auth hasil generate CLI masuk schema Drizzle yang sama.
- Schema Zod di `src/shared` dipakai dua kali: validasi body route dan validasi input tool agent. Satu definisi, tidak drift.
- Axios satu instance dengan `withCredentials`, cookie session Better Auth ikut terkirim.
- MySQL berarti deploy butuh instance MySQL dan `DATABASE_URL` di env. Lokal cukup docker compose satu service MySQL atau MariaDB lokal.
- Migrasi pakai DDL idempoten di `src/infra/db/migrate.ts` (`CREATE TABLE IF NOT EXISTS` plus `ALTER` yang menoleransi kolom/index yang sudah ada), belum drizzle-kit. `schema.ts` dan `migrate.ts` diubah bersamaan.

## Struktur codebase

```text
src/
  server/            adaptor HTTP
    index.ts         entry, AUTO_MIGRATE/seed, listen
    routes/index.ts  semua route /api, onError memetakan error domain ke status HTTP
  agent/             adaptor LLM, tidak pernah menyusun SQL sendiri
    loop.ts          loop tool calling, memancarkan goal/task/thinking/tool/final
    policy.ts        guardrail di kode: role, approval gate, kepemilikan offer
    registry.ts      defineTool, skema tool untuk LLM
    trace.ts         pencatat goal/task/thinking/tool call (gagal DB tidak menjatuhkan loop)
    tools/           satu file per domain: intake, allocation, offers, deals, report
  modules/           use case + aturan domain, pemilik transaksi
    allocation/      allocate.ts dan freshness.ts (murni, gampang dites), service.ts
    offers/          state.ts (state machine), service.ts, redistribute.ts, outcome.ts
    deals/           service.ts (reservasi stok, settle)
    intake/          parse.ts, service.ts
    reporting/       service.ts
    partners/        service.ts
    agent-log/       service.ts (baca run dan trace)
  infra/             driver keluar
    db/
      client.ts      pool dan getDb()
      schema.ts      tabel Drizzle
      migrate.ts     DDL idempoten
      seed.ts        mitra demo
      types.ts       Executor = Db | Tx
      repo/          satu file per agregat: partners, batches, allocations, offers,
                     deals, events, agent, report, outbox, plus mappers
    llm/             client OpenAI-compatible dan STT Groq
    whatsapp/        simulated.ts, NotifyPort simulasi: menulis baris outbox
  shared/            kontrak daun, cuma impor zod
    schemas.ts       schema Zod dan tipe bersama route, tool agent, dan frontend
    status.ts        status inti (offer, deal, allocation, batch)
    errors.ts        AppError dan turunannya, bawa makna HTTP
    agent.ts, id.ts
  client/            React SPA — belum ada, bagian peran B
tests/               test domain murni + test lawan database (skip kalau DB mati)
scripts/             migrate, seed, demo, scenarios, lib
api-collection/      spec API Bruno, urut sesuai skenario demo
```

## Aturan dependensi

Arah impor hanya satu arah: `server`/`agent` → `modules` → `infra` → `shared`.

| Dari | Boleh impor | Tidak boleh |
|---|---|---|
| `shared` | zod | apa pun dari `modules`, `infra`, `agent`, `server` |
| `infra` | `shared`, drizzle, schema sendiri | `modules`, `agent`, `server` |
| `modules` | `infra/db/repo`, `shared`, modul lain sesuai daftar di bawah | `agent`, `server` |
| `agent` | `modules`, `shared`, `infra/db/repo/agent` untuk trace | aturan bisnis baru; agent cuma adaptor |
| `server` | `modules`, `shared`, `infra` untuk health dan LLM | memanggil repo langsung untuk use case |

Lintas modul yang diizinkan, sengaja dan acyclic:

```text
allocation/service → offers/service        approve langsung menerbitkan penawaran
offers/service     → deals/service         accept memicu reservasi stok
offers/service     → allocation/allocate   fungsi murni allocate dan negoFloor
```

Larangan yang harus dijaga: `offers → allocation/service` (bikin siklus), `infra → modules`
(balik arah), `shared → apa pun` selain zod.

## Batas transaksi dan outbox

- Satu use case, satu transaksi. Yang dibungkus transaksi: `confirmBatches`,
  `planAllocation`, `approveAllocation` (approve + terbitkan offer + outbox), `respondOffer`
  (reject/nego/accept), `redistributeOffer`, `expireOffers` per offer, `settleDeal`.
- Baris dikunci `SELECT ... FOR UPDATE` sebelum diputuskan: `batches`, `allocations`,
  `offers`, `deals`. Dua mitra accept bersamaan diputuskan database, bukan LLM.
- Baris outbox ditulis di transaksi yang sama dengan perubahan state yang memicunya, jadi
  keputusan tersimpan berarti pesan tidak hilang. `dedupe_key` unik bikin pengiriman ulang
  idempoten. Dispatcher yang benar-benar mengirim pesan belum ada; untuk sekarang baris
  outbox berstatus `simulated` dan dibaca dari tabel.
- Error domain dari `shared/errors.ts` dipetakan sekali di `onError` route: `NotFoundError`
  404, `ConflictError` 409, `ForbiddenError` 403, `ValidationError` 400, sisanya 400.

## Aturan main

1. **LLM tidak pernah sentuh database.** LLM parse input, memahami nego, dan memilih di antara opsi valid. Semua aksi lewat tools, yaitu fungsi TypeScript bertipe yang memanggil domain langsung in-process, bukan lewat route HTTP.
2. **Angka lahir dari domain, bukan LLM.** Alokasi kilo, harga, jam kesegaran, dan batas izin dihitung deterministik di `src/modules`. LLM boleh mengusulkan, domain yang memutuskan valid atau tidak.
3. **State machine di database.** Status batch, alokasi, penawaran, dan deal tersimpan di MySQL, jadi loop adapt (mitra diam, menolak, mutu turun) tetap jalan walau server restart. `expireOffers` sudah ada dan idempoten; poller otomatis yang memanggilnya berkala belum dipasang, sekarang masih lewat endpoint dan tool agent.
4. **Reservasi stok lewat transaksi MySQL.** Dua mitra bilang "ambil" bersamaan tidak boleh dapat batch yang sama: transaksi InnoDB dengan `SELECT ... FOR UPDATE` pada baris batch. Ini keputusan database, bukan LLM.
5. **Approval gate dan auth di server.** Tidak ada penawaran terkirim dan stok terkunci sebelum pelelang approve. Auth Better Auth belum terpasang: sekarang role demo dibaca dari header `x-role` dan `x-actor-id` di satu fungsi `actor()` pada `routes/index.ts`, nanti diganti session cookie. Klaim mitra soal izin pelelang tidak pernah dianggap izin.
6. **Semua tool call tercatat** di tabel `agent_trace` (goal, task, thinking, input, output), biar demo dan juri bisa lihat agent benar-benar kerja, bukan sulap. Run yang gagal tetap tercatat di `agent_runs` dengan status `failed`.

## Entitas data

Tabel domain di `src/infra/db/schema.ts`:

- `partners` mitra dan kapasitas
- `batches` batch masuk dan statusnya
- `allocations`, `allocation_lines` rencana alokasi dan barisnya
- `offers` penawaran ke mitra, status, deadline
- `deals` deal terkunci, piutang, pembayaran
- `events` jejak audit perubahan state
- `outbox` pesan keluar simulasi (status `simulated`, `dedupe_key` unik)
- `agent_runs`, `agent_trace` log goal, task, thinking, tool call

Belum ada: tabel auth bawaan Better Auth (`user`, `session`, `account`, `verification`) dengan tambahan field `role` dan `partnerId` di `user`.

Status inti (`src/shared/status.ts`):

- Batch: `draft` -> `confirmed` -> `allocated` / `expired`
- Alokasi: `draft` -> `approved` -> `done`
- Penawaran: `sent` -> `accepted` / `rejected` / `negotiating` / `expired`
- Deal: `locked` -> `settled` / `cancelled`

## Kontrak antar peran

Peran A pegang `src/agent` dan `src/modules`. Peran B pegang `src/client`, `src/server`, dan `src/infra/db` (schema, migrate, seed). Ketemunya di tiga tempat: definisi tools di `src/agent/tools`, schema Zod di `src/shared`, dan API spec di `api-collection/`. Tidak ada yang menunggu service sebelah jadi.

API spec: buka folder `api-collection/` di Bruno, urutan request-nya mengikuti skenario demo.
