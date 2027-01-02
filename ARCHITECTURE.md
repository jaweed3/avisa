# Arsitektur Avisa

Keputusan terkunci: **tiga komponen, satu bahasa (TypeScript), satu repo, satu database MySQL.**

| Komponen      | Port | Tugas                                                                                                                 | Tidak boleh                                                                             |
| ------------- | ---- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `backend/`    | 3000 | domain deterministik, state machine, transaksi InnoDB, auth Better Auth, worker WhatsApp, scheduler                   | memanggil LLM langsung; menyimpan prompt                                                |
| `ai-service/` | 3001 | LLM, STT, parser intake & balasan mitra, orkestrasi agent (loop + 22 tool agent; 6 tool human-only hanya dokumentasi) | menyentuh MySQL/Drizzle; punya aturan harga/stok sendiri; menjalankan keputusan manusia |
| `frontend/`   | 5173 | React SPA: login, dashboard, board pelelang, halaman mitra                                                            | memanggil `ai-service` langsung                                                         |

`api-spec/` adalah SSOT kontrak HTTP v1 (envelope `{success, message, data}` / `{success:false, message, code}`, `snake_case`) untuk ketiga komponen.

## Tech stack

- **Runtime**: Bun
- **Backend**: Elysia, Zod, Drizzle ORM (MySQL), Better Auth (email+password, cookie session, role `pelelang`/`mitra`), oxlint, prettier, `tsc --noEmit`
- **AI Service**: Elysia, Zod, adapter OpenAI-compatible yang provider-nya bisa digonta-ganti lewat env (`LLM_PROVIDER`: opencode-go default / groq / openrouter / custom, plus `LLM_FALLBACK_MODELS`), STT lokal TinyASR in-process WASM (model INT4 ID/MS via `bun run fetch:tinyasr` + ffmpeg; fallback Groq Whisper opsional lewat `STT_PROVIDER=groq`), oxlint, prettier, `tsc --noEmit` — tanpa DB
- **Frontend**: React 19, Vite, React Router, Zustand, Axios, Tailwind CSS
- **Database**: MySQL/MariaDB; migrasi lewat DDL idempoten di `backend/src/db/migrate.ts` (`CREATE TABLE IF NOT EXISTS` + `ALTER` toleran kolom/index yang sudah ada + check/unique constraint aman yang dicek lewat `information_schema`), `schema/` dan `migrate.ts` diubah bersamaan. FK menyeluruh dan unique parsial pending/antrean aktif sengaja belum dipaksakan karena payload pending generik dan status aktif tidak terwakili unique biasa MariaDB tanpa generated column.

## Struktur codebase

```text
backend/
  src/
    app.ts, index.ts        createApp, AUTO_MIGRATE/seed, listen, scheduler/worker
    routes/                 satu file per domain: batches, allocations, offers, deals, partners, requests, initiative, decisions, reports, agent, health
    lib/                    response envelope, http-schemas (snake_case <-> domain), serializers, auth, auth-guard
    modules/                use case + aturan domain, pemilik transaksi
      allocation/           allocate.ts & freshness.ts (murni), service.ts
      offers/               state.ts (state machine), service.ts, redistribute.ts, outcome.ts, reply.ts, inbound.ts, messages.ts, code.ts
      deals/                service.ts facade; reserve, lifecycle, receivables, reminders,
                            adjustment-resolve/request/decide (timbang, batal, bayar)
      demand/               demand.ts (murni), service.ts
      partners/             service.ts, capacity.ts (kapasitas harian lintas alokasi)
      reporting/            service.ts
      notifications/        service.ts (outbox transaksional, flush + retry)
      requests/             availability, quote, hold-active/decide/cancel, waitlist
      initiative/           critical-options/scan/decide, facade critical-batch.ts
      wa/                   inbound, onboarding, pending-store/reply/execute,
                            pending-decision-describe/digest
      agent-log/            service.ts (baca/simpan run dan trace agent)
    db/                     client, migrate, seed, schema (core, auth, agent, messaging),
                            repo/ satu file per agregat (wa-accounts/pendings/history), mappers
    infra/                  ai-client.ts (HTTP ke ai-service), whatsapp/ (mode, phone, transport, waha/)
    workers/                scheduler.ts (kedaluwarsa, pengingat, flush outbox), whatsapp.ts
    shared/                 schemas (Zod), status, errors (AppError + kode), agent, id,
                            money.ts (satu aturan subtotal per line deal)
  scripts/                  migrate, seed, wa-*, demo.ts + scenarios.ts + demo-lib.ts
  tests/                    domain murni + test lawan database (skip kalau DB mati)
ai-service/
  src/
    app.ts                  createApp: cors + pemetaan error domain + komposisi route
    routes/                 health.routes.ts, intake.routes.ts, reply.routes.ts, agent.routes.ts
    http/                   audio.ts (batas/mime audio), internal-key.ts (x-internal-key)
    intake/                 parse.ts (murni, fallback deterministik), service.ts
    reply/                  parse.ts facade; deterministic.ts (parser/normalisasi),
                            policy.ts (klaim izin + kewajaran harga), code.ts
    llm/                    client.ts (adapter OpenAI-compatible: rantai model cadangan, retry 429, timeout),
                            config.ts (preset provider + llmConfig), types.ts,
                            stt/ (tinyasr.ts WASM lokal in-process, groq.ts fallback, glossary.ts,
                            normalize.ts, ports.ts, index.ts)
    agent/                  loop.ts, tool-call.ts, feedback.ts, final-answer.ts,
                            prompt.ts + prompt-sections.ts (prompt per peran/bagian),
                            limits.ts, types.ts, policy.ts (fail-closed), registry.ts
                            (RegisteredTool tanpa any, seleksi tool per peran/konteks),
                            trace.ts, tool-specs.ts (katalog diturunkan dari definisi tool),
                            backend-client.ts (HTTP tervalidasi + timeout), tools/ per domain
    config/env.ts, lib/response.ts, shared/ (schemas, errors, agent)
  tests/                    loop, tools lewat backend tiruan, kontrak HTTP
frontend/
  src/                      pages (login + 6 layar operasional), stores (Zustand), api client (Axios), types
api-spec/
  standards/                envelope, error codes, auth & guardrails, service boundary, traceability proposal
  backend/                  openapi.yaml + bruno/ (56 operasi unik)
  ai-service/               openapi.yaml + bruno/ (7 endpoint)
  scripts/                  generate.ts + validate.ts + specs/
```

## Aturan dependensi

Arah impor satu arah:

- `ai-service` → `backend` **hanya lewat HTTP** (`BACKEND_URL`). Tidak ada impor kode lintas package.
- `frontend` → `backend` **hanya lewat HTTP** (`VITE_API_BASE_URL` / proxy Vite).
- Di dalam `backend`: `routes` → `modules` → `db/repo` + `shared`; `infra` → `db`/`shared`; `shared` → zod saja.
- Di dalam `ai-service`: `app` → `agent`/`intake`/`reply`/`llm` → `shared`; `agent/tools` → `agent/backend-client` (HTTP) saja, tidak pernah DB.

Lintas modul backend yang diizinkan, sengaja dan acyclic:

```text
allocation/service  → offers/service        approve langsung menerbitkan penawaran (dispatchOffers)
allocation/service  → partners/capacity     sisa kapasitas harian mitra
allocation/service  → demand/service        kandidat mitra dari kebutuhan + plafon harga
offers/service      → deals/service         accept memicu reservasi stok
offers/service      → allocation/allocate   fungsi murni allocate dan negoFloor
offers/redistribute → partners/capacity     alihan tidak melewati kapasitas mitra
offers/redistribute → demand/service        alihan juga mengikuti kebutuhan mitra
demand/service      → partners/capacity     sisa kebutuhan memperhitungkan pemakaian hari ini
offers/*            → notifications/service notifikasi keluar lewat antrean outbox
deals/service       → notifications/service notifikasi deal (kunci, settle, batal, batas waktu) lewat outbox
deals/service       → offers/messages       kalimat deal memakai perakit pesan yang sama
allocation/service  → notifications/service notifikasi auto-approve aturan cadangan + rencana siap di-approve
allocation/service  → deals/* (repo baca)  auto-downgrade menolak batch yang sudah punya deal terkunci
reporting/service   → deals/aging           piutang per mitra (fungsi murni)
```

Larangan: `offers → allocation/service` (siklus), `infra → modules` (balik arah), `routes` memanggil repo langsung untuk use case, `shared → apa pun` selain zod.

## Batas service BE ↔ AI

- **Orkestrasi agent ada di `ai-service`.** `POST /api/agent/run` di backend memvalidasi role, meneruskan cookie session Better Auth ke `POST /agent/run` milik ai-service, lalu menyimpan run + trace ke `agent_runs`/`agent_trace` dalam satu transaksi. ai-service sendiri tidak punya DB; trace-nya in-memory dan dikembalikan ke backend di response.
- **Tool agent memanggil endpoint backend sebagai aktor pemilik cookie.** Tidak ada jalur auth baru: guardrail role, approval gate, dan kepemilikan offer ditegakkan di backend seperti request biasa. `ai-service` hanya menolak lebih awal (role untuk tool pelelang; `approvedByPelelang` hanya untuk run pelelang).
- **Error domain backend dipetakan ke `AppError` di ai-service** (`400` Validation, `401` Unauthorized, `403` Forbidden, `404` NotFound, `409` Conflict, `429` RateLimit). Loop agent memperlakukan penolakan guardrail sebagai umpan balik untuk model ("perbaiki cara memanggil tool"), bukan crash.
- **Disiplin rencana di loop agent**: hanya tool agent yang diizinkan untuk peran pemanggil dikirim ke model; bila rencana tugas menyebut tool, `write`/`external` di luar rencana tidak dikirim dan tetap ditolak loop bila dipanggil, tool `read` tetap bebas untuk melihat state. Tugas yang menyebut tool peran lain atau tool manusia ditolak di muka. Panggilan dengan `idempotencyKey` yang sama dalam satu run memakai hasil sebelumnya (handler tidak jalan dua kali). Katalog 28 tool diturunkan dari definisi tool agent plus entri human-only eksplisit, bukan daftar duplikat.
- **Timeout LLM**: satu panggilan chat dibatasi `LLM_TIMEOUT_MS` (default 60000) lewat `AbortSignal.timeout`, jadi provider yang menggantung tidak menghentikan run selamanya.
- **Pre-check approval gate**: untuk tool `pelelang_approved` yang menyebut `allocationId`, ai-service menanyakan status alokasi ke backend lebih dulu dan menolak `409 APPROVAL_GATE_LOCKED` sebelum aksi; backend tetap penjaga akhir.
- **Fallback deterministik di ai-service**: intake parse dan balasan mitra tidak pernah bergantung pada LLM hidup; kalau LLM mati/kuota habis, parser regex yang menjawab.
- `AI_SERVICE_KEY` (opsional): kalau diisi, semua endpoint ai-service selain `/health` wajib header `x-internal-key`; backend mengirimnya otomatis.

## Batas transaksi dan outbox

- Satu use case, satu transaksi. Yang dibungkus transaksi: `confirmBatches`, `planAllocation`,
  `approveAllocation` (approve + terbitkan offer + outbox), `respondOffer` (reject/nego/accept),
  `redistributeOffer`, `expireOffers` per offer, `settleDeal`, `saveAgentRun`, `reviseAllocationLines`.
- Baris dikunci `SELECT ... FOR UPDATE` sebelum diputuskan: `batches`, `allocations`,
  `offers`, `deals`, `partners` (mutex kapasitas).
- Kebutuhan harian mitra ada di `partner_demands` (spesies NULL = semua spesies): kg/hari dan
  plafon harga. Mitra tanpa demand aktif memakai perilaku lama (kapasitas harian + harga dasar).
- Harga penawaran = `batches.ask_price_per_kg` kalau diisi pengepul, kalau tidak disusun dari
  harga dasar mitra dengan dua pembanding: harga kemarin (pembanding atas — kemarin lebih rendah
  → harga ikut turun, kemarin lebih tinggi → ditahan di harga dasar) dan harga tengkulak
  (pembanding bawah — tidak pernah di bawah `tengkulak × 1,05`, batas yang sama dengan `negoFloor`).
  Mitra hanya ditawari kalau harga itu masih di bawah plafonnya; kalau batas bawah tengkulak
  melebihi plafon mitra, mitra itu tersaring (`canServe`). Batas nego (`negoFloor`) ikut harga
  penawaran yang dipakai.
- Kapasitas mitra per hari (Asia/Jakarta): draft alokasi hari ini, offer `sent`/`negotiating`, dan
  deal `locked`/`settled` hari ini mengikat; offer `rejected`/`expired` dan deal `cancelled`
  membebaskan. Sisa kapasitas dan sisa demand hanya dihitung `partners/capacity.ts`
  (`freeCapacityKg`, `remainingDemandKg`). Plan, approve, manual, quote/hold, match antrean,
  redistribusi, scan/keputusan batch kritis, serta ubah/hapus batch mengunci baris `partners`
  sebagai mutex sebelum membaca availability atau mengubah stok. Scan batch kritis juga
  mengurangi kapasitas tentatif antar alert dalam scan yang sama. Subtotal multi-line adalah
  jumlah subtotal tiap line (`shared/money.ts`), sama dengan total piutang deal-nya.
- Baris outbox ditulis di transaksi yang sama dengan perubahan state. `dedupe_key` unik bikin
  pengiriman ulang idempoten. `WA_MODE=simulated` berhenti di tabel berstatus `simulated`;
  `WA_MODE=waha` (WAHA engine GOWS, `POST /api/sendText`) membuat baris `pending` yang diklaim
  dispatcher (`FOR UPDATE SKIP LOCKED`), dikirim, lalu jadi `sent`/`failed` (maks 3 percobaan).
- Pesan masuk WhatsApp lewat `modules/wa/inbound.ts` (`handleWhatsAppMessage`): gerbang
  `wa_message_id` unik + rate limit per nomor -> aktor dikenali lewat `wa_accounts` atau direktori
  resmi (`partners.phone` untuk mitra, `WA_PELELANG_PHONE` untuk pelelang) -> command cepat
  (`bantuan`) -> **jalur penawaran deterministik** mitra (kode `#xxxxxx` -> `respondOffer` tanpa
  `approvedByPelelang`, parsing `/reply/parse` + fallback) -> sisanya **agent** (`runAgentForActor`).
  Nomor belum terverifikasi ditandai `wa_accounts.status='pending'` (port `PhoneVerificationPort`;
  default direktori, OTP menyusul tanpa mengubah router).
- Agent dari WhatsApp memakai **token aktor** jarak pendek (`lib/actor-token.ts`, HMAC
  `BETTER_AUTH_SECRET`, TTL 5 menit, header `x-actor-token`): backend menandatangani identitas
  `{role, userId, partnerId, channel}` saat memanggil ai-service, ai-service meneruskannya apa
  adanya ke tiap tool call, dan `requireSession` memverifikasinya. Otorisasi tetap di
  `requireRole` + scoping `partnerId`, jadi agent mitra hanya melihat datanya sendiri.
- Riwayat percakapan (`findWaHistory`: pesan masuk nomor + outbox aktor, 8 giliran, 24 jam)
  dikirim ke ai-service sebagai `history` (DATA, bukan instruksi) supaya balasan pendek seperti
  "ya lanjut" nyambung. Balasan agent masuk outbox dengan `dedupe_key = wa-agent:<inboundId>`.
- Media masuk WhatsApp (webhook WAHA) diunduh dari `/api/files/` milik `WAHA_BASE_URL` hanya
  untuk nomor terdaftar, lalu diproses per jenis:
  - **Voice note** (`audio/*`, maks 10 MB) ditranskripsi lewat ai-service `POST /intake/audio`
    (TinyASR lokal, fallback Groq Whisper) -> `inbound_messages.text` -> alur pesan ketik.
  - **Foto nota timbangan** (`image/jpeg|png|webp`, maks 5 MB, hanya peran `pelelang`) di-OCR
    lewat ai-service `POST /intake/image` (GLM-OCR di llama.cpp lokal) -> teks nota jadi
    `inbound_messages.text` -> alur pesan ketik/agent. Guardrail: kill switch
    `WA_IMAGE_ENABLED=0`, mime allowlist, batas unduh `MAX_WA_IMAGE_BYTES`, rate limit per nomor
    `RATE_LIMITS.waImage` (5/menit) + kuota harian `WA_IMAGE_DAILY_MAX` (default 30), panjang teks
    `MAX_INBOUND_TEXT_CHARS`, dan kegagalan/kosong dibalas jujur tanpa detail internal.
  Transkripsi/OCR gagal atau kosong dibalas jujur dan pesan ditandai `failed`/`ignored`.
  Non-teks lain (sticker, video, dokumen, gif) dilewati.
- Aksi manusia (approve alokasi, settle, catat pelunasan, batal deal, turun grade, tutup hari)
  tidak pernah dijalankan agent. Agent memanggil tool `action.request` -> `POST /api/agent/confirmations`
  -> baris `wa_pending_actions` (TTL 10 menit). Router WA memeriksa balasan konfirmasi lebih dulu:
  `YA`/`lanjut`/`setuju` menjalankan aksi itu sebagai keputusan manusia (`modules/wa/pending.ts`,
  audit `events` dengan aktor pelelang), `BATAL` membatalkan; kalau ada lebih dari satu permintaan
  menunggu, pengguna ditanya balik (sebut nomor atau kata kunci seperti "ya yang alokasi");
  permintaan kedaluwarsa ditolak dengan penjelasan.
- Nego di luar batas menyimpan `offers.negotiated_price_per_kg` dan `offers.negotiated_kg`;
  approval pelelang mengunci deal di harga dan kilo nego itu, bukan harga penawaran awal.
- Error domain dari `shared/errors.ts` dipetakan sekali di `onError` route: `NotFoundError` 404,
  `ConflictError` 409, `ForbiddenError` 403, `ValidationError` 400, lainnya 400/500.

## Aturan main

1. **LLM tidak pernah sentuh database.** LLM (di ai-service) parse input, memahami nego, dan memilih di antara opsi valid. Semua aksi lewat tool yang memanggil endpoint backend.
2. **Angka lahir dari domain, bukan LLM.** Alokasi kilo, harga, jam kesegaran, dan batas izin dihitung deterministik di `backend/src/modules`. LLM boleh mengusulkan, domain yang memutuskan valid atau tidak.
3. **State machine di database.** Status batch, alokasi, penawaran, dan deal tersimpan di MySQL, jadi loop adapt (mitra diam, menolak, mutu turun) tetap jalan walau server restart. `backend/src/workers/scheduler.ts` mengulang `expireOffers`, `approveStaleAllocations`, `releaseExpiredDealHolds`, `autoDowngradeStaleBatches`, pengingat 15 menit sebelum deadline (sekali lewat `dedupe_key`), dan flush outbox (`SCHEDULER=0` mematikannya).
4. **Reservasi stok lewat transaksi MySQL.** Dua mitra bilang "ambil" bersamaan tidak bisa dapat batch yang sama: transaksi InnoDB dengan `SELECT ... FOR UPDATE` pada baris batch.
5. **Approval gate dan auth di server.** Tidak ada penawaran terkirim dan stok terkunci sebelum pelelang approve. Auth Better Auth (cookie session, role `pelelang`/`mitra`, `partner_id` di user); sign-up publik dimatikan. `requireRole` menjaga endpoint pelelang; `sanitizeOfferRespondInput` memaksa `approved_by_pelelang = false` untuk mitra. Klaim mitra soal izin pelelang tidak pernah dianggap izin.
6. **Semua tool call tercatat** di `agent_runs`/`agent_trace` (goal, task, thinking, input, output) lewat backend, biar demo dan juri bisa lihat agent bekerja, bukan sulap. Run yang gagal tetap tercatat dengan status `failed`.

## Entitas data (MySQL, di backend)

- `partners` mitra, kapasitas, `phone` (nomor WhatsApp tujuan/pengirim)
- `partner_demands` kebutuhan harian mitra: spesies (NULL = semua), grade, kg/hari, plafon harga
- `batches` batch masuk + status + `ask_price_per_kg` (harga minta pengepul)
- `allocations`, `allocation_lines` rencana alokasi dan barisnya
- `offers` penawaran ke mitra, status, deadline, harga/kilo hasil nego (`negotiated_*`)
- `deals` deal terkunci, piutang, pembayaran
- `day_closings` penutupan hari operasional: satu baris per tanggal Asia/Jakarta + snapshot laporan beku
- `events` jejak audit perubahan state
- `outbox` pesan keluar: `simulated | pending | sent | failed`, `attempts`, `sent_at`, `error`, `dedupe_key` unik
- `inbound_messages` pesan mitra masuk dari WhatsApp (unik per `wa_message_id`) + hasil prosesnya
- `agent_runs`, `agent_trace` log goal, task, thinking, tool call
- Tabel Better Auth: `user` (dengan `role`, `partner_id`), `session`, `account`, `verification`

Status inti (`backend/src/shared/status.ts`):

- Batch: `draft` -> `confirmed` -> `allocated` / `expired`
- Alokasi: `draft` -> `approved` -> `done`
- Penawaran: `sent` -> `accepted` / `rejected` / `negotiating` / `expired`
- Deal: `locked` -> `settled` / `cancelled`

## Katalog 28 tool (22 agent + 6 human-only)

Tool `human` tidak pernah dikirim ke LLM dan ditolak loop; dipicu manusia lewat route masing-masing.
Lihat [GUARDRAILS.md](GUARDRAILS.md).

### 22 tool agent (`ai-service/src/agent/tools/`)

| Tool                  | Endpoint backend                         |
| --------------------- | ---------------------------------------- |
| `intake.parse`        | lokal di ai-service (LLM + fallback)     |
| `intake.confirm`      | `POST /api/batches`                      |
| `supply.list`         | `GET /api/supply`                        |
| `demand.list`         | `GET /api/demands`                       |
| `demand.upsert`       | `POST /api/demands`                      |
| `allocation.plan`     | `POST /api/allocations/plan`             |
| `allocation.list`     | `GET /api/allocations`                   |
| `batch.rescue`        | `POST /api/initiative/critical-batch/scan` |
| `offers.list`         | `GET /api/offers`                        |
| `offers.send`         | `POST /api/allocations/{id}/offers/send` |
| `offers.respond`      | `POST /api/offers/{id}/respond`          |
| `offers.expire`       | `POST /api/offers/expire`                |
| `offers.redistribute` | `POST /api/offers/{id}/redistribute`     |
| `request.quote`       | `POST /api/partner-requests/quote`       |
| `request.waitlist`    | `POST /api/partner-requests/waitlist`    |
| `decisions.list`      | `GET /api/decisions/pending`             |
| `deals.receivables`   | `GET /api/deals/receivables`             |
| `deal.adjust`         | `POST /api/deals/adjustments`            |
| `action.request`      | `POST /api/agent/confirmations`          |
| `deals.list`          | `GET /api/deals`                         |
| `mitra.invite`        | `POST /api/partners/invites`             |
| `report.daily`        | `GET /api/reports/daily`                 |

### 6 tool human-only (tidak dikirim ke LLM)

| Tool                 | Endpoint                                                               |
| -------------------- | ---------------------------------------------------------------------- |
| `allocation.approve` | `POST /api/allocations/{id}/approve`                                   |
| `batch.downgrade`    | `POST /api/batches/{id}/downgrade`                                     |
| `deals.settle`       | `POST /api/deals/{id}/settle`                                          |
| `deals.cancel`       | `POST /api/deals/{id}/cancel`                                          |
| `deals.pay`          | `POST /api/deals/{id}/pay`                                             |
| `report.closeDay`    | `POST /api/reports/daily/close`                                        |
| (nego eskalasi)      | `POST /api/offers/{id}/approve-negotiation` `{decision, confirm:true}` |

## Aturan adapt (`AGENT.md`) yang dipegang domain

- **Batal ambil & selisih timbang**: `deal.adjust` membaca ulang laporan dan membuat pending `deal.weigh` atau `deal.cancel.request`; eksekusi hanya sesudah YA pelelang. `settleDeal` mengoreksi kilo, subtotal, piutang, dan stok dalam transaksi, sisa kilo dicarikan ke antrean. `cancelDeal` membatalkan deal `locked`, menolkan piutang, mencatat pembayaran masuk sebagai refund yang harus dikembalikan manusia, dan idempoten. Batal penawaran atau permintaan belum deal milik mitra langsung melepas stok ke antrean atau redistribusi.
- **Mutu jatuh**: `downgradeBatch` menurunkan grade A jadi B, meng-expire penawaran aktif batch itu, lalu mengalihkan jatahnya ke kandidat grade B (pengolah) lewat jalur redistribusi yang sama. Deteksi mutu jatuh juga otomatis: `autoDowngradeStaleBatches` (dipanggil scheduler setiap putaran, `AUTO_DOWNGRADE_ENABLED` default aktif, maks 5/putaran) menurunkan batch grade A yang jendela kesegarannya sudah habis (`isStale`), mencatat event `batch.auto_downgraded`, dan mengabari pelelang. Batch yang sudah punya deal `locked`/`settled` dilewati karena stoknya sudah terjual di harga grade A.
- **Aturan cadangan saat pelelang diam**: draft alokasi yang lebih tua dari `ALLOCATION_AUTO_APPROVE_MINUTES` (default **0 = mati**) di-approve otomatis oleh scheduler (`approveStaleAllocations`), maks 5/putaran, dengan event `allocation.auto_approved` + notifikasi ke pelelang.
- **Batch terikat utang/langganan**: `batches.bound_partner_id` + `bound_reason` mengunci kandidat alokasi ke mitra itu saja; batch tidak pernah dialokasikan bebas.
- **Urutan kesegaran**: `planAllocation` memproses batch paling cepat turun mutu lebih dulu (`byUrgency`) dan menuliskan urgensi di alasan baris alokasi.
- **Susun ulang di tengah proses**: kg batch yang sudah terikat (draft, offer aktif, deal locked/settled) dihitung `sumCommittedKgByBatch`; `planAllocation` dan `supply.list` hanya memakai sisa kg yang bebas, dan kg dari deal `cancelled` atau offer `rejected`/`expired` otomatis bebas lagi.
- **Batas waktu reservasi deal**: `releaseExpiredDealHolds` (scheduler, `DEAL_HOLD_TIMEOUT_MINUTES` default 120, `0` = mati, maks 5/putaran) melepas deal `locked` yang lewat batas waktu tanpa pembayaran (status `cancelled`, piutang 0, stok bebas, event `deal.hold_expired`). Deal yang sudah menerima pembayaran tidak pernah dibatalkan mesin: naik ke pelelang lewat notifikasi "butuh keputusan" (event `deal.hold_needs_decision`).
- **Piutang & tunggakan**: `deals/aging.ts` (murni) menurunkan `outstanding`, `overdue_days`, dan `payment_status` dengan ambang `DEAL_OVERDUE_DAYS` default 1 hari. `deals/receivables.ts` membatasi mitra ke piutangnya sendiri dan memberi pelelang daftar penunggak serta catatan faktual batal, koreksi timbang, dan keterlambatan tanpa skor. Pembayaran lewat `deal.adjust` menunggu YA pelelang lalu dialokasikan ke deal yang disebut atau utang tertua. Scheduler mengingatkan mitra lewat tempo dengan cooldown `PAYMENT_REMINDER_COOLDOWN_DAYS` default 3 hari; `AGENT_INITIATIVE=0` mematikan pengingat inisiatif ini.
- **Laporan akhir hari**: `dailyReport(now)` melaporkan **satu hari operasional Asia/Jakarta** (`jakartaDateKey`/`jakartaDayRange`), bukan akumulasi tabel: batch, deal, penawaran, dan nilai dibatasi rentang hari itu, termasuk `failed_batches` (batch belum terserap penuh) beserta alasannya (`belum ada penawaran terkirim`, `masih menunggu jawaban mitra`, `semua penawaran ditolak atau kedaluwarsa`). Laporan menyertakan piutang per mitra (`receivables`) dan total piutang terbuka (`total_outstanding_receivable`). `closeDay` membekukan laporan hari itu ke `day_closings` (satu baris per tanggal, `409 DAY_ALREADY_CLOSED` untuk penutupan kedua, event `day.closed`); `GET /api/reports/daily?date=` mengembalikan snapshot beku untuk hari yang sudah ditutup.
- **Kabar ke pelelang**: `planAllocation` menulis notifikasi `allocation-planned:{id}` (rencana siap di-approve), deal terkunci mengabari pelelang (`deal-locked-pelelang:{dealId}`) selain mitra, `settleDeal`/`cancelDeal` mengabari keduanya, dan penurunan grade otomatis mengabari pelelang (`auto-downgrade:{batchId}`).

## Kontrak antar peran

Peran A pegang `ai-service/` (agent + AI) dan `backend/src/modules` (domain). Peran B pegang `backend/src/routes`, `backend/src/db`, `backend/src/infra`, `frontend/`. Ketemu di tiga tempat: `ai-service/src/agent/tools` + `api-spec/ai-service`, `backend/src/routes` + `api-spec/backend`, dan `backend/src/shared` + `ai-service/src/shared` (bentuk envelope & error code yang sama). Tidak ada yang menunggu service sebelah jadi.

## Guardrail runtime (ringkas — detail di `GUARDRAILS.md`)

- **Keputusan manusia** (`authority: "human"`): `allocation.approve`, `batch.downgrade`, `deals.settle`, `deals.cancel`; agent punya 22 tool operasional. Nego eskalasi diputuskan lewat `POST /api/offers/{id}/approve-negotiation` (`confirm: true`).
- **Batas run agent**: 16 langkah, 4 tool call/langkah, `AGENT_MAX_TOOL_CALLS` (24), `AGENT_MAX_TOKENS_PER_RUN` (50000), cache bacaan, idempotensi per run, output dibungkus `<tool_output>` & dipotong 4000 char, trace dipotong 8000 char + redaksi field sensitif.
- **Rate limit & idempotensi HTTP**: `lib/rate-limit.ts` + `lib/rate-limit-policy.ts` (login 5/15m, agent 10/5m + 3 bersamaan + kuota harian, intake/expire 30/m, WA 20/m/nomor); `Idempotency-Key` di middleware `routes/index.ts` (tabel `idempotency_keys`, `409 IDEMPOTENCY_CONFLICT` untuk key beda route).
- **Log reasoning & tooling** (`agent-log`): satu `run_id` (= goal id) mengikat `agent_runs` + `agent_trace` + `events.run_id`. Tiap baris `agent_trace` punya `kind` (`tool` | `guardrail` | `final`) + `error_code`; reasoning tetap di kolom `thinking`. Track lewat `GET /api/agent/runs` lalu `GET /api/agent/trace?run_id=<goal_id>`.
- **Audit**: `events` menyimpan `actor_role/actor_id/run_id`; tool agent mengirim header `x-agent-run-id`; `agent_runs` menyimpan aktor + `token_usage`; retensi trace dibersihkan scheduler (`AGENT_TRACE_RETENTION_DAYS=30`).
- **Validasi & ukuran**: schema `strict()` + max length; `maxRequestBodySize` 10 MB; audio ≤ 10 MB + whitelist MIME (`AUDIO_INVALID`).
- **Fail-closed produksi**: `assertSafeRuntimeConfig()` di kedua service menolak start bila secret default, `DEMO_SEED_AUTH` aktif, `AI_SERVICE_KEY` < 32, CORS localhost, atau DB password default; `x-internal-key` dibandingkan `timingSafeEqual`; ai-service bind `HOST` default `127.0.0.1`.
- **Kill switch**: `AGENT_ENABLED=0`, `WA_MODE=simulated`.
