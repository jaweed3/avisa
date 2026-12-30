# Avisa AI Service

Service terpisah untuk seluruh kebutuhan AI, LLM, Speech-to-Text, parsing intake/balasan mitra, dan orkestrasi agen Avisa. Service ini **tidak mengakses database MySQL secara langsung** — seluruh aksi data wajib melalui HTTP API `backend/` (`BACKEND_URL`).

## Menjalankan Lokal

```bash
cp .env.example .env   # isi kredensial provider chat (default opencode-go)
bun install
bun run dev            # jalan di http://localhost:3001
bun run check          # oxlint, prettier, tsc, bun test
```

## Provider LLM (ganti lewat env, bukan kode)

Adapter chat memakai API OpenAI-compatible. Provider dipilih lewat `LLM_PROVIDER`:

| `LLM_PROVIDER` | Env kunci | Base URL | Model default |
|---|---|---|---|
| `opencode-go` (default) | `OPENCODE_GO_API_KEY` | `https://opencode.ai/inference/go/openai/v1` | `hy4-flash` |
| `groq` | `GROQ_API_KEY` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-20b` |
| `openrouter` | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-exp:free` |
| `custom` | `LLM_API_KEY` + `LLM_BASE_URL` sendiri | bebas | `LLM_MODEL` |

- `LLM_MODEL` menimpa model default preset; `LLM_FALLBACK_MODELS` (pisah koma) dicoba otomatis saat model utama kena rate limit / error / timeout. Default opencode-go: `glm-5.3-flash,beam-contributor,iceman-contributor-free` (model murah & gratis).
- `LLM_TIMEOUT_MS` (default 60000) membatasi satu panggilan chat.
- Provider `opencode-go` mengirim header `x-opencode-session` (UUID per client) karena gateway-nya mewajibkan itu.
- **STT punya kredensial sendiri** (`STT_BASE_URL`, `STT_API_KEY` atau `GROQ_API_KEY`, `STT_MODEL`) karena provider chat belum tentu punya endpoint audio.
- Tanpa kunci, semua endpoint AI tetap hidup lewat fallback deterministik.

## Endpoint Utama

| Method & Path | Fungsi |
|---|---|
| `GET /health` | Status service, `llm_available`, `provider`, `model`, `fallback_models`, `stt_model` |
| `POST /intake/parse` | Ekstraksi teks tangkapan pelelang → batch terstruktur (LLM / fallback deterministik) |
| `POST /intake/audio` | Transkripsi audio Groq Whisper + ekstraksi batch |
| `POST /reply/parse` | Ekstraksi balasan mitra WhatsApp → `{ reply, source }` |
| `GET /agent/tools` | Katalog 16 spesifikasi tool & kebijakan akses |
| `POST /agent/run` | Entrypoint orkestrasi agen AI (terhubung ke backend lewat HTTP adapter) |

Jika `AI_SERVICE_KEY` diisi, seluruh endpoint selain `/health` wajib membawa header `x-internal-key`.
