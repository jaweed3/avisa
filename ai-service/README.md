# Avisa AI Service

Service terpisah untuk seluruh kebutuhan AI, LLM, Speech-to-Text, parsing intake/balasan mitra, dan orkestrasi agen Avisa. Service ini **tidak mengakses database MySQL secara langsung** — seluruh aksi data wajib melalui HTTP API `backend/` (`BACKEND_URL`).

## Menjalankan Lokal

```bash
cp .env.example .env   # isi LLM_API_KEY jika memakai Groq asli
bun install
bun run dev            # jalan di http://localhost:3001
bun run check          # oxlint, prettier, tsc, bun test
```

## Endpoint Utama

| Method & Path | Fungsi |
|---|---|
| `GET /health` | Status service, ketersediaan `LLM_API_KEY`, dan model aktif |
| `POST /intake/parse` | Ekstraksi teks tangkapan pelelang → batch terstruktur (LLM / fallback deterministik) |
| `POST /intake/audio` | Transkripsi audio Groq Whisper + ekstraksi batch |
| `POST /reply/parse` | Ekstraksi balasan mitra WhatsApp → `{ reply, source }` |
| `GET /agent/tools` | Katalog 14 spesifikasi tool & kebijakan akses |
| `POST /agent/run` | Entrypoint orkestrasi agen AI (terhubung ke backend lewat HTTP adapter) |

Jika `AI_SERVICE_KEY` diisi, seluruh endpoint selain `/health` wajib membawa header `x-internal-key`.
