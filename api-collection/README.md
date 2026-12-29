# Avisa API

Spec API paling sederhana yang cukup buat skenario demo. Buka folder ini di Bruno, environment `local`, lalu jalanin request berurutan dari 01 sampai 12: itu persis alur demo, dari intake batch sampai laporan dan trace agent.

Aturan umum:

- Semua respons JSON. Error: `{error: "pesan"}` dengan status 4xx yang masuk akal.
- Auth pakai Better Auth (belum terpasang, bagian peran B): nanti login lewat request 00 dan cookie session disimpan Bruno untuk request berikutnya. Sampai auth masuk, role demo dibaca dari header `x-role: pelelang|mitra` dan `x-actor-id: <partnerId>`, jadi request 00 memang belum jalan.
- ID dari respons sebelumnya ditempel manual ke variabel environment (`batchId`, `allocationId`, `offerId`, `dealId`).
- Endpoint baru hanya masuk kalau skenario demo membutuhkannya. Spec ini kontrak antara peran A (agent dan domain) dan peran B (route dan UI), lihat `../ARCHITECTURE.md`.
