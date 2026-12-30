# AI Service API Specification (`http://localhost:3001`)

Kontrak **6 endpoint** untuk layanan terpisah **Avisa AI Service** (`ai-service/`, tanpa akses langsung ke MySQL/Drizzle).

- **OpenAPI 3.1.0:** [`openapi.yaml`](./openapi.yaml)
- **Bruno OpenCollection:** [`bruno/`](./bruno/) (environment `local` → `http://localhost:3001`)
- **Batas Service:** [`../standards/service-boundary.md`](../standards/service-boundary.md)

## Autentikasi Internal

Jika `AI_SERVICE_KEY` diisi pada env kedua layanan, seluruh endpoint selain `GET /health` wajib mengirim header:

```http
x-internal-key: <AI_SERVICE_KEY>
```

## Ringkasan Kelompok Endpoint

1. `01-health` — status `ai-service`, ketersediaan `LLM_API_KEY`, dan nama model aktif.
2. `02-intake` — ekstraksi teks & transkripsi audio Groq Whisper (`source: "llm" | "fallback"`).
3. `03-reply` — ekstraksi balasan bebas mitra WhatsApp dengan guardrail anti-klaim izin pelelang & validasi kewajaran harga.
4. `04-agent` — katalog 14 spesifikasi tool & orkestrasi loop agen.
