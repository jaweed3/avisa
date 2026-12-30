# Traceability Proposal 12 Halaman → Kontrak API v1

Dokumen ini memastikan setiap kebutuhan pada proposal **Avisa: Agen Alokasi Hasil Tangkapan untuk TPI dan Koperasi Nelayan** terpetakan tegas ke kontrak `backend/` dan `ai-service/`.

## 1. Pemetaan Fitur Utama (§C) & Layar Lampiran (I.1–I.6)

| Fitur Proposal | Layar Lampiran | Endpoint Backend (`:3000`) | Endpoint AI Service (`:3001`) |
|---|---|---|---|
| **1. Pencatatan Suara/Teks & Koreksi** | Gambar I.2 | `POST /api/batches/intake`, `POST /api/batches/intake-audio`, `POST /api/batches` | `POST /intake/parse`, `POST /intake/audio` |
| **2. Penyusunan Rencana Alokasi + Pembanding Harga** | Gambar I.1 & I.3 | `GET /api/partners`, `GET/POST /api/demands`, `GET /api/supply`, `POST /api/allocations/plan`, `GET /api/allocations`, `PATCH /api/allocations/{id}/lines` (`[PLANNED]`) | `GET /agent/tools` (`supply.list`, `demand.list`, `allocation.plan`) |
| **3. Mekanisme Persetujuan (Approval Gate)** | Gambar I.3 | `POST /api/allocations/{id}/approve` | `offers.send` terkunci `pelelang_approved` |
| **4. Negosiasi Terbatas & Pengalihan Stok** | Gambar I.4 & I.5 | `GET /api/offers`, `POST /api/offers/{id}/respond`, `POST /api/offers/expire`, `POST /api/offers/{id}/redistribute` (`[PLANNED]`) | `POST /reply/parse` |
| **5. Transaksi, Piutang, Laporan & Jejak Agen** | Gambar I.6 | `GET /api/deals`, `POST /api/deals/{id}/settle`, `GET /api/reports/daily`, `GET /api/agent/runs` (`[PLANNED]`), `GET /api/agent/trace`, `POST /api/agent/run` | `POST /agent/run` |

---

## 2. Alur Kerja Human-in-the-Loop (Gambar 2)

```text
[Kuning] Pelelang input suara/teks       -> POST /api/batches/intake(-audio) -> AI /intake/*
[Biru]   Ekstraksi batch terstruktur     -> source: "llm" | "fallback" + warnings[]
[Kuning] Koreksi & konfirmasi            -> POST /api/batches (201)
[Biru]   Rencana alokasi + pembanding    -> POST /api/allocations/plan (201, status: draft)
[Kuning] Revisi (loop)?                  -> PATCH /api/allocations/{id}/lines [PLANNED]
[Kuning] Approve (Approval Gate)?        -> POST /api/allocations/{id}/approve (200)
[Biru]   Terbitkan penawaran & outbox    -> offers status: sent (deadline +30 mnt)
[Kuning] Respons mitra:
         - terima                        -> POST /api/offers/{id}/respond (accept) -> deal locked
         - tolak / lewat batas           -> reject / expire -> redistributed ke mitra alternatif
         - tawaran di luar batas         -> status: negotiating -> pelelang memutuskan (approved_by_pelelang: true)
[Biru]   Timbang aktual, lunas, laporan  -> POST /api/deals/{id}/settle -> GET /api/reports/daily
```

---

## 3. Indikator Dampak Proposal (§F) pada `GET /api/reports/daily`

Proposal mendefinisikan 4 tolok ukur evaluasi sintetis. Kontrak target v1 mengusulkan field tambahan berikut di `data` `GET /api/reports/daily`:

| Indikator Proposal §F | Field JSON v1 (`[PLANNED]` tambahan) | Definisi |
|---|---|---|
| Kecepatan alokasi | `allocation_speed_minutes` | Rata-rata selisih menit dari konfirmasi batch sampai deal terkunci. |
| Stok terserap | `absorption_rate_pct` | Persentase `(dealt_kg / total_kg) * 100` sebelum batas kesegaran habis. |
| Transparansi harga | `avg_diff_vs_yesterday`, `avg_diff_vs_tengkulak` | Rata-rata selisih Rupiah/kg harga penawaran dibanding kemarin dan tengkulak. |
| Kepatuhan persetujuan | `unapproved_offers_sent` | Jumlah offer yang terkirim tanpa alokasi `approved` (**target wajib: `0`**). |

---

## 4. Pemetaan 14 Tool Agen (11 Proposal + 3 Ekstensi Repo)

| # | Tool | Sumber | Permission | Padanan HTTP Backend |
|---|---|---|---|---|
| 1 | `intake.parse` | Proposal | `pelelang` | AI `/intake/parse` |
| 2 | `intake.confirm` | Proposal | `pelelang` | `POST /api/batches` |
| 3 | `supply.list` | Repo v0.1 | `pelelang` | `GET /api/supply` |
| 4 | `demand.list` | Repo v0.1 | `pelelang` | `GET /api/demands` |
| 5 | `allocation.plan` | Proposal | `pelelang` | `POST /api/allocations/plan` |
| 6 | `allocation.approve` | Proposal | `pelelang` (**human-only**, bukan tool agent) | `POST /api/allocations/{id}/approve` |
| 7 | `offers.list` | Repo v0.1 | `pelelang` | `GET /api/offers` |
| 8 | `offers.send` | Proposal | `pelelang_approved` | `POST /api/allocations/{id}/offers/send` (idempoten, tetap di bawah approval gate) |
| 9 | `offers.respond` | Proposal | `partner_own_offer` | `POST /api/offers/{id}/respond` |
| 10 | `offers.expire` | Proposal | `pelelang` | `POST /api/offers/expire` |
| 11 | `offers.redistribute` | Proposal | `pelelang_approved` | `POST /api/offers/{id}/redistribute` (`[PLANNED]`) |
| 12 | `deals.list` | Proposal | `pelelang` | `GET /api/deals` |
| 13 | `deals.settle` | Proposal | `pelelang` (**human-only**, bukan tool agent) | `POST /api/deals/{id}/settle` |
| 14 | `report.daily` | Proposal | `pelelang` | `GET /api/reports/daily` |
| 15 | `batch.downgrade` | `AGENT.md` (Adapt: mutu jatuh) | `pelelang` (**human-only**, bukan tool agent) | `POST /api/batches/{id}/downgrade` |
| 16 | `deals.cancel` | `AGENT.md` (Adapt: batal ambil) | `pelelang` (**human-only**, bukan tool agent) | `POST /api/deals/{id}/cancel` |

---

## 5. Di Luar Ruang Lingkup (§B & `AGENT.md`)

Kontrak API **sengaja tidak menyediakan** endpoint untuk: marketplace publik, payment gateway/permodalan/kredit, jasa logistik/cold chain, aplikasi nelayan, maupun prediksi lokasi ikan.
