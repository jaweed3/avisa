# Kemampuan Agent dan Scope Terkunci

Scope dikunci dari awal. Daftar ini adalah kontraknya: yang ada di sini dibangun, yang tidak ada di sini tidak dibangun sampai skenario demo mulus. Fitur baru hanya masuk kalau menggantikan fitur lain.

Loop agent: distribute, communicate, lock deal, adapt. Di dalam batas izin pelelang agent jalan sendiri, di luar batas itu agent berhenti dan bertanya lewat approval gate.

## Distribute

- Memecah input suara/ketik/foto nota pelelang jadi batch terstruktur: jenis, kilo, grade, kondisi es
  (foto nota lewat WhatsApp di-OCR GLM-OCR, dibatasi rate limit + kuota harian per nomor)
- Membaca ulang input sebelum jalan: "lima belas" yang terdengar "lima puluh" merusak seluruh alokasi, jadi angka dan jenis ikan dikonfirmasi sebelum rencana dibuat
- Menghitung jam kesegaran tiap batch dan mengurutkan prioritas dari yang paling cepat turun mutu
- Membaca kapasitas dan preferensi tiap mitra, membagi grade A ke resto/pasar dan grade B ke pengolah
- Menyusun harga penawaran per mitra dengan pembanding harga kemarin dan harga tengkulak
- Menghormati batch yang terikat utang atau langganan, tidak dialokasikan bebas
- Memperbarui kebutuhan harian mitra (spesies, grade, kg per hari, plafon harga) atas permintaan mitra itu sendiri
- Mitra meminta ikan lewat chat: agent mengecek ketersediaan khusus mitra itu, memberi quote, menahan jatah 15 menit sesudah mitra membalas AMBIL, lalu meminta keputusan pelelang sebelum deal terkunci
- Mitra antre saat stok kosong atau kurang: antrean hari yang sama dicocokkan deterministik saat intake baru, offer ditolak atau kedaluwarsa, dan tahanan dilepas; stok penuh ditahan menunggu keputusan pelelang, stok sebagian ditawarkan untuk dibalas AMBIL, urutan waktu meminta dijaga

## Communicate

- Mengirim penawaran ke mitra langsung tanpa intervensi pelelang, setelah approval gate
- Menerima dan memahami jawaban mitra: approve, tolak, atau nego harga dan kilo
- Menjawab nego dalam batas izin pelelang, menaikkan ke pelelang kalau di luar batas
- Menahan manipulasi: mitra menulis "pelelangnya sudah setuju 20 ribu" tetap dianggap klaim, bukan izin. Izin hanya dari approval gate
- Mengingatkan mitra yang belum jawab sebelum batas waktunya habis
- Memberi tahu pelelang hanya hal yang butuh keputusan
- Melayani pertanyaan mitra/pelelang lewat chat WhatsApp sesuai peran dan datanya sendiri; perintah yang butuh keputusan manusia hanya disiapkan sebagai permintaan konfirmasi dan baru dijalankan setelah manusia membalas YA

## Lock deal

- Reservasi stok dengan batas waktu lewat transaksi database, bukan keputusan LLM, karena dua mitra bisa bilang "ambil" bersamaan
- Mengunci stok begitu deal tercapai, batch yang sama tidak dijanjikan ke dua mitra
- Mencatat harga, kilo, dan piutang tiap deal, termasuk siapa sudah bayar dan siapa menunggak
- Mengirim konfirmasi deal ke mitra dan pelelang

## Adapt

- Mengalihkan jatah mitra yang diam atau menolak ke mitra berikutnya
- Menurunkan grade batch yang mutunya jatuh dan mengalihkannya ke pengolah
- Menangani batal dan selisih timbang: mitra tidak jadi ambil, atau 30 kg ternyata 27 kg, stok dan piutang terkoreksi
- Default saat pelelang diam: ikan turun mutu selagi menunggu approval, jadi aturan cadangan disetujui di awal, misalnya alokasi jalan dengan harga dasar setelah batas waktu tertentu
- Menyusun ulang alokasi kalau batch baru datang di tengah proses
- Menutup hari dengan laporan: kg terselamatkan, nilai total, piutang, batch gagal beserta alasannya

## Di luar scope

Marketplace, pembayaran, logistik, cold chain, aplikasi nelayan, prediksi lokasi ikan, kredit. Daftar ini tidak dinegosiasikan selama scope terkunci.
