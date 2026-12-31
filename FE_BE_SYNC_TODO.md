# FE → BE Sync Checklist (Sementara)

Daftar item yang saat ini sudah berjalan di **Frontend (`VITE_USE_MOCK=true`)** namun masih perlu dilengkapi/disinkronkan di **`backend/`**, **`ai-service/`**, dan **`api-spec/`** sebelum beralih penuh ke layanan asli.

## 1. Kelola Stok (`/tpi/stock`)
- [x] `POST /api/batches` — tambah batch baru (sudah ada di backend).
- [x] `GET /api/supply` — daftar stok, teralokasi, sisa, kesegaran, urgency (sudah ada di backend).
- [x] `POST /api/batches/:id/downgrade` — turun grade A → B & kedaluwarsakan offer aktif (sudah ada di backend, `human-only`).
- [ ] `PATCH /api/batches/:id` — ubah detail batch (`species`, `kg`, `ice`, `ask_price_per_kg`, `origin_label`, `condition_note`, `photos`). Validasi wajib di server: `kg >= allocated_kg`, perubahan Grade A → B wajib lewat `/downgrade`, khusus role `pelelang`.
- [ ] `DELETE /api/batches/:id` — hapus batch. Validasi wajib di server: **hanya diizinkan dalam 1 menit pertama (60 detik)** sejak `created_at` (tolak `409 DELETE_WINDOW_EXPIRED` jika lewat) dan tolak `409 INVALID_STATE_TRANSITION` jika `allocated_kg > 0` atau ada offer/deal aktif, khusus role `pelelang`.

## 2. Foto & Detail Akad Tangkapan (TPI → Mitra)
- [ ] Tambah kolom opsional pada `batches` (atau tabel `batch_photos`): `origin_label`, `condition_note`, `photos[]` (object key di RustFS S3 lewat `backend/src/infra/s3.ts`).
- [ ] Tambah endpoint upload foto batch (validasi MIME gambar JPG/PNG/WebP + batas ukuran).
- [ ] Sertakan field opsional `species`, `grade`, `ice`, `photos`, `origin_label`, `condition_note` pada respons `GET /api/offers` agar kartu penawaran mitra menampilkan kondisi fisik lengkap.

## 3. Tiket Bukti Hak Ambil / Kode Lelang (`Pickup Ticket`)
- [ ] Tambah kolom pada `deals`: `ticket_code` (unik, contoh `AVS-4M9K`), `pickup_location`, `pickup_deadline_at`.
- [ ] Generate `ticket_code` otomatis di transaksi lock deal (`accept` dan `approve-negotiation`).
- [ ] Sertakan `species`, `grade`, `photo_url` pada respons `GET /api/deals` (dan pastikan pencarian kode tiket di `/tpi/deals` tetap cocok).

## 4. Kontrak Eskalasi Nego & Pendaftaran
- [x] `frontend/src/pages/OffersPage.tsx` sudah diperbaiki untuk memanggil `POST /api/offers/:id/approve-negotiation` (`{ decision, confirm: true }`).
- [ ] Rancang & putuskan alur pendaftaran `/register` (saat ini `POST /api/auth/sign-up/email` sengaja `404` di backend untuk mengunci role `pelelang`). Jika diaktifkan, batasi khusus pengajuan `mitra`.

## 5. Sinkronisasi Spec, Guardrail & Env Produksi
- [ ] Perbarui `api-spec/scripts/specs/backend.ts`, jalankan `bun run api-spec/scripts/generate.ts && bun run api-spec/scripts/validate.ts`.
- [ ] Perbarui `api-spec/standards/auth-and-guardrails.md` & `backend/tests/rbac-matrix.test.ts` untuk setiap endpoint baru.
- [ ] Isi kredensial provider LLM/STT di `ai-service/.env` (`OPENCODE_GO_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`) agar `llm_available: true`.
- [ ] Saat deploy/uji backend asli: set `frontend/.env` ke `VITE_USE_MOCK=false`, `VITE_APP_ENV=prod`, dan isi `VITE_API_BASE_URL` bila FE & BE berbeda domain.

---

> **Catatan:** Jika seluruh item di atas sudah terpenuhi dan terverifikasi terhadap backend & ai-service asli, **file `FE_BE_SYNC_TODO.md` ini bisa dihapus**.
