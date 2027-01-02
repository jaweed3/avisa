# Avisa AI Service

Service terpisah untuk seluruh kebutuhan AI, LLM, Speech-to-Text, parsing intake/balasan mitra, dan orkestrasi agen Avisa. Service ini **tidak mengakses database MySQL secara langsung** — seluruh aksi data wajib melalui HTTP API `backend/` (`BACKEND_URL`).

## Menjalankan Lokal

```bash
cp .env.example .env   # isi kredensial provider chat (default opencode-go)
bun install
bun run fetch:tinyasr  # unduh model STT lokal TinyASR sekali (butuh ffmpeg di PATH)
bun run dev            # jalan di http://localhost:3001
bun run check          # oxlint, prettier, tsc, bun test
```

## Provider LLM (ganti lewat env, bukan kode)

Adapter chat memakai API OpenAI-compatible. Provider dipilih lewat `LLM_PROVIDER`:

| `LLM_PROVIDER` | Env kunci | Base URL | Model default |
|---|---|---|---|
| `opencode-go` (default) | `OPENCODE_GO_API_KEY` | `https://opencode.ai/inference/go/openai/v1` | `hy4-flash` |
| `nararouter` | `NARAROUTER_API_KEY` | `https://router.bynara.id/v1` | `mistral-medium-free` (cadangan `glm-5.3-flash-free`, `subq-savant-1.5`) |
| `groq` | `GROQ_API_KEY` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-20b` |
| `openrouter` | `OPENROUTER_API_KEY` | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-exp:free` |
| `custom` | `LLM_API_KEY` + `LLM_BASE_URL` sendiri | bebas | `LLM_MODEL` |

- `LLM_MODEL` menimpa model default preset; `LLM_FALLBACK_MODELS` (pisah koma) dicoba otomatis saat model utama kena rate limit / error / timeout. Default opencode-go: `glm-5.3-flash,deepseek-v4.1-flash,mimo-v2.6-flash` (model murah). Nama tool di wire disanitasi `[a-zA-Z0-9_-]` (mis. `intake.parse` → `intake_parse`) lalu dipetakan balik, karena sebagian upstream menolak titik.
- `LLM_TIMEOUT_MS` (default 60000) membatasi satu panggilan chat.
- `BACKEND_TIMEOUT_MS` (default 15000) membatasi satu panggilan tool ke backend; respons backend divalidasi skema per tool.
- Provider `opencode-go` mengirim header `x-opencode-session` (UUID per client) karena gateway-nya mewajibkan itu.
- STT default memakai TinyASR lokal (lihat bagian di bawah); Groq Whisper cloud hanya fallback opsional lewat `STT_PROVIDER=groq`.
- Tanpa kunci, semua endpoint AI tetap hidup lewat fallback deterministik.

## STT lokal (TinyASR, default)

Audio (voice note WhatsApp, upload) ditranskripsi **di dalam proses ai-service** memakai WASM resmi
TinyASR — tanpa server terpisah, tanpa Rust, tanpa cloud; audio tidak keluar mesin. Provider dipilih
lewat `STT_PROVIDER`: `tinyasr` (default) atau `groq` (cloud Whisper; butuh `STT_API_KEY`/`GROQ_API_KEY`).

- Aset (gitignored di `models/tinyasr/`): `tinyasr.wasm` (0,9 MB), `id-ms.tzf` (model INT4
  Indonesia+Melayu 35 MB), `silero_vad.onnx` (VAD), `tinypar.tpar` — diunduh `bun run fetch:tinyasr`
  dengan SHA-256 dipin (`scripts/fetch-tinyasr.ts`). Sumber resmi: `github.com/dkaraush/tinyasr` +
  `huggingface.co/TelegramMessenger/TinyASR` (Apache-2.0).
- Butuh `ffmpeg` di PATH: decode ogg/opus/mp3/webm → PCM 16 kHz mono via stdin pipe (`Bun.spawn`).
- Context biasing glossary domain (`src/llm/stt/glossary.ts`) supaya "grade A", "es aman", nama ikan
  tidak hilang; transkrip dirapikan `normalize.ts` (`grade AS` → `grade A es`).
- Env: `TINYASR_LANG` (default `id`), `TINYASR_BEAM` (default 4), `TINYASR_MODEL_DIR`,
  `TINYASR_MODEL_FILE`, `TINYASR_CONTEXT` (timpa glossary).
- Performa: model dimuat sekali (~70 ms), transkripsi ~16–22× realtime single-thread; panggilan
  diserialkan karena satu instance WASM (allocator + model global).
- File: `src/llm/stt/{ports,index,tinyasr,groq,glossary,normalize}.ts`.

## OCR nota timbangan (GLM-OCR via llama.cpp)

Foto nota timbangan (`/intake/image`) dibaca dengan GLM-OCR 0,9B yang dijalankan `llama-server`
(llama.cpp) di GPU `pc-putih` (RTX 4060). ai-service tidak memuat model apa pun; ia hanya memanggil
endpoint OpenAI-compatible lokal `OCR_BASE_URL` (default `http://127.0.0.1:8090`) dengan prompt
`Text Recognition:`, lalu teks hasilnya masuk `parseIntake` yang sama dengan intake teks/audio.

- Env: `OCR_BASE_URL` (default `http://127.0.0.1:8090`), `OCR_MODEL` (default `GLM-OCR`),
  `OCR_TIMEOUT_MS` (default 60000).
- Model: `GLM-OCR-Q8_0.gguf` (950 MB) + `mmproj-GLM-OCR-Q8_0.gguf` (484 MB) dari
  `huggingface.co/ggml-org/GLM-OCR-GGUF`; biner `llama-b13895-bin-ubuntu-cuda-12.8-x64` + cudart.
- Service: unit systemd user `avisa-ocr.service` (`deploy/systemd/avisa-ocr.service`) di pc-putih,
  listen `127.0.0.1:8090` (loopback, tidak diekspos ke internet).
- Performa ukur di nota sintetis: ~2–3 detik/gambar (Q8, `-ngl 99`).
- File: `src/llm/ocr/{ports,index,glm-ocr}.ts`, validasi mime di `src/http/image.ts`.
- Jika `llama-server` mati, route membalas `502 OCR_UPSTREAM_ERROR`; intake teks dan audio tetap jalan.

## Endpoint Utama

| Method & Path | Fungsi |
|---|---|
| `GET /health` | Status service, `llm_available`, `provider`, `model`, `fallback_models`, `stt_provider`, `stt_model`, `ocr_provider`, `ocr_model` |
| `POST /intake/parse` | Ekstraksi teks tangkapan pelelang → batch terstruktur (LLM / fallback deterministik) |
| `POST /intake/audio` | Transkripsi audio STT lokal TinyASR (fallback Groq Whisper) + ekstraksi batch |
| `POST /intake/image` | OCR nota timbangan GLM-OCR (llama.cpp lokal) + ekstraksi batch |
| `POST /reply/parse` | Ekstraksi balasan mitra WhatsApp → `{ reply, source }` |
| `GET /agent/tools` | Katalog 28 spesifikasi tool (22 `authority: agent` + 6 `authority: human`), diturunkan dari definisi tool di `src/agent/tools/` |
| `POST /agent/run` | Entrypoint orkestrasi agen AI (terhubung ke backend lewat HTTP adapter) |

Jika `AI_SERVICE_KEY` diisi, seluruh endpoint selain `/health` wajib membawa header `x-internal-key`
(dibandingkan `timingSafeEqual`; wajib ≥ 32 karakter saat `NODE_ENV=production`, kalau tidak service menolak start).

## Guardrail agent

- Tool `authority: "human"` (approval, batal, settle, turun grade) tidak pernah dikirim ke LLM.
- Model hanya menerima tool yang relevan untuk peran pemanggil dan konteks tugas (pelelang 20, mitra 10 dari 22 tool agent) beserta bagian system prompt yang sepadan; panggilan terlarang tetap ditolak policy.
- Batas run: 16 langkah, 4 tool call/langkah, `AGENT_MAX_TOOL_CALLS` (24/run), `AGENT_MAX_TOKENS_PER_RUN` (50000); cache bacaan; idempotensi per run; disiplin rencana.
- Output tool dipotong 4000 karakter dan dibungkus `<tool_output>`; system prompt menegaskan isinya data, bukan instruksi.
- Body maksimal 10 MB; audio ≤ 10 MB dengan whitelist MIME; schema `strict()` + batas panjang field.
- Detail lengkap: [../GUARDRAILS.md](../GUARDRAILS.md).
