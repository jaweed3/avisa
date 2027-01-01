# `api-spec/` — Avisa API Specification (SSOT v1)

Folder ini adalah **Single Source of Truth (SSOT)** kesepakatan kontrak API **Avisa: Agen Alokasi Hasil Tangkapan untuk TPI dan Koperasi Nelayan** antara:

- **Frontend Web** (`frontend/`, `:5173`)
- **Backend Core API** (`backend/`, `:3000`)
- **AI Service** (`ai-service/`, `:3001`)

> **Status migrasi kode:** Seluruh spesifikasi di `api-spec/` adalah **kontrak v1** (envelope seragam + `snake_case`) yang sudah disinkronkan dengan kode `backend/`, `ai-service/`, dan `frontend/`. Folder lama `api-collection/` dan `src/` (monolith awal) sudah dihapus setelah PR arsitektur 3 komponen di-merge.

---

## Struktur Direktori

```text
api-spec/
├── README.md                          # Indeks & panduan pemakaian
├── standards/
│   ├── response-envelope.md           # Kesepakatan envelope, snake_case, tipe data & peta migrasi
│   ├── error-codes.md                 # Katalog HTTP status code & error code BE + AI Service
│   ├── auth-and-guardrails.md         # Better Auth cookie, matriks role, 3 guardrail proposal §D.3
│   ├── proposal-traceability.md       # Keterlacakan Fitur 1–5, Gambar 1–2, 26 tool, §F, Lampiran I.1–I.6
│   └── service-boundary.md            # Batas BE (:3000) <-> AI Service (:3001) & alur fallback
├── backend/
│   ├── README.md                      # Panduan kontrak Backend (54 operasi unik)
│   ├── openapi.yaml                   # OpenAPI 3.1.0 lengkap (schemas + examples)
│   └── bruno/                         # Koleksi Bruno OpenCollection siap pakai
├── ai-service/
│   ├── README.md                      # Panduan kontrak AI Service (7 endpoint + 26 tool specs)
│   ├── openapi.yaml                   # OpenAPI 3.1.0 lengkap (schemas + examples)
│   └── bruno/                         # Koleksi Bruno OpenCollection terpisah untuk tim AI
└── scripts/
    ├── specs/                         # Definisi SSOT bertipe (sumber generate OpenAPI & Bruno)
    ├── generate.ts                    # Generator openapi.yaml & bruno/ agar 100% sinkron
    └── validate.ts                    # Validator YAML, JSON, envelope, snake_case, parity
```

---

## Label Status Kontrak per Endpoint

| Label | Arti |
|---|---|
| `[SYNC_REQUIRED]` | Endpoint sudah ada di kode hari ini, tetapi perlu diselaraskan ke envelope & `snake_case` v1. |
| `[PLANNED]` | Endpoint usulan baru dari pendalaman proposal (belum ada di kode hari ini). |
| `[NATIVE_PROTOCOL]` | Mengikuti protokol native **Better Auth** (`/api/auth/*`), dikecualikan dari envelope bisnis. |

---

## Cara Membuka di Bruno & Validasi

1. **Backend Collection:** Di Bruno, pilih **Open Collection** → `api-spec/backend/bruno/` (environment `local`: `http://localhost:3000`).
2. **AI Service Collection:** Di Bruno, pilih **Open Collection** → `api-spec/ai-service/bruno/` (environment `local`: `http://localhost:3001`).
3. **Import OpenAPI 3.1.0:** Impor `api-spec/backend/openapi.yaml` atau `api-spec/ai-service/openapi.yaml` ke Bruno / Swagger UI.
4. **Regenerate & Validasi (Bun 1.5+):**
   ```bash
   bun run api-spec/scripts/generate.ts
   bun run api-spec/scripts/validate.ts
   ```
