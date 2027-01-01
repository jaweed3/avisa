# Backend API Specification (`http://localhost:3000`)

Kontrak **54 operasi unik** untuk layanan inti **Avisa Backend** (`backend/`, Elysia + Drizzle ORM 1.0 RC + MySQL 9.7 + Better Auth).

- **OpenAPI 3.1.0:** [`openapi.yaml`](./openapi.yaml)
- **Bruno OpenCollection:** [`bruno/`](./bruno/) (environment `local` → `http://localhost:3000`)
- **Standar wajib:** [`../standards/response-envelope.md`](../standards/response-envelope.md), [`../standards/error-codes.md`](../standards/error-codes.md), [`../standards/auth-and-guardrails.md`](../standards/auth-and-guardrails.md)

## Ringkasan Kelompok Endpoint

1. `01-health` — pemeriksaan server, MySQL, koneksi `ai-service`, dan ketersediaan LLM.
2. `02-auth` — Better Auth native (`sign-in`, `get-session`, `sign-out`, `sign-up` sengaja `404`).
3. `03-partners-demands` — mitra & kebutuhan harian (mitra scoped).
4. `04-intake-supply` — proxy ke `ai-service` (teks & audio), konfirmasi batch, dan papan supply + kesegaran.
5. `05-allocations` — penyusunan draft, baca rencana, revisi `[PLANNED]`, dan **Approval Gate**.
6. `06-offers` — daftar penawaran (mitra scoped), respons (`accept`/`reject`/`negotiate`), kedaluwarsa, redistribusi manual `[PLANNED]`.
7. `07-deals` — transaksi terkunci, piutang, dan timbang aktual/pelunasan.
8. `08-reports-agent` — laporan harian (+ usulan metrik Proposal §F), histori run `[PLANNED]`, trace seragam `{ run, trace }`, dan proxy run agen.
