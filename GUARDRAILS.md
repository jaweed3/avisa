# Guardrail Avisa

Dokumen ini mencatat guardrail yang **sudah berjalan di kode** (bukan rencana). Prinsipnya:
deterministik di kode, fail-closed, defense in depth (ai-service menolak lebih awal, backend
menjadi penjaga akhir), keputusan uang/stok/approval tetap manusia.

## 1. Matriks kontrol

| Layer | Kontrol | Lokasi |
|---|---|---|
| Auth | Better Auth cookie HttpOnly, `role`/`partner_id` input:false, sign-up publik 404 | `backend/src/lib/auth.ts` |
| Otorisasi | `requireRole` per endpoint; mitra di-scope ke `partner_id` | `backend/src/lib/auth-guard.ts` |
| Anti-spoof | `/offers/{id}/respond` strict: field `approved_by_pelelang` ditolak `400`; offer `negotiating` tak bisa di-accept lewat `/respond` (`409 ESCALATED_NEGOTIATION_LOCKED`); `sanitizeOfferRespondInput` tetap paksa `false`; parser balasan menahan klaim izin + plausibilitas harga [0.5×, 2×] | `auth-guard.ts`, `lib/http-schemas.ts`, `modules/offers/reply.ts` |
| Approval gate | Alokasi non-`approved` → `409 APPROVAL_GATE_LOCKED` (send/redistribute); approve cek ulang kapasitas; pre-check ai-service `GET /allocations/{id}` | `offers/redistribute.ts`, `allocation/service.ts`, `agent/policy.ts` |
| Keputusan manusia | Tool `authority: "human"`: `allocation.approve`, `batch.downgrade`, `deals.settle`, `deals.cancel`, `deals.pay`, `report.closeDay` — tidak dikirim ke LLM, ditolak loop dan katalog backend (`HUMAN_ONLY_TOOLS` 6 tool; `AGENT_TOOL_NAMES` 13 tool) | `ai-service/src/agent/registry.ts`, `backend/src/shared/agent-tools.ts` |
| Approval nego eskalasi | `POST /api/offers/{id}/approve-negotiation` `{decision, confirm:true}` khusus pelelang; agent tak punya jalan | `routes/offers.routes.ts`, `offers/service.ts` |
| Stok & kapasitas | `SELECT … FOR UPDATE` batch/offer/partner/allocation; `reserveStock` tolak overbook; kapasitas harian lintas alokasi; `sumCommittedKgByBatch` | `deals/service.ts`, `partners/capacity.ts`, `repo/allocations.ts` |
| State machine | `assertTransition` offer/deal; approve hanya draft; nego/accept hanya status sah | `offers/state.ts`, `allocation/service.ts` |
| Nego | `negoFloor` (90% harga penawaran / 105% tengkulak); accept tak boleh selipkan harga baru; kg ≤ offer | `offers/service.ts`, `allocation/allocate.ts` |
| Agent loop | `MAX_AGENT_STEPS=16`; `MAX_TOOL_CALLS_PER_STEP=4`; `AGENT_MAX_TOOL_CALLS=24`; `AGENT_MAX_TOKENS_PER_RUN=50000`; disiplin rencana (write/external di luar task ditolak, read bebas); idempotensi per run; cache read; output ≤ 4000 char & dibungkus `<tool_output>`; prompt: data bukan instruksi; error domain jadi umpan balik | `ai-service/src/agent/loop.ts` |
| Task validation | `tasks[].tool` harus tool agent (bukan human-only), goal ≤ 2000, tasks ≤ 10, label ≤ 200 | `routes/agent.routes.ts` |
| LLM | Timeout `LLM_TIMEOUT_MS`; rantai `LLM_FALLBACK_MODELS`; `max_tokens=2000`; provider swap (`LLM_PROVIDER`); fallback deterministik intake/reply | `ai-service/src/llm/client.ts` |
| Rate limit | Login gagal 5/15m (IP+email); `/agent/run` 10/5m/user + 3 bersamaan + kuota harian `AGENT_DAILY_MAX_RUNS=200`; intake/expire 30/menit; WA masuk 20/menit/nomor | `backend/src/lib/rate-limit*.ts`, `app.ts`, `inbound.ts` |
| Kill switch | `AGENT_ENABLED=0` → `503 AGENT_DISABLED`; `WA_MODE=simulated` | `routes/agent.routes.ts`, `infra/whatsapp/mode.ts` |
| Idempotensi HTTP | `Idempotency-Key` opsional untuk mutasi: respons sukses pertama disimpan di `idempotency_keys`; key sama → respons sama; beda route → `409 IDEMPOTENCY_CONFLICT` | `routes/index.ts`, `db/repo/idempotency.ts` |
| Validasi & ukuran | Schema `strict()`, max length field, `maxRequestBodySize` 10 MB, audio ≤ 10 MB + whitelist MIME → `400 AUDIO_INVALID` | `lib/http-schemas.ts`, `app.ts`, `routes/batches.routes.ts`, `ai-service/src/app.ts` |
| Audit | `agent_trace` menandai tiap baris dengan `kind` (`tool`/`guardrail`/`final`) + `error_code` (goal id = `run_id`); `events` menyimpan `actor_role`, `actor_id`, `run_id` (header `x-agent-run-id` dari tool agent = korelasi, bukan auth); `agent_runs` menyimpan aktor + `token_usage`; trace ≤ 8000 char + redaksi field sensitif; retensi `AGENT_TRACE_RETENTION_DAYS=30` dibersihkan scheduler | `db/schema/agent.ts`, `lib/audit.ts`, `agent/trace.ts`, `workers/scheduler.ts` |
| Aturan cadangan | `ALLOCATION_AUTO_APPROVE_MINUTES=0` default **mati**; kalau aktif: event `allocation.auto_approved`, notifikasi ke pelelang, maks 5/putaran, dihitung di laporan (`auto_approved_allocations`) | `allocation/service.ts`, `workers/scheduler.ts` |
| Deteksi mutu jatuh & batas waktu reservasi | `autoDowngradeStaleBatches` (`AUTO_DOWNGRADE_ENABLED` default aktif): grade A yang jendela kesegarannya habis → B, maks 5/putaran, batch dengan deal `locked`/`settled` dilewati (stok sudah terjual di harga grade A); `releaseExpiredDealHolds` (`DEAL_HOLD_TIMEOUT_MINUTES=120`, `0` = mati): deal `locked` tanpa pembayaran dilepas otomatis, deal yang **sudah ada pembayaran tidak pernah dibatalkan mesin** (naik ke keputusan pelelang); event `batch.auto_downgraded`, `deal.hold_expired`, `deal.hold_needs_decision` | `allocation/service.ts`, `deals/service.ts`, `workers/scheduler.ts` |
| Tutup hari & piutang | `day_closings` satu baris per tanggal Asia/Jakarta + snapshot laporan beku; penutupan kedua `409 DAY_ALREADY_CLOSED`; laporan harian dibatasi rentang hari operasional (`jakartaDayRange`), bukan akumulasi tabel; piutang per mitra memakai ambang `DEAL_OVERDUE_DAYS` (default 1) → `payment_status` `paid`/`outstanding`/`overdue` | `reporting/service.ts`, `db/repo/day-closings.ts`, `deals/aging.ts` |
| Baca ulang intake | `intake.confirm` menolak `readback_confirmed: false` sebagai error domain (`400 READBACK_NOT_CONFIRMED`) sehingga loop mengembalikannya ke model dan run tidak gugur; `intake.parse` mencetak baca ulang sebelum konfirmasi | `ai-service/src/agent/tools/intake.ts`, `agent/loop.ts` |
| Fail-closed config | `NODE_ENV=production` → wajib `BETTER_AUTH_SECRET` ≥ 32 non-default, `DEMO_SEED_AUTH=0`, `AI_SERVICE_KEY` ≥ 32, `CORS_ORIGINS` non-localhost, `DB_PASSWORD` non-default (backend); `AI_SERVICE_KEY` ≥ 32 (ai-service, bind `HOST` default `127.0.0.1`); `x-internal-key` dibandingkan `timingSafeEqual` | `backend/src/config/env.ts`, `ai-service/src/config/env.ts`, `app.ts` |
| WhatsApp | Nomor pengirim harus terdaftar `partners.phone`; tanpa kode offer diabaikan bila >1 offer; dedupe `wa_message_id` & `dedupe_key`; pesan > 2000 char / spam ditolak | `offers/inbound.ts` |
| RBAC regression | Test matrix membaca `api-spec/backend/openapi.yaml`: semua operasi non-publik 401 tanpa cookie; mitra hanya lolos di 4 endpoint mitra, sisanya 403 | `backend/tests/rbac-matrix.test.ts` |

## 2. Batas yang dipegang agent vs manusia

- **Agent (12 tool)**: `intake.parse`, `intake.confirm`, `supply.list`, `demand.list`, `allocation.plan`, `offers.list`, `offers.send`, `offers.respond`, `offers.expire`, `offers.redistribute`, `deals.list`, `report.daily`.
- **Manusia (4 tool di katalog, tidak pernah dikirim ke LLM)**: `allocation.approve`, `batch.downgrade`, `deals.settle`, `deals.cancel`.
- Nego di luar batas izin → status `negotiating` + notifikasi ke pelelang; diputuskan lewat `POST /api/offers/{id}/approve-negotiation` dengan `confirm: true`.

## 3. Negative test yang membuktikan guardrail

| Bukti | Test |
|---|---|
| Tool human-only ditolak loop & tidak dikirim ke LLM | `ai-service/tests/guardrails.test.ts`, `backend/tests/guardrails.test.ts` |
| Batas tool call per run/langkah, budget token, cache read, output clamp | `ai-service/tests/guardrails.test.ts` |
| Disiplin rencana & idempotensi | `ai-service/tests/agent-logic.test.ts` |
| Pre-check approval gate | `ai-service/tests/agent-logic.test.ts` |
| Brute force login 429, rate limit agent, kill switch | `backend/tests/guardrails.test.ts` |
| Idempotency-Key, approve-negotiation confirm/role/harga nego, audit run_id | `backend/tests/guardrails.test.ts` |
| Auto-approve default mati + event/notifikasi/laporan | `backend/tests/guardrails.test.ts` |
| Retensi trace, audio invalid, strict schema, fail-closed config | `backend/tests/guardrails.test.ts` |
| Semua operasi non-publik 401/403 sesuai role | `backend/tests/rbac-matrix.test.ts` |
| Klaim izin mitra lewat WA tetap nego | `backend/tests/inbound-scheduler.test.ts` |
| Deal terkunci/settle/cancel mengabari mitra **dan** pelelang; batas waktu reservasi dilepas; deal berbayar naik ke keputusan pelelang | `backend/tests/deals-lifecycle.test.ts` |
| Piutang & tunggakan per mitra; laporan per hari Asia/Jakarta; tutup hari membekukan snapshot; `409 DAY_ALREADY_CLOSED` | `backend/tests/daily-report.test.ts`, `backend/tests/deal-aging.test.ts` |
| Turun grade otomatis (scheduler) + kabar rencana alokasi; harga penawaran dengan pembanding kemarin & tengkulak | `backend/tests/auto-downgrade.test.ts`, `backend/tests/demand.test.ts` |
| Baca ulang intake ditolak sebagai error domain dan jadi umpan balik model | `ai-service/tests/intake-readback.test.ts` |

## 4. Konfigurasi terkait

```bash
# backend
AGENT_ENABLED=1
AGENT_DAILY_MAX_RUNS=200
AGENT_TRACE_RETENTION_DAYS=30
ALLOCATION_AUTO_APPROVE_MINUTES=0   # default mati; isi menit untuk mengaktifkan aturan cadangan
AUTO_DOWNGRADE_ENABLED=1             # deteksi mutu jatuh otomatis (grade A -> B saat kesegaran habis)
DEAL_HOLD_TIMEOUT_MINUTES=120        # batas waktu reservasi deal terkunci; 0 = tanpa batas waktu
DEAL_OVERDUE_DAYS=1                  # umur piutang sebelum dianggap menunggak
NODE_ENV=production                  # aktifkan pemeriksaan fail-closed

# ai-service
AGENT_MAX_TOOL_CALLS=24
AGENT_MAX_TOKENS_PER_RUN=50000
AI_SERVICE_KEY=<min 32 karakter di produksi>
HOST=127.0.0.1
```

## 5. Keputusan yang disengaja

- **Idempotency-Key opsional**, bukan wajib: FE yang belum mengirim header tetap jalan; pengiriman ulang aman karena guard status domain + `dedupe_key` outbox.
- **Rate limiter in-memory** (single instance, cukup untuk deploy demo satu proses). Antarmuka `rateLimit/consumeRateLimit/takeDailyQuota` siap diganti Redis bila multi-instance.
- **Auto-approve aturan cadangan mati secara default** supaya tidak ada stok berjalan tanpa keputusan manusia kecuali disepakati lewat env.
- **Auto-downgrade mutu aktif secara default** karena ini aturan mutu deterministik, bukan keputusan uang/stok: batch grade A yang kesegarannya habis sudah tidak layak ditawarkan sebagai grade A. Batch yang stoknya sudah terjual (deal `locked`/`settled`) tidak pernah diturunkan.
- **Batas waktu reservasi deal tidak pernah membatalkan deal yang sudah menerima pembayaran**: mesin hanya melepas reservasi tanpa pembayaran; sisanya naik ke keputusan pelelang.
- **Trace retention** dibersihkan scheduler (bukan cron terpisah) agar satu proses cukup.
