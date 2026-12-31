# FE → BE Sync Checklist (Sementara)

Daftar item yang saat ini sudah berjalan di **Frontend (`VITE_USE_MOCK=true`)** namun masih perlu dilengkapi/disinkronkan di **`backend/`**, **`ai-service/`**, dan **`api-spec/`** sebelum beralih penuh ke layanan asli.

## 1. Kelola Stok (`/tpi/stock`)
- [x] `POST /api/batches` — tambah batch baru (sudah ada di backend).
- [x] `GET /api/supply` — daftar stok, teralokasi, sisa, kesegaran, urgency (sudah ada di backend).
- [x] `POST /api/batches/:id/downgrade` — turun grade A → B & kedaluwarsakan offer aktif (sudah ada di backend, `human-only`).
- [ ] `PATCH /api/batches/:id` — ubah detail batch (`species`, `kg`, `ice`, `ask_price_per_kg`, `origin_label`, `condition_note`, `photos`). Validasi wajib di server: `kg >= allocated_kg`, perubahan Grade A → B wajib lewat `/downgrade`, khusus role `pelelang`.
- [ ] `DELETE /api/batches/:id` — hapus batch. Validasi wajib di server: tolak `409 INVALID_STATE_TRANSITION` jika `allocated_kg > 0` atau ada offer/deal aktif, khusus role `pelelang`.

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

## 6. Rencana Alokasi & Mode Manual (`/tpi/allocations`)
- [ ] `POST /api/allocations/manual` — buat draft alokasi manual multi-baris (`{ items: [{ batch_id, partner_id, kg, price_per_kg, reason? }] }`) agar operasional tetap jalan 100% walau AI offline atau pelelang ingin override mitra. Validasi server: role `pelelang`, batch bukan `expired`, total `kg` per batch `<= remaining_kg`, partner cocok grade & `<= capacity_free_kg`.
- [ ] `DELETE /api/allocations/:id` — hapus draft alokasi (khusus `status === "draft"` & role `pelelang`) dan lepas reservasi stok/kapasitas.
- [ ] Filter `batch.status !== "expired"` di `backend/src/modules/allocation/service.ts:133` (`planAllocation`) agar batch kedaluwarsa tidak ikut direncanakan.
- [ ] Selaraskan `PATCH /api/allocations/:id/lines` agar ikut memvalidasi `kg <= remaining_kg` batch (bukan hanya kapasitas mitra).

## 7. Penawaran & Redistribusi Manual (`/tpi/offers`)
- [ ] Dukung body opsional `{ partner_id?, kg?, price_per_kg? }` pada `POST /api/offers/:id/redistribute` agar pelelang dapat memilih mitra pengganti secara manual saat AI mati atau auto-redistribute tidak menemukan kandidat (validasi grade sama, `kg <= capacity_free_kg`, `price_per_kg > 0`).
- [ ] Cegah double-redistribute pada satu offer `rejected`/`expired` (simpan relasi `redistributed_offer_id` atau tolak `409 INVALID_STATE_TRANSITION`).

## 8. Transaksi & Pelunasan Piutang (`/tpi/deals`)
- [x] `POST /api/deals/:id/cancel` sudah tersedia di backend dan kini terhubung di UI (`/tpi/deals`).
- [ ] Tambah endpoint `POST /api/deals/:id/pay` (atau `PATCH /api/deals/:id/payment`) untuk mencatat pembayaran lanjutan pada deal `settled` yang masih bersisa piutang (`paid_amount < receivable`).
- [ ] Pastikan `POST /api/deals/:id/settle` memvalidasi `status === "locked"`, `actual_kg >= 0`, `paid_amount >= 0`, dan `paid_amount <= receivable`.

---

> **Catatan:** Jika seluruh item di atas sudah terpenuhi dan terverifikasi terhadap backend & ai-service asli, **file `FE_BE_SYNC_TODO.md` ini bisa dihapus**.
