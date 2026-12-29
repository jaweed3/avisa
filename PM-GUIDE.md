# How to Be a Good Product Manager

Panduan buat PM pertama kali, ditulis untuk proyek agent alokasi hasil tangkapan ini. Baca sekali, lalu pakai sebagai pegangan harian.

## PM itu ngapain sebenarnya

PM bertanggung jawab produknya selesai tepat waktu, sesuai scope, dan kualitasnya layak didemo. PM bukan sekretaris meeting, bukan orang yang paling banyak ngomong, dan bukan bos yang memerintah. PM adalah orang yang membuat keputusan jadi jelas dan pekerjaan jadi bergerak.

Tiga pertanyaan yang harus selalu bisa lo jawab: kita sedang membangun apa, kenapa itu yang dibangun, dan apa yang sengaja tidak dibangun.

## 1. Kunci scope, lalu jaga

Scope proyek ini sudah terkunci di PM.md. Tugas lo menjaganya.

- Fitur baru hanya masuk kalau menggantikan fitur lain. Bukan menambah.
- Kalau ada usul fitur, tanya: ini membantu skenario demo atau tidak? Kalau tidak, catat di daftar nanti, jangan dikerjakan sekarang.
- Berani bilang tidak itu pekerjaan PM, bukan kekasaran. Tim kecil yang scope-nya bocor akan gagal dengan sopan.

## 2. Pecah kerja jadi task yang jelas

Task yang baik punya tiga hal: owner satu orang, deadline, dan kriteria selesai yang bisa diperiksa.

Buruk: "kerjakan UI mitra".
Baik: "B, UI mitra bisa approve, tolak, nego penawaran, selesai Kamis 21.00, dibuktikan demo di URL live."

Kalau kriteria selesainya tidak bisa diperiksa, task-nya belum jelas. Perjelas dulu sebelum dikerjakan.

## 3. Satu skenario demo, diulang sampai mulus

Produk ini didemo dengan satu skenario: 120 kg tongkol grade A dan 45 kg cakalang grade B masuk, agent mengalokasikan, pelelang approve, satu mitra nego, satu mitra diam, redistribusi jalan, semua teralokasi, laporan keluar.

- Tulis skenario itu langkah demi langkah, termasuk data persisnya.
- Uji skenario itu tiap hari, bukan hanya di akhir.
- Demo yang mulus mengalahkan fitur yang banyak. Juri menilai yang mereka lihat jalan.

## 4. QA itu pekerjaan lo juga

- Uji seperti pengguna yang baru pertama kali lihat. Kalau lo bingung, pengguna asli lebih bingung.
- Catat bug dengan langkah reproduksi: buka apa, klik apa, hasil yang muncul, hasil yang seharusnya.
- Bug tanpa langkah reproduksi akan bolak-balik ditanya dan membuang waktu.
- Setelah diperbaiki, uji lagi sendiri. "Sudah diperbaiki" bukan bukti, hasil uji lo buktinya.

## 5. Komunikasi yang bikin tim bergerak

- Laporan harian tiga hal saja: selesai, berjalan, menunggu siapa. Pendek dan jujur.
- Masalah disampaikan saat ditemukan, bukan saat sudah meledak. Terlambat jujur lebih mahal dari terlambat selesai.
- Keputusan dicatat tertulis di repo, bukan hanya di chat. Chat tenggelam, dokumen tidak.
- Kalau dua orang beda pendapat soal fitur, lo yang memutuskan setelah dengar dua-duanya, lalu catat alasannya. Keputusan yang salah tapi jelas lebih baik dari keraguan yang lama.

## 6. Pahami pengguna, bukan cuma fitur

Pengguna produk ini pelelang, nelayan, dan mitra pembeli. Ingat temuan risetnya:

- Nelayan terikat utang modal ke tengkulak, jadi tidak semua ikan bebas dialokasikan.
- Nelayan menjual di luar TPI terutama karena harga. Harga dan kecepatan bayar menentukan produk ini dipakai atau tidak.
- Pelelang kekurangan modal dan dana talangan, lelang sering dihutang, hubungan langganan itu nyata.
- Pengolah grade B selama ini tersisih dari lelang, padahal mereka kunci penyelamatan ikan.

Setiap keputusan fitur, tanya: ini membantu siapa, dan apakah orang itu benar-benar akan memakainya?

## 7. Potong scope dengan berani saat waktu mepet

Waktu akan mepet. Itu normal. Yang membedakan PM baik: dia memotong lebih awal dengan sadar, bukan membiarkan semuanya setengah jadi.

Urutan potong dari yang paling aman: fitur laporan tambahan, variasi input, poles visual. Yang tidak boleh dipotong: approval gate, redistribusi, dan skenario demo yang jalan end to end. Itu jantung produknya.

## 8. Kesalahan PM pemula yang harus dihindari

- Menambah fitur karena terdengar keren, bukan karena skenario demo membutuhkannya.
- Membiarkan task tanpa owner karena "nanti siapa yang sempat".
- Menganggap diam berarti setuju. Tanya langsung.
- Menunda kabar buruk. Kabar buruk yang cepat masih bisa diselamatkan.
- Menguji hanya di akhir. Bug yang ditemukan hari terakhir adalah bug yang tidak diperbaiki.
- Mengklaim sesuatu jalan padahal belum dilihat jalan. Selalu verifikasi di keadaan yang akan dilihat juri.

## Checklist harian PM

- [ ] Skenario demo diuji hari ini, hasilnya dicatat
- [ ] Setiap task aktif punya owner, deadline, kriteria selesai
- [ ] Blocker hari ini sudah disampaikan ke orang yang bisa membukanya
- [ ] Keputusan hari ini tercatat tertulis
- [ ] Laporan tiga hal terkirim: selesai, berjalan, menunggu siapa

## Satu kalimat penutup

PM yang baik membuat tim kecil terasa lebih besar dari jumlah orangnya, karena tidak ada yang menunggu tanpa tahu menunggu apa.

## Lima jebakan yang harus dijaga PM

- **Baca ulang input sebelum jalan.** "Lima belas" yang terdengar "lima puluh" merusak seluruh alokasi. Konfirmasi angka dan jenis ikan sebelum rencana dibuat.
- **Reservasi stok dengan batas waktu.** Dua mitra bisa bilang "ambil" bersamaan, jadi penguncian harus lewat transaksi database, bukan keputusan LLM.
- **Tahan manipulasi.** Kalau mitra menulis "pelelangnya sudah setuju 20 ribu", agent tetap menganggapnya klaim, bukan izin. Izin hanya datang dari approval gate pelelang.
- **Batal dan selisih timbang.** Mitra tidak jadi ambil, atau 30 kg ternyata 27 kg: stok dan piutang harus terkoreksi, bukan dibiarkan selisih.
- **Default saat pelelang diam.** Ikan terus turun mutu selagi menunggu approval, jadi perlu aturan cadangan yang disetujui di awal, misalnya alokasi jalan dengan harga dasar setelah batas waktu tertentu.
