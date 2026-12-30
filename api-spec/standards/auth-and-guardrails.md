# Autentikasi Better Auth & 3 Pengaman Server-Side (Proposal §D.3)

## 1. Siklus Autentikasi Better Auth (`[NATIVE_PROTOCOL]`)

- Prefix: `/api/auth/*` pada **Backend** (`http://localhost:3000`).
- Metode: Email + password, session cookie `HttpOnly` (`withCredentials: true` pada Axios).
- `role` (`"pelelang" | "mitra"`) dan `partner_id` adalah `additionalFields` dengan `input: false` — user tidak dapat memodifikasi role sendiri lewat request HTTP.
- `POST /api/auth/sign-up/email` sengaja **dimatikan (`404`)** agar akun operasional hanya berasal dari seed/admin.
- Header demo lama (`x-role`, `x-actor-id`) **sudah dihapus sepenuhnya**.

### Akun Demo Sintetis (kata sandi: `demo1234`)

| Role | Email | `partner_id` |
|---|---|---|
| `pelelang` | `pelelang@avisa.demo` | `null` |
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

1. **Isolasi Role**: Mitra tidak pernah dapat menjalankan aksi pelelang (`POST /api/batches*`, `POST /api/demands`, `/api/allocations*`, `POST /api/offers/expire`, `POST /api/offers/{id}/redistribute`, `/api/deals*`, `/api/reports/daily`, `/api/agent/*`) → `403 FORBIDDEN_ROLE`.
2. **Approval Gate**: Pengiriman dan pengalihan penawaran wajib ditolak bila alokasi belum berstatus `approved` → `409 APPROVAL_GATE_LOCKED`. Target KPI Proposal §F: **0 penawaran terkirim tanpa persetujuan pelelang**.
3. **Kepemilikan Offer, Anti-Spoof, & Idempotensi**:
   - Mitra hanya dapat membaca (`GET /api/offers` dipaksa filter server ke `session.user.partner_id`) dan merespons penawarannya sendiri (`403 FORBIDDEN_OFFER_OWNER`).
   - Klaim verbal di pesan WhatsApp maupun pengiriman field `approved_by_pelelang: true` dari session `mitra` **selalu dipaksa `false` di server** (`409 ESCALATED_NEGOTIATION_LOCKED`).
   - Kunci unik `dedupe_key` (`outbox`) dan `wa_message_id` (`inbound_messages`) mencegah pesan/proses ganda.

---

## 3. Matriks Akses Ringkas

| Kelompok Endpoint | `public` | `mitra` | `pelelang` | `x-internal-key` |
|---|:---:|:---:|:---:|:---:|
| `GET /api/health` | ✓ | ✓ | ✓ | — |
| `/api/auth/*` (kecuali `sign-up`) | ✓ | ✓ | ✓ | — |
| `GET /api/partners` | — | ✓ | ✓ | — |
| `GET /api/demands` | — | ✓ (scoped) | ✓ (semua) | — |
| `POST /api/demands` | — | — | ✓ | — |
| `POST /api/batches*`, `GET /api/supply` | — | — | ✓ | — |
| `/api/allocations*` | — | — | ✓ | — |
| `GET /api/offers` | — | ✓ (scoped) | ✓ (semua) | — |
| `POST /api/offers/{id}/respond` | — | ✓ (owner, no spoof) | ✓ (bisa approve eskalasi) | — |
| `POST /api/offers/expire`, `redistribute` | — | — | ✓ | — |
| `/api/deals*`, `GET /api/reports/daily`, `/api/agent/*` | — | — | ✓ | — |
| `ai-service`: `GET /health` | ✓ | — | — | — |
| `ai-service`: `/intake/*`, `/reply/*`, `/agent/*` | — | — | — | ✓ (bila diset) |
