# Katalog Kode Error Baku — Backend & AI Service (v1)

Semua error pada endpoint bisnis (kecuali `/api/auth/*` native Better Auth) wajib mengembalikan `{ "success": false, "message": "...", "code": "..." }`.

## Tabel Kode Error

| HTTP | `code` | Service | Arti & Kondisi Pemicu |
|---|---|---|---|
| `400` | `VALIDATION_ERROR` | BE, AI | Payload/query/param tidak lolos validasi Zod v4 (mis. `kg <= 0`, `ice` bukan `aman/menipis/habis`, `batch_ids` kosong). Sertakan `errors[]`. |
| `400` | `BAD_REQUEST` | BE, AI | Request tidak valid secara umum atau JSON malformed. |
| `400` | `INVALID_ACCEPT_PRICE` | BE | `action: "accept"` membawa `price_per_kg` berbeda dari harga penawaran/hasil nego. Perubahan harga wajib memakai `action: "negotiate"`. |
| `400` | `EXCEEDED_OFFER_KG` | BE | `kg` pada `accept`/`negotiate` melebihi `offer.kg`. |
| `400` | `AUDIO_FILE_REQUIRED` | BE, AI | Multipart upload pada `/intake-audio` atau `/intake/audio` tidak menyertakan field `file`. |
| `401` | `UNAUTHENTICATED` | BE | Tidak ada cookie session Better Auth yang valid / sudah kedaluwarsa. |
| `403` | `FORBIDDEN_ROLE` | BE | Role session tidak berwenang (mis. `mitra` mengakses endpoint khusus `pelelang`). |
| `403` | `FORBIDDEN_OFFER_OWNER` | BE | `mitra` mencoba merespons penawaran milik mitra lain (Proposal Guardrail #3). |
| `403` | `PARTNER_NOT_LINKED` | BE | Akun `mitra` tidak memiliki `partner_id` valid. |
| `403` | `INVALID_INTERNAL_KEY` | AI | Header `x-internal-key` tidak sesuai `AI_SERVICE_KEY`. |
| `404` | `NOT_FOUND` | BE, AI | Resource umum tidak ditemukan. |
| `404` | `BATCH_NOT_FOUND` | BE | Salah satu `batch_ids` tidak ada di database. |
| `404` | `ALLOCATION_NOT_FOUND` | BE | `allocation_id` tidak ditemukan. |
| `404` | `OFFER_NOT_FOUND` | BE | `offer_id` tidak ditemukan. |
| `404` | `DEAL_NOT_FOUND` | BE | `deal_id` tidak ditemukan. |
| `404` | `PARTNER_NOT_FOUND` | BE | `partner_id` tidak ditemukan. |
| `404` | `AUTH_SIGNUP_DISABLED` | BE | `POST /api/auth/sign-up/email` sengaja dinonaktifkan (akun dibuat admin/seed). |
| `409` | `APPROVAL_GATE_LOCKED` | BE | Pengiriman atau redistribusi ditolak karena alokasi belum berstatus `approved` (Proposal Guardrail #2). |
| `409` | `INVALID_STATE_TRANSITION` | BE | Transisi status ilegal (mis. approve ulang alokasi yang sudah `approved`, atau accept offer yang sudah `expired`/`rejected`). |
| `409` | `INSUFFICIENT_STOCK` | BE | Sisa stok batch tidak mencukupi saat `SELECT ... FOR UPDATE` penguncian deal (balapan dua mitra). |
| `409` | `CAPACITY_EXCEEDED` | BE | Rencana/revisi/approval melebihi sisa kapasitas harian mitra (Asia/Jakarta). |
| `409` | `DEAL_ALREADY_SETTLED` | BE | Deal bukan berstatus `locked` sehingga tidak bisa di-`settle` ulang. |
| `409` | `ESCALATED_NEGOTIATION_LOCKED` | BE | Offer sedang `negotiating` di luar batas izin dan belum ada approval eksplisit dari `pelelang`. |
| `429` | `LLM_RATE_LIMITED` | AI | Kuota/rate limit Groq tercapai (mis. 10 RPM / 8000 TPM) dan retry habis. |
| `500` | `INTERNAL_ERROR` | BE, AI | Kesalahan tak terduga di server (detail stack trace hanya di log server). |
| `502` | `LLM_UPSTREAM_ERROR` | AI | Respons provider OpenAI-compatible/Groq gagal atau di luar skema JSON. |
| `502` | `STT_UPSTREAM_ERROR` | AI, BE | Transkripsi audio Groq `whisper-large-v3-turbo` gagal. |
| `503` | `AI_SERVICE_UNAVAILABLE` | BE | `ai-service` (`AI_SERVICE_URL`) mati, timeout, atau tidak terjangkau. |
| `503` | `DATABASE_UNAVAILABLE` | BE | MySQL tidak dapat dihubungi saat health check atau transaksi. |
