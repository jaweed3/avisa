# Project Manager Brief

Dokumen ini buat PM. Tugas lo bukan cuma catat meeting: kunci scope, pecah kerja, jaga deadline, potong fitur kalau waktu mepet, dan pastikan yang didemo benar-benar jalan.

## Produknya apa

Agent alokasi hasil tangkapan untuk TPI/koperasi nelayan di luar jaringan hub Aruna. Pelelang input batch sekali (suara/ketik), agent menghitung jam kesegaran, menyusun alokasi ke kapasitas mitra (resto, pasar, UMKM pengolah), pelelang approve harga dan jatah, agent mengirim penawaran, menangani nego dan mitra yang diam dengan redistribusi otomatis, grade B dialihkan ke pengolah sebelum nilainya nol, dan hari ditutup laporan kg terselamatkan, nilai, dan piutang.

Satu kalimat pembeda: Aruna memindahkan ikan, kita memutuskan ikan ini harus pergi ke mana dalam dua jam ke depan, dan mengeksekusinya.

## Scope terkunci

Dibangun: input batch suara/ketik + koreksi, jam kesegaran, alokasi kapasitas mitra, approval gate, penawaran ke mitra, nego, redistribusi, grade B rescue, catatan piutang, pembanding harga, laporan akhir hari.

Tidak dibangun: marketplace, pembayaran, logistik, cold chain, aplikasi nelayan, prediksi lokasi ikan, kredit. Kalau ada yang usul fitur di daftar ini, PM yang menolak.

## Pembagian kerja

### A: Agentic + AI tool calling, fitur AI end to end

- Parse input pelelang (suara/ketik) jadi batch terstruktur, dengan koreksi satu tap
- Tool catat batch dan hitung jendela kesegaran dari grade, kondisi es, waktu merapat
- Tool cocokkan kapasitas mitra dan susun alokasi grade A/B
- Tool susun harga penawaran + pembanding harga kemarin dan harga tengkulak
- Approval gate: tidak ada pesan terkirim dan stok terkunci sebelum pelelang approve
- Tool kirim penawaran, kunci stok, pantau konfirmasi mitra
- Nego: hitung ulang dampak harga/kg, di luar batas izin pelelang naik lagi ke approval gate
- Redistribusi: mitra diam/menolak, jatah ke mitra berikutnya; mutu turun, grade diturunkan ke pengolah
- Laporan akhir hari dari data alokasi
- Selesai kalau: satu skenario demo penuh jalan end to end tanpa campur tangan manual di tengah

### B: Full stack dev

- Skema data: batch, mitra dan kapasitasnya, alokasi, penawaran, nego, piutang
- Route API sesuai spec di api-collection/ (tools A jalan in-process, bukan lewat HTTP)
- Web UI pelelang: input, koreksi parse, rencana alokasi, approval gate
- Web UI mitra: terima penawaran, approve, tolak, nego
- Notifikasi penawaran dan pengingat batas waktu jawab
- Deploy live dan jaga tetap hidup sampai final
- Selesai kalau: UI dan route sesuai spec api-collection/ dan demo jalan di URL live, bukan localhost

### C: PM + QA + UI/UX + poster

- Kunci scope di dokumen ini, pecah jadi task dengan owner dan deadline
- Skenario demo satu saja, dikunci: 120 kg tongkol grade A + 45 kg cakalang grade B, satu mitra nego, satu mitra diam, redistribusi, semua teralokasi
- QA: uji flow demo tiap hari, catat bug dengan langkah reproduksi, verifikasi perbaikan
- UI/UX: alur pelelang dan mitra harus bisa dipakai orang yang baru lihat, tanpa penjelasan
- Poster, video demo, dan materi proposal
- Tabel pembanding kompetitor: Aruna, Laut Nusantara, e-PIT, tengkulak, dan celah kita
- Selesai kalau: demo bisa dijalankan orang lain dari skenario tertulis tanpa lo di sebelahnya

## Aturan main

- Satu skenario demo, tidak ada skenario kedua sebelum yang pertama mulus.
- Fitur baru hanya masuk kalau menggantikan fitur lain, bukan menambah.
- Voice adalah pintu masuk, bukan sumber kebenaran. Input ketik dan koreksi selalu ada.
- Angka fish loss jangan dikutip sebagai fakta keras. Sumbernya kisaran dan data resminya belum andal.
- WhatsApp hanya diklaim terkirim kalau benar-benar terkirim. Kalau simulasi, tulis simulasi.
- Tiap hari PM lapor tiga hal: selesai, berjalan, menunggu siapa.

## Urutan kerja

1. B: skema data dan API dasar. A: tool catat batch dan alokasi. C: skenario demo dan wireframe.
2. A: approval gate, penawaran, nego, redistribusi. B: UI pelelang dan mitra. C: QA flow pertama.
3. Integrasi end to end di URL live, uji skenario demo penuh.
4. Bekukan fitur. Sisa waktu hanya bugfix, poster, video, proposal.
