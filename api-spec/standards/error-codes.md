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
| `400` | `AUDIO_INVALID` | BE, AI | File audio melebihi 10 MB atau tipe MIME tidak didukung (webm/ogg/mpeg/wav/mp4). |
| `400` | `IMAGE_FILE_REQUIRED` | BE, AI | Multipart upload pada `/intake-image` atau `/intake/image` tidak menyertakan field `file`. |
| `400` | `IMAGE_INVALID` | BE, AI | File gambar melebihi 10 MB atau tipe MIME tidak didukung (jpeg/png/webp). |
| `400` | `VALIDATION_ERROR` (tugas agent) | BE | `tasks[].tool` bukan tool agent (mis. tool keputusan manusia seperti `allocation.approve`), goal > 2000 karakter, atau tasks > 10. |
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
| `409` | `PHONE_ALREADY_USED` | BE | Nomor WhatsApp pada `PATCH /api/partners/me` sudah terdaftar untuk mitra lain. |
| `409` | `PARTNER_WA_MISSING` | BE | Mode `baileys`: mitra penerima penawaran belum punya nomor WhatsApp di `partners.phone`. Approve alokasi / kirim penawaran / redistribusi manual ditolak eksplisit; alokasi tetap `draft`, tidak ada offer `sent` yatim. Redistribusi otomatis melewati mitra seperti ini dan pelelang diberi notifikasi `wa-blocked:<offer_id>`. |
| `409` | `PARTNER_WA_UNVERIFIED` | BE | Mode `baileys`: nomor mitra terdaftar tetapi baris `wa_accounts` untuk nomor itu belum berstatus `verified`. Tidak ada offer yang diterbitkan. |
| `404` | `INVITE_NOT_FOUND` | BE | Token undangan mitra tidak dikenal (`GET /api/invites/{token}`, `POST /api/invites/{token}/accept`). |
| `409` | `INVITE_ALREADY_USED` | BE | Link undangan sekali pakai sudah pernah dipakai. |
| `409` | `OFFER_EXPIRED` | BE | Balasan atau keputusan nego datang sesudah `deadline_at` penawaran. |
| `409` | `INVITE_EXPIRED` | BE | Link undangan sudah lewat `expires_at` (berlaku 7 hari). |
| `403` | `INVITE_EMAIL_MISMATCH` | BE | Email akun login berbeda dengan email yang diikat pada undangan. |
| `409` | `USER_ALREADY_BOUND` | BE | Akun sudah tertaut ke data mitra lain; undangan tidak bisa ditautkan ulang. |
| `409` | `DEAL_ALREADY_SETTLED` | BE | Deal bukan berstatus `locked` sehingga tidak bisa di-`settle` ulang. |
| `409` | `ESCALATED_NEGOTIATION_LOCKED` | BE | Offer sedang `negotiating` di luar batas izin dan belum ada approval eksplisit dari `pelelang`. |
| `409` | `IDEMPOTENCY_CONFLICT` | BE | `Idempotency-Key` yang sama dikirim ulang untuk method/route berbeda. |
| `409` | `AGENT_TOOL_BUDGET_EXCEEDED` | AI, BE | Run agent melewati batas panggilan tool per run (`AGENT_MAX_TOOL_CALLS`, default 24). |
| `429` | `RATE_LIMITED` | BE | Rate limit per aktor terlampaui: login gagal 5x/15 menit, `/api/agent/run` 10x/5 menit, intake/expire 30x/menit, pesan WA masuk 20x/menit per nomor. |
| `429` | `LLM_RATE_LIMITED` | AI | Semua model (utama + `LLM_FALLBACK_MODELS`) kena rate limit provider dan retry habis. |
| `429` | `BUDGET_EXCEEDED` | BE | Kuota harian run agent per user habis (`AGENT_DAILY_MAX_RUNS`, default 200). |
| `429` | `AGENT_BUDGET_EXCEEDED` | AI, BE | Batas token per run terlampaui (`AGENT_MAX_TOKENS_PER_RUN`, default 50000). |
| `500` | `INTERNAL_ERROR` | BE, AI | Kesalahan tak terduga di server (detail stack trace hanya di log server). |
| `502` | `LLM_UPSTREAM_ERROR` | AI | Respons provider OpenAI-compatible/Groq gagal atau di luar skema JSON. |
| `502` | `STT_UPSTREAM_ERROR` | AI, BE | Transkripsi audio gagal di provider STT: TinyASR lokal (model belum diunduh / ffmpeg gagal / WASM error) atau Groq Whisper cloud. |
| `502` | `OCR_UPSTREAM_ERROR` | AI, BE | OCR nota gagal di server OCR lokal (`llama-server` GLM-OCR mati, timeout, atau jawaban tanpa teks). |
| `503` | `AI_SERVICE_UNAVAILABLE` | BE | `ai-service` (`AI_SERVICE_URL`) mati, timeout, atau tidak terjangkau. |
| `503` | `DATABASE_UNAVAILABLE` | BE | MySQL tidak dapat dihubungi saat health check atau transaksi. |
| `503` | `STORAGE_UNAVAILABLE` | BE | Object storage RustFS S3 belum dikonfigurasi, mati, atau bucket tidak tersedia. |
| `503` | `AGENT_DISABLED` | BE | Kill switch `AGENT_ENABLED=0`: `/api/agent/run` dimatikan. |
