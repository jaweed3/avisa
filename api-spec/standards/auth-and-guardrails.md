# Autentikasi Better Auth & 3 Pengaman Server-Side (Proposal §D.3)

## 1. Siklus Autentikasi Better Auth (`[NATIVE_PROTOCOL]`)

- Prefix: `/api/auth/*` pada **Backend** (`http://localhost:3000`).
- Metode: Email + password, session cookie `HttpOnly` (`withCredentials: true` pada Axios).
- `role` (`"pelelang" | "mitra"`) dan `partner_id` adalah `additionalFields` dengan `input: false` — user tidak dapat memodifikasi role sendiri lewat request HTTP.
- `POST /api/auth/sign-up/email` sengaja **dimatikan (`404`)** agar akun operasional hanya berasal dari seed/admin.
- Login Google (`POST /api/auth/sign-in/social` provider `google`) aktif bila `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` diisi; `GET /api/health` melaporkan `google_oauth: boolean`. Email Google yang cocok `SEED_TPI_EMAIL` otomatis ber-role `pelelang` saat akun dibuat; akun Google lain default `mitra` tanpa `partner_id` sampai menerima undangan (`POST /api/invites/{token}/accept`).
- Header demo lama (`x-role`, `x-actor-id`) **sudah dihapus sepenuhnya**.

### Akun Seed (Konfigurasi Lewat `backend/.env`)

- **Seed kosongan (`bun run db:seed`)**: hanya membuat/menimpa akun TPI pertama (`role: "pelelang"`) memakai `SEED_TPI_NAME`, `SEED_TPI_EMAIL`, dan `SEED_TPI_PASSWORD` dari `backend/.env`.
- **Seed demo (`bun run db:seed:demo`)**: menambahkan 7 mitra demo, 8 demand demo, dan 7 akun mitra demo memakai `DEMO_MITRA_PASSWORD` dari `backend/.env` (selain akun TPI dari `SEED_TPI_*`).

| Role | Email | `partner_id` |
|---|---|---|
| `pelelang` | *(sesuai `SEED_TPI_EMAIL`)* | `null` |
| `mitra` | `bahari@avisa.demo` | `partner-resto-bahari` |
| `mitra` | `layar@avisa.demo` | `partner-resto-layar` |
| `mitra` | `segar@avisa.demo` | `partner-pasar-segar` |
| `mitra` | `subuh@avisa.demo` | `partner-pasar-subuh` |
| `mitra` | `pindang@avisa.demo` | `partner-pengolah-pindang` |
| `mitra` | `abon@avisa.demo` | `partner-pengolah-abon` |
| `mitra` | `sambal@avisa.demo` | `partner-umkm-sambal` |

---

## 2. Tiga Pengaman Wajib di Kode Server (Proposal §D.3)

Keamanan **tidak** bergantung pada prompt LLM; seluruh pengaman ditegakkan deterministik di kode `backend/`:

1. **Isolasi Role**: Mitra tidak pernah dapat menjalankan aksi pelelang (`POST/PATCH/DELETE /api/batches*`, `/api/allocations*`, `POST /api/offers/expire`, `POST /api/offers/{id}/redistribute`, `POST /api/deals/{id}/settle`, `POST /api/deals/{id}/pay`, `POST /api/deals/{id}/cancel`, `GET /api/reports/daily`, `/api/agent/*`) → `403 FORBIDDEN_ROLE`. Mitra hanya boleh membaca `GET /api/batches/photos/{date}/{filename}` (proxy privat S3 foto batch), `GET /api/deals`, membaca/menyimpan `GET/POST /api/demands`, dan mengubah `phone` WhatsApp lewat `GET/PATCH /api/partners/me` milik `session.user.partner_id` sendiri.
2. **Approval Gate**: Pengiriman dan pengalihan penawaran wajib ditolak bila alokasi belum berstatus `approved` → `409 APPROVAL_GATE_LOCKED`. Target KPI Proposal §F: **0 penawaran terkirim tanpa persetujuan pelelang**.
3. **Kepemilikan Offer, Anti-Spoof, & Idempotensi**:
   - Mitra hanya dapat membaca (`GET /api/offers` dipaksa filter server ke `session.user.partner_id`) dan merespons penawarannya sendiri (`403 FORBIDDEN_OFFER_OWNER`).
   - Klaim verbal di pesan WhatsApp bukan izin. Field `approved_by_pelelang` sudah **dihapus dari schema `/offers/{id}/respond`** (`400 VALIDATION_ERROR` bila dikirim); approve nego eskalasi hanya lewat `POST /api/offers/{id}/approve-negotiation` (`confirm: true`, pelelang), dan `/respond` pada offer `negotiating` ditolak `409 ESCALATED_NEGOTIATION_LOCKED`.
   - Kunci unik `dedupe_key` (`outbox`) dan `wa_message_id` (`inbound_messages`) mencegah pesan/proses ganda.

---

## 3. Matriks Akses Ringkas

| Kelompok Endpoint | `public` | `mitra` | `pelelang` | `x-internal-key` |
|---|:---:|:---:|:---:|:---:|
| `GET /api/health` | ✓ | ✓ | ✓ | — |
| `/api/auth/*` (kecuali `sign-up`) | ✓ | ✓ | ✓ | — |
| `GET /api/invites/{token}` | ✓ | ✓ | ✓ | — |
| `POST /api/invites/{token}/accept` | — | ✓ | ✓ | — |
| `GET /api/partners/invites`, `POST /api/partners/invites` | — | — | ✓ | — |
| `GET /api/partners` | — | ✓ | ✓ | — |
| `GET/PATCH /api/partners/me` | — | ✓ (self) | — | — |
| `PATCH /api/partners/{id}` | — | — | ✓ (isi/hapus nomor WA mitra) | — |
| `GET /api/demands` | — | ✓ (scoped) | ✓ (semua) | — |
| `POST /api/demands` | — | ✓ (scoped) | ✓ | — |
| `POST/PATCH/DELETE /api/batches*` (kec. `photos` GET), `GET /api/supply` | — | — | ✓ | — |
| `GET /api/batches/photos/{date}/{filename}` | — | ✓ (auth proxy) | ✓ (auth proxy) | — |
| `/api/allocations*` | — | — | ✓ | — |
| `GET /api/offers` | — | ✓ (scoped) | ✓ (semua) | — |
| `POST /api/offers/{id}/respond` | — | ✓ (owner, no spoof) | ✓ (bisa approve eskalasi) | — |
| `POST /api/offers/expire`, `redistribute` | — | — | ✓ | — |
| `GET /api/deals` | — | ✓ (scoped) | ✓ (semua) | — |
| `POST /api/deals/{id}/settle`, `pay`, `cancel`, `GET /api/reports/daily`, `/api/agent/*` | — | — | ✓ | — |
| `ai-service`: `GET /health` | ✓ | — | — | — |
| `ai-service`: `/intake/*`, `/reply/*`, `/agent/*` | — | — | — | ✓ (bila diset) |

---

## 4. Guardrail Lapis Agent & Runtime (implementasi terkini)

### Tool keputusan manusia (`authority: "human"`)

Empat aksi adalah wewenang manusia, tidak pernah dikirim ke LLM dan ditolak loop agent:

| Tool katalog | Endpoint | Alasan |
|---|---|---|
| `allocation.approve` | `POST /api/allocations/{id}/approve` | Approval Gate (stok & komitmen komersial) |
| `batch.downgrade` | `POST /api/batches/{id}/downgrade` | Keputusan mutu → mengubah harga jual |
| `deals.settle` | `POST /api/deals/{id}/settle` | Uang, timbang aktual, pelunasan |
| `deals.cancel` | `POST /api/deals/{id}/cancel` | Pembatalan stok & piutang |

Nego di luar batas izin diputuskan lewat `POST /api/offers/{id}/approve-negotiation` dengan body `{decision, confirm: true}` (khusus pelelang). Agent punya 20 tool operasional; katalog lengkapnya ada di `ai-service/src/agent/tool-specs.ts` dan `GET /agent/tools`.

### Batas run agent

- `MAX_AGENT_STEPS=16`, `MAX_TOOL_CALLS_PER_STEP=4`, `AGENT_MAX_TOOL_CALLS` (default 24 per run), `AGENT_MAX_TOKENS_PER_RUN` (default 50000).
- Disiplin rencana: aksi `write`/`external` di luar tugas tertunda ditolak; tool `read` bebas tapi identik dipakai ulang dari cache.
- Idempotensi per run lewat `idempotencyKey` tool (approve/send/redistribute tidak dobel).
- Output tool dipotong 4000 karakter sebelum masuk konteks LLM; trace dipotong 8000 karakter + input sensitif diredaksi; retensi trace `AGENT_TRACE_RETENTION_DAYS` (default 30).
- Kill switch `AGENT_ENABLED=0` → `503 AGENT_DISABLED`; kuota harian `AGENT_DAILY_MAX_RUNS`; maks 3 run bersamaan per user.

### Rate limit & idempotensi HTTP

| Aksi | Batas |
|---|---|
| Login gagal (`POST /api/auth/sign-in/email`) | 5 kegagalan / 15 menit per IP+email |
| `POST /api/agent/run` | 10 / 5 menit per user + 3 bersamaan + kuota harian |
| `POST /api/batches/intake*`, `POST /api/offers/expire` | 30 / menit per user |
| Pesan WhatsApp masuk | 20 / menit per nomor |

Semua request mutasi menerima header opsional `Idempotency-Key`: respons sukses pertama disimpan (tabel `idempotency_keys`), request ulang dengan key sama mengembalikan respons yang sama; key yang dipakai untuk route berbeda → `409 IDEMPOTENCY_CONFLICT`.

### Validasi & batas ukuran

- Body JSON maksimal 10 MB (limit body Elysia); audio maksimal 10 MB dengan MIME whitelist → `400 AUDIO_INVALID`.
- Semua schema `strict()` (field asing ditolak `400 VALIDATION_ERROR`) dan dibatasi panjang: goal ≤ 2000, teks intake/reply ≤ 2000, species ≤ 60, note ≤ 300, batches ≤ 50, batch_ids ≤ 50, tasks ≤ 10.

### Audit & korelasi

- Tabel `events` menyimpan `actor_role`, `actor_id`, `run_id`; tool agent mengirim header `x-agent-run-id` (korelasi, bukan autentikasi) sehingga tiap aksi bisa ditelusuri ke run agent-nya.
- `agent_runs` menyimpan `actor_role`, `actor_id`, `usage` (`token_usage` di DB) untuk budget & audit.
- Aturan cadangan saat pelelang diam **mati secara default** (`ALLOCATION_AUTO_APPROVE_MINUTES=0`); kalau diaktifkan, tiap auto-approve mencatat event `allocation.auto_approved`, mengirim notifikasi ke pelelang, maks 5 per putaran scheduler, dan dihitung di laporan (`auto_approved_allocations`).

### Fail-closed konfigurasi

`NODE_ENV=production` mewajibkan `BETTER_AUTH_SECRET` ≥ 32 (bukan default dev), `DEMO_SEED_AUTH=0`, `AI_SERVICE_KEY` ≥ 32, `CORS_ORIGINS` tanpa localhost, dan `DB_PASSWORD` bukan default. `ai-service` juga wajib `AI_SERVICE_KEY` ≥ 32 di produksi dan bind ke `HOST` (default `127.0.0.1`). Perbandingan `x-internal-key` memakai `timingSafeEqual`.
