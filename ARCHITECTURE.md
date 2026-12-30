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
    demand/          demand.ts (murni: kecocokan, plafon harga, sisa kebutuhan), service.ts
    partners/        service.ts, capacity.ts (kapasitas harian lintas alokasi)
    notifications/   service.ts (antrean pesan: enqueueNotification, flushOutbox + retry)
    agent-log/       service.ts (baca run dan trace)
  infra/             driver keluar
    db/
      client.ts      pool dan getDb()
      schema.ts      tabel Drizzle
      migrate.ts     DDL idempoten
      seed.ts        mitra demo
      types.ts       Executor = Db | Tx
      repo/          satu file per agregat: partners, demands, batches, allocations, offers,
                     deals, events, agent, report, outbox, plus mappers
    llm/             client OpenAI-compatible dan STT Groq
    whatsapp/        driver WhatsApp saja: mode.ts (simulated|baileys), phone.ts,
                     transport.ts (port TextSender), baileys/ (socket.ts: pairing/QR/
                     messages.upsert -> callback, sender.ts: kirim teks)
  workers/           composition root proses latar, boleh impor modules + infra
    scheduler.ts     interval: expireOffers, pengingat deadline, flush outbox
    whatsapp.ts      socket Baileys -> handleInboundMessage, scheduler + sender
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
| `workers` | `modules`, `infra` (driver, repo, port) | aturan harga/stok sendiri; semua lewat service modul |
| `server` | `modules`, `shared`, `infra` untuk health dan LLM | memanggil repo langsung untuk use case |

Lintas modul yang diizinkan, sengaja dan acyclic:

```text
allocation/service  → offers/service        approve langsung menerbitkan penawaran
allocation/service  → partners/capacity     sisa kapasitas harian mitra
allocation/service  → demand/service        kandidat mitra dari kebutuhan + plafon harga
offers/service      → deals/service         accept memicu reservasi stok
offers/service      → allocation/allocate   fungsi murni allocate dan negoFloor
offers/redistribute → partners/capacity     alihan tidak melewati kapasitas mitra
offers/redistribute → demand/service        alihan juga mengikuti kebutuhan mitra
demand/service      → partners/capacity     sisa kebutuhan memperhitungkan pemakaian hari ini
offers/*            → notifications/service notifikasi keluar lewat antrean outbox
```

Larangan yang harus dijaga: `offers → allocation/service` (bikin siklus), `infra → modules`
(balik arah), `shared → apa pun` selain zod.

## Batas transaksi dan outbox

- Satu use case, satu transaksi. Yang dibungkus transaksi: `confirmBatches`,
  `planAllocation`, `approveAllocation` (approve + terbitkan offer + outbox), `respondOffer`
  (reject/nego/accept), `redistributeOffer`, `expireOffers` per offer, `settleDeal`.
- Baris dikunci `SELECT ... FOR UPDATE` sebelum diputuskan: `batches`, `allocations`,
  `offers`, `deals`. Dua mitra accept bersamaan diputuskan database, bukan LLM.
- Kebutuhan harian mitra ada di `partner_demands` (spesies NULL = semua spesies): kg/hari dan
  plafon harga. Sisa pemenuhan = min(sisa kapasitas harian, kg/hari - terpakai hari ini).
  Mitra yang belum punya demand aktif sama sekali tetap memakai perilaku lama (dibatasi
  kapasitas harian dan harga dasarnya), jadi data lama tidak berubah arti.
- Harga penawaran = `batches.ask_price_per_kg` kalau diisi pengepul, kalau tidak harga dasar
  mitra. Mitra hanya ditawari kalau harga itu masih di bawah plafonnya
  (min harga dasar mitra, plafon demand). Batas nego ikut harga penawaran yang dipakai.
- Kapasitas mitra per hari (Asia/Jakarta) dihitung lintas alokasi: draft hari ini,
  offer `sent`/`negotiating`, dan deal `locked`/`settled` hari ini mengikat kapasitas;
  offer `rejected`/`expired` membebaskannya. `planAllocation`, `approveAllocation`, dan
  redistribusi mengunci baris `partners` sebagai mutex kapasitas, lalu approve mengecek
  ulang sisa kapasitas sebelum offer diterbitkan.
- Baris outbox ditulis di transaksi yang sama dengan perubahan state yang memicunya, jadi
  keputusan tersimpan berarti pesan tidak hilang. `dedupe_key` unik bikin pengiriman ulang
  idempoten. `WA_MODE=simulated` (default) berhenti di tabel berstatus `simulated`;
  `WA_MODE=baileys` membuat baris `pending` yang diklaim dispatcher (`FOR UPDATE SKIP LOCKED`),
  dikirim, lalu jadi `sent`/`failed` (maks 3 percobaan) dengan `attempts`, `sent_at`, `error` tercatat.
- Pesan masuk mitra lewat WhatsApp masuk `inbound_messages` (unik per `wa_message_id`),
  dipetakan ke mitra lewat `partners.phone`, dicocokkan ke offer aktif (kode pendek `#xxxxxx`
  = 6 karakter awal id offer), lalu diproses `respondOffer` tanpa `approvedByPelelang`.
  Klaim izin pelelang di teks tidak pernah jadi izin; nego di luar batas naik ke approval pelelang.
- Nego di luar batas menyimpan `offers.negotiated_price_per_kg` dan `offers.negotiated_kg`;
  approval pelelang mengunci deal di harga dan kilo nego itu, bukan harga penawaran awal.
- Error domain dari `shared/errors.ts` dipetakan sekali di `onError` route: `NotFoundError`
  404, `ConflictError` 409, `ForbiddenError` 403, `ValidationError` 400, sisanya 400.

## Aturan main

1. **LLM tidak pernah sentuh database.** LLM parse input, memahami nego, dan memilih di antara opsi valid. Semua aksi lewat tools, yaitu fungsi TypeScript bertipe yang memanggil domain langsung in-process, bukan lewat route HTTP.
2. **Angka lahir dari domain, bukan LLM.** Alokasi kilo, harga, jam kesegaran, dan batas izin dihitung deterministik di `src/modules`. LLM boleh mengusulkan, domain yang memutuskan valid atau tidak.
3. **State machine di database.** Status batch, alokasi, penawaran, dan deal tersimpan di MySQL, jadi loop adapt (mitra diam, menolak, mutu turun) tetap jalan walau server restart. `src/workers/scheduler.ts` memanggil `expireOffers`, mengirim pengingat 15 menit sebelum deadline (sekali lewat `dedupe_key`), dan flush outbox berkala saat server hidup (`SCHEDULER=0` mematikannya).
4. **Reservasi stok lewat transaksi MySQL.** Dua mitra bilang "ambil" bersamaan tidak boleh dapat batch yang sama: transaksi InnoDB dengan `SELECT ... FOR UPDATE` pada baris batch. Ini keputusan database, bukan LLM.
5. **Approval gate dan auth di server.** Tidak ada penawaran terkirim dan stok terkunci sebelum pelelang approve. Auth Better Auth belum terpasang: sekarang role demo dibaca dari header `x-role` dan `x-actor-id` di satu fungsi `actor()` pada `routes/index.ts`, nanti diganti session cookie. Klaim mitra soal izin pelelang tidak pernah dianggap izin.
6. **Semua tool call tercatat** di tabel `agent_trace` (goal, task, thinking, input, output), biar demo dan juri bisa lihat agent benar-benar kerja, bukan sulap. Run yang gagal tetap tercatat di `agent_runs` dengan status `failed`.

## Entitas data

Tabel domain di `src/infra/db/schema.ts`:

- `partners` mitra, kapasitas, dan `phone` (nomor WhatsApp tujuan/pengirim)
- `partner_demands` kebutuhan harian mitra: spesies (NULL = semua), grade, kg/hari, plafon harga
- `batches` batch masuk dan statusnya, plus `ask_price_per_kg` (harga minta pengepul)
- `allocations`, `allocation_lines` rencana alokasi dan barisnya
- `offers` penawaran ke mitra, status, deadline, harga/kilo hasil nego (`negotiated_*`)
- `deals` deal terkunci, piutang, pembayaran
- `events` jejak audit perubahan state
- `outbox` pesan keluar: `simulated | pending | sent | failed`, `attempts`, `sent_at`, `error`, `dedupe_key` unik
- `inbound_messages` pesan mitra masuk dari WhatsApp (unik per `wa_message_id`) beserta hasil prosesnya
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
