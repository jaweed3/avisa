# Standar Response Envelope, `snake_case`, & Tipe Data (Avisa API v1)

Seluruh endpoint bisnis **Backend (`/api/*`)** dan **AI Service (`/*`)** wajib memakai format JSON **`snake_case`** dan membungkus payload dalam struktur envelope seragam.

Satu-satunya pengecualian protokol adalah endpoint autentikasi **Better Auth** di bawah **`/api/auth/*`** yang tetap memakai JSON native Better Auth (`{ token, user }`, `{ session, user }`, atau `null`, error `{ code, message }`, cookie `HttpOnly` via `Set-Cookie`).

---

## 1. Format Response Sukses (`200 OK` / `201 Created`)

```json
{
  "success": true,
  "message": "Daftar mitra berhasil dimuat.",
  "data": {}
}
```

- Untuk daftar/list tanpa paginasi, `data` berisi array atau object terstruktur (mis. `{ "items": [...] }`) secara konsisten sesuai definisi endpoint — tidak boleh mencampur array mentah pada satu query param dan object pada query param lain (perbaikan inkonsistensi lama pada `GET /api/agent/trace`).
- `message`: kalimat Bahasa Indonesia singkat, ramah pengguna, jelas.

---

## 2. Format Response Error (`4xx` / `5xx`)

```json
{
  "success": false,
  "message": "Validasi gagal pada input yang dikirim.",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "batches[0].kg",
      "message": "Berat batch harus lebih dari 0."
    }
  ]
}
```

- `success`: selalu `false`.
- `message`: pesan Bahasa Indonesia yang aman ditampilkan ke pengguna (tanpa stack trace / rahasia server).
- `code`: kode error mesin `UPPER_SNAKE_CASE` sesuai [error-codes.md](./error-codes.md).
- `errors`: opsional; wajib diisi untuk `400 VALIDATION_ERROR` bila ada detail per field.

---

## 3. Standar Tipe Data & Enum

| Domain | Format Baku | Contoh Valid | Tidak Valid |
|---|---|---|---|
| **ID entitas** | UUID v4 string (kecuali seed mitra: `partner-<slug>`) | `"687f9fb6-7442-4401-9d30-14cd4def3768"` | `1`, `2` |
| **Timestamp** | ISO-8601 UTC (`Z`), batas hari operasional `Asia/Jakarta` (WIB) | `"2026-12-30T07:35:29.000Z"` | `"30/12/2026"` |
| **Harga & uang** | Integer Rupiah penuh (tanpa titik/desimal/singkatan) | `32000`, `2106000` | `32`, `"Rp32.000"` |
| **Berat (`kg`)** | Angka float/number dalam kilogram (`> 0`, kecuali `actual_kg >= 0`) | `120`, `117.5`, `0` | `"120 kg"` |
| **Grade** | `"A" \| "B"` (mitra bisa melayani array `["A", "B"]`) | `"A"` | `"a"`, `"AB"` (pada batch) |
| **Kondisi es** | `"aman" \| "menipis" \| "habis"` | `"menipis"` | `"cukup"` |
| **Jenis mitra** | `"resto" \| "pasar" \| "pengolah" \| "umkm"` | `"pengolah"` | `"restoran"` |
| **Role user** | `"pelelang" \| "mitra"` | `"pelelang"` | `"admin"` |
| **Status batch** | `"draft" \| "confirmed" \| "allocated" \| "expired"` | `"confirmed"` | `"pending"` |
| **Status alokasi** | `"draft" \| "approved" \| "done"` | `"approved"` | `"sent"` |
| **Status offer** | `"sent" \| "accepted" \| "rejected" \| "negotiating" \| "expired"` | `"negotiating"` | `"open"` |
| **Status deal** | `"locked" \| "settled" \| "cancelled"` | `"settled"` | `"paid"` |
| **Aksi offer** | `"accept" \| "reject" \| "negotiate"` | `"negotiate"` | `"approve"` |
| **Sumber parse AI** | `"llm" \| "fallback"` | `"fallback"` | `"regex"` |
| **Urgensi kesegaran** | `"kritis" \| "segera" \| "aman"` | `"kritis"` | `"tinggi"` |
| **Kode pendek offer** | 6 karakter awal ID offer (di pesan WA ditulis `#xxxxxx`) | `"#a3f9c1"` | `"123"` |

---

## 4. Peta Migrasi `camelCase` (Kode Sekarang) → `snake_case` (Kontrak v1)

| Kode Saat Ini | Kontrak Target v1 (`snake_case`) |
|---|---|
| `partnerId` | `partner_id` |
| `capacityKg`, `capacityFreeKg` | `capacity_kg`, `capacity_free_kg` |
| `basePrice`, `yesterdayPrice`, `tengkulakPrice` | `base_price`, `yesterday_price`, `tengkulak_price` |
| `maxPricePerKg`, `askPricePerKg`, `pricePerKg` | `max_price_per_kg`, `ask_price_per_kg`, `price_per_kg` |
| `kgPerDay`, `remainingDemandKg` | `kg_per_day`, `remaining_demand_kg` |
| `allocatedKg`, `remainingKg`, `actualKg` | `allocated_kg`, `remaining_kg`, `actual_kg` |
| `landedAt`, `createdAt`, `approvedAt`, `deadlineAt`, `finishedAt` | `landed_at`, `created_at`, `approved_at`, `deadline_at`, `finished_at` |
| `batchId`, `batchIds`, `allocationId`, `offerId`, `runId` | `batch_id`, `batch_ids`, `allocation_id`, `offer_id`, `run_id` |
| `negotiatedPricePerKg`, `negotiatedKg` | `negotiated_price_per_kg`, `negotiated_kg` |
| `approvedByPelelang` | `approved_by_pelelang` |
| `paidAmount`, `outstandingReceivable` | `paid_amount`, `outstanding_receivable` |
| `totalKg`, `dealtKg`, `unallocatedKg`, `totalValue` | `total_kg`, `dealt_kg`, `unallocated_kg`, `total_value` |
| `expiredOffers`, `rejectedOffers` | `expired_offers`, `rejected_offers` |
| `aiService` | `ai_service` |
| `referencePricePerKg` | `reference_price_per_kg` |
| `partnerName`, `batchKg` | `partner_name`, `batch_kg` |
| `actorId` | `actor_id` |
