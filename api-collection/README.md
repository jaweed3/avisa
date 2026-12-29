# Avisa API

Spec API paling sederhana yang cukup buat skenario demo. Buka folder ini di Bruno, environment `local`, lalu jalanin request berurutan dari 01 sampai 12: itu persis alur demo, dari intake batch sampai laporan dan trace agent.

Aturan umum:

- Semua respons JSON. Error: `{error: "pesan"}` dengan status 4xx yang masuk akal.
- Belum ada auth di spec ini. Demo satu pelelang, mitra dikenali dari `partnerId`. Auth ditambah hanya kalau memang dibutuhkan, bukan karena kebiasaan.
- ID dari respons sebelumnya ditempel manual ke variabel environment (`batchId`, `allocationId`, `offerId`, `dealId`).
- Endpoint baru hanya masuk kalau skenario demo membutuhkannya. Spec ini kontrak antara peran A (agent dan domain) dan peran B (route dan UI), lihat `../ARCHITECTURE.md`.
