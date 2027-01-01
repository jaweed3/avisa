# FE → BE Sync Checklist (Sementara)

Daftar item yang saat ini sudah berjalan di **Frontend (`VITE_USE_MOCK=true`)** namun masih perlu dilengkapi/disinkronkan di **`backend/`**, **`ai-service/`**, dan **`api-spec/`** sebelum beralih penuh ke layanan asli.

## 1. Kelola Stok (`/tpi/stock`)

- [x] `POST /api/batches` — tambah batch baru (sudah ada di backend).
- [x] `GET /api/supply` — daftar stok, teralokasi, sisa, kesegaran, urgency (sudah ada di backend).
- [x] `POST /api/batches/:id/downgrade` — turun grade A ke B & kedaluwarsakan offer aktif (sudah ada di backend, `human-only`).
- [x] `PATCH /api/batches/:id` — ubah detail batch (`species`, `kg`, `ice`, `ask_price_per_kg`, `origin_label`, `condition_note`, `photos`). Validasi wajib di server: `kg >= allocated_kg`, perubahan Grade A ke B wajib lewat `/downgrade`, khusus role `pelelang`.
- [x] `DELETE /api/batches/:id` — hapus batch. Validasi wajib di server: tolak `409 INVALID_STATE_TRANSITION` jika `allocated_kg > 0` atau ada offer/deal aktif, khusus role `pelelang`.

## 2. Foto & Detail Akad Tangkapan (TPI ke Mitra)

- [x] Tambah kolom opsional pada `batches`: `origin_label`, `condition_note`, `photos[]` (object key di RustFS S3 privat lewat `backend/src/infra/s3.ts`, prefix `batches/photos/YYYY-MM-DD/<uuid>.<ext>`).
- [x] Tambah endpoint upload foto batch `POST /api/batches/photos` (validasi MIME & magic bytes JPG/PNG/WebP, maks 5 MB) + proxy baca terautentikasi `GET /api/batches/photos/:date/:filename` (tanpa URL S3 publik).
- [x] Sertakan field opsional `species`, `grade`, `ice`, `photos`, `origin_label`, `condition_note` pada respons `GET /api/offers`.

## 3. Tiket Bukti Hak Ambil / Kode Lelang (`Pickup Ticket`)

- [x] Tambah kolom pada `deals`: `ticket_code` (unik, contoh `AVS-4M9K`), `pickup_location`, `pickup_deadline_at`.
- [x] Generate `ticket_code` otomatis di transaksi lock deal (`accept` dan `approve-negotiation`).
- [x] Sertakan `species`, `grade`, `photo_url` pada respons `GET /api/deals` (termasuk di `/respond` & `/approve-negotiation`).

## 4. Kontrak Eskalasi Nego & Pendaftaran

- [x] `frontend/src/pages/OffersPage.tsx` sudah diperbaiki untuk memanggil `POST /api/offers/:id/approve-negotiation` (`{ decision, confirm: true }`).
- [ ] **(Ditunda sesuai permintaan)** Rancang & putuskan alur pendaftaran `/register` (saat ini `POST /api/auth/sign-up/email` sengaja `404` di backend untuk mengunci role `pelelang`). Jika diaktifkan nanti, batasi khusus pengajuan `mitra`.

## 5. Sinkronisasi Spec, Guardrail & Env Produksi

- [x] Perbarui `api-spec/scripts/specs/backend.ts`, jalankan `bun run api-spec/scripts/generate.ts && bun run api-spec/scripts/validate.ts` (0 errors, 40 unique ops).
- [x] Perbarui `api-spec/standards/auth-and-guardrails.md`, `api-spec/standards/error-codes.md`, & `backend/tests/rbac-matrix.test.ts` (+ `backend/tests/sync-features.test.ts`).
- [ ] **(Kredensial lokal user)** Isi kredensial provider LLM di `ai-service/.env` (`OPENCODE_GO_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`) bila ingin mengaktifkan mode LLM (`llm: true`). STT lokal TinyASR tidak butuh kredensial — cukup `bun run fetch:tinyasr` + `ffmpeg`.
- [x] `frontend/.env` lokal sudah dialihkan ke `VITE_USE_MOCK=false` (untuk deploy produksi, set `VITE_APP_ENV=prod` dan `VITE_API_BASE_URL` bila FE & BE berbeda domain).

## 6. Rencana Alokasi & Mode Manual (`/tpi/allocations`)

- [x] `POST /api/allocations/manual` — buat draft alokasi manual multi-baris agar operasional tetap jalan saat AI offline. Validasi server: role `pelelang`, batch bukan `expired`, total `kg` per batch `<= remaining_kg`, partner cocok grade & `<= capacity_free_kg`.
- [x] `DELETE /api/allocations/:id` — hapus draft alokasi (khusus `status === "draft"` & role `pelelang`) dan lepas reservasi stok/kapasitas.
- [x] Filter `batch.status !== "expired"` di `planAllocation`.
- [x] Selaraskan `PATCH /api/allocations/:id/lines` agar ikut memvalidasi `kg <= available` batch.

## 7. Penawaran & Redistribusi Manual (`/tpi/offers`)

- [x] Dukung body opsional `{ partner_id?, kg?, price_per_kg? }` pada `POST /api/offers/:id/redistribute`.
- [x] Cegah double-redistribute pada satu offer `rejected`/`expired` (`redistributed_offer_id` + `409 INVALID_STATE_TRANSITION`).

## 8. Transaksi & Pelunasan Piutang (`/tpi/deals`)

- [x] `POST /api/deals/:id/cancel` sudah tersedia di backend dan terhubung di UI (`/tpi/deals`).
- [x] Tambah endpoint `POST /api/deals/:id/pay` untuk mencatat pembayaran lanjutan pada deal `settled` yang masih bersisa piutang.
- [x] Pastikan `POST /api/deals/:id/settle` memvalidasi `status === "locked"`, `actual_kg >= 0`, `paid_amount >= 0`, dan `paid_amount <= receivable`.

## 9. Audit Silang FE ↔ BE ↔ AI Agent (1 Jan 2027)

Audit ulang lewat graph codebase (3859 node, 13672 edge) + pembandingan path/field otomatis. Hasil: kontrak FE↔BE↔ai-service sudah sinkron (195 test backend, 74 test ai-service, semua op `api-spec` cocok dengan route nyata). Diperbaiki pada audit ini:

- [x] Semua `<img>` foto batch memakai `resolveMediaUrl()` (sebelumnya 6 komponen merender path mentah → gambar rusak bila `VITE_API_BASE_URL` beda domain): `PartnerOfferCard`, `OffersTable`, `PickupTicketModal`, `SupplyFreshnessTable`, `StockTable`, `PhotoPreviewModal`.
- [x] FE tidak lagi membuang jawaban akhir agen: `POST /api/agent/run` mengembalikan `text` (memuat instruksi approval gate "balas YA"), kini disimpan sebagai `agentAnswer` + kartu **Jawaban Agen** di panel jejak (fallback ke langkah trace `kind: "final"` untuk run lama).
- [x] Trace agen menampilkan `kind` (tool/guardrail/final) dan `error_code` per langkah; sebelumnya langkah gagal tampak seperti sukses.
- [x] `POST /api/auth/sign-in/social` (login Google) masuk `api-spec` (spec + Bruno `02-auth/06-sign-in-social.yml`); unique op backend 48 → 49.

Sisa yang butuh keputusan manusia:

- [ ] **(Ditunda sesuai permintaan)** Alur `/register` / `POST /api/auth/sign-up/email` (sengaja `404`).
- [ ] **Mode mock FE (`VITE_USE_MOCK=true`) sudah drift**: `frontend/src/mocks/mockAdapter.ts` (1948 baris) hanya melayani ~22 dari ~50 endpoint nyata, jadi mode mock gagal untuk intake, undangan, foto, aksi offer/deal, approve, downgrade. Pilih: hapus mode mock sepenuhnya (docs tidak merujuknya) atau lengkapi adapter-nya.

---

> **Catatan:** Seluruh item teknis sinkronisasi FE-BE, S3 proxy privat, `api-spec`, dan uji live Playwright sudah terpenuhi & terverifikasi. File ini hanya menyisakan item `/register` (ditunda) dan keputusan mode mock di atas; bisa dihapus kapan saja setelah keduanya diputuskan.
