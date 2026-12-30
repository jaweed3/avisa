# Batas Service: Backend (`:3000`) ↔ AI Service (`:3001`)

Avisa memisahkan **3 komponen independen** agar tim fullstack dan tim AI dapat bekerja paralel tanpa saling mengunci:

```text
frontend/ (:5173)  ──Cookie Session──▶  backend/ (:3000)  ──x-internal-key──▶  ai-service/ (:3001)
                                            │                                        │
                                            ▼                                        ▼
                                   MySQL 9.7 (16 tabel)                    Groq OpenAI-compatible
                                   + Outbox / Baileys                      (gpt-oss-20b, whisper-large-v3-turbo)
                                                                           + Fallback Deterministik
```

## Pembagian Tanggung Jawab

| Komponen | Boleh Diakses | Dilarang |
|---|---|---|
| `frontend/` | HTTP ke `backend/` (`/api/*` + cookie session) | Memanggil `ai-service/` langsung dari browser |
| `backend/` | MySQL/Drizzle, Better Auth, logika bisnis deterministik, WhatsApp worker, HTTP ke `ai-service/` | Menyimpan prompt/client LLM atau Whisper SDK |
| `ai-service/` | Groq API (`gpt-oss-20b`, `whisper-large-v3-turbo`), parser fallback deterministik, loop orkestrasi agen, HTTP callback ke `backend/` | Koneksi langsung ke MySQL, `DATABASE_URL`, atau tabel auth |

## Alur Error & Fallback

1. **Jika `LLM_API_KEY` kosong / Groq kena `429` / output LLM tidak valid**:
   - `ai-service/` tetap mengembalikan HTTP `200` dengan `data.source: "fallback"` dan `data.warnings[]` yang jujur agar operasional pelelang tidak berhenti (sesuai Proposal §D.3).
   - Jika caller meminta mode ketat/upstream error di masa depan, kode error standar yang dipakai adalah `429 LLM_RATE_LIMITED` atau `502 LLM_UPSTREAM_ERROR`.
2. **Jika `ai-service/` mati / timeout**:
   - `GET /api/health` di `backend/` **tetap `200 OK`** dengan `data.ai_service: false, data.llm: false`.
   - Endpoint yang membutuhkan AI (`POST /api/batches/intake`, `POST /api/batches/intake-audio`, `POST /api/agent/run`) mengembalikan **`503 AI_SERVICE_UNAVAILABLE`**.
3. **Header Internal (`x-internal-key`)**:
   - Jika `AI_SERVICE_KEY` diisi di env kedua service, `backend/` wajib mengirim `x-internal-key: <AI_SERVICE_KEY>`. Jika kosong/salah, `ai-service/` menolak dengan `403 INVALID_INTERNAL_KEY`.
