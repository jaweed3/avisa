# Project Plan Avisa

Target: submit Tech League GDGoC IPB sebelum karya terkunci **Rabu 6 Januari 2027, 23.59 WIB**.
Finalis diumumkan 11 Januari,
final daring 17 Januari.

Dokumen pegangan: `AGENT.md` scope fitur terkunci, `ARCHITECTURE.md` arsitektur 3 komponen (backend/ai-service/frontend), struktur, dan aturan dependensi, `api-spec/` spec API v1 (SSOT). Pembagian peran A/B/C ada di bagian bawah dokumen ini.

## Skenario demo, satu-satunya

120 kg tongkol grade A dan 45 kg cakalang grade B masuk.
Pelelang input sekali, koreksi parse, agent susun alokasi
dan kirim secara independen ke mitra2, pelelang approve,
penawaran terkirim, satu mitra nego dan dijawab agent dalam batas izin,
satu mitra diam sampai kedaluwarsa lalu jatahnya dialihkan,
grade B masuk pengolah, semua batch teralokasi, hari ditutup laporan.

Video demo 90 detik sampai 3 menit, satu take, menunjukkan tool calling dan approval gate.

Tidak ada skenario kedua sebelum yang ini mulus.

#define A = wedjaw
#define B = farrel
#define C = si PM (padang mahsyar)

### inti kerjaan :
- A = Agent + AI end to end features + Bantuin B.
- B = Full Stack Dev
- C = PM + QA, visual design poster, proposal, video, branding.

## Jadwal

### Rabu 30 Desember: fondasi

- A : domain allocation dan freshness plus test-nya, tanpa LLM, define use case + edge case scenario.
- B : skeleton monolith, schema mysql tabel, seed mitra dan kapasitas, route health dan partners jalan.
- C : storyboard video dan draft poster => kirim ke grup untuk loop verify + fix revision (png draft + referensi design).
- Selesai kalau: repo bisa di-clone dan dijalankan semua anggota, test domain hijau.

### Kamis 31 Desember: intake sampai approval

- A: garap fitur parse intake dan baca ulang, alokasi dengan harga dan pembanding,
log tools tercatat di trace, intinya fokus engine dalam bot, blom ke whatsapp.
- B: board pelelang, kartu koreksi parse, halaman rencana alokasi dengan edit inline dan tombol approve.
- C: QA alur intake, catat bug dengan langkah reproduksi.
- Selesai kalau: input teks sampai rencana ter-approve jalan end to end di localhost.

### Jumat 1 Januari: penawaran dan lock deal

- A: kirim penawaran setelah approval, reservasi stok transaksi database, respons mitra accept,
reject, nego dalam batas izin, define field proses untuk di baileys (fase 1).
- B: board penawaran live dengan countdown, halaman mitra mobile-first terima, tolak, nego.
- C: uji dua mitra accept bersamaan, stok tidak boleh dobel.
- Selesai kalau: satu deal terkunci dari halaman mitra dan piutangnya tercatat.

### Sabtu 2 Januari: adapt dan demo pertama

- A: poller kedaluwarsa dan redistribusi, penurunan grade ke pengolah,
nego di luar batas naik ke approval gate, fase implementasi ke baileys (implement and patch, phase 2).
- B: panel trace agent, status board sinkron pelelang dan mitra.
- C: jalankan skenario demo penuh pertama kali, catat semua yang macet.
- Selesai kalau: skenario demo jalan penuh walau masih kasar.

### Minggu 3 Januari: tutup loop dan deploy

- A: settle selisih timbang dan batal, laporan akhir hari, integrasi whatsapp baileys (phase full testing)
- B: deploy live di domain final dan jaga tetap hidup sampai 19 Januari 2027 sesuai rule, seed data demo sintetis rapi, polish UI sesuai style web yang sudah ada.
- C: draft proposal Avisa memakai struktur dan format proposal SigapBalita (cover panitia, A-I, nama file SoftDev_Nama Tim_Nama Ketua_Proposal), tabel pembanding Aruna, Laut Nusantara, e-PIT, tengkulak, deklarasi penggunaan AI dan bagian mana yang baru dibangun selama kompetisi.
- Selesai kalau: demo jalan di URL live, bukan localhost.

### Senin 4 Januari: freeze dan berkas

- Pendaftaran tim beres hari ini, tidak boleh lewat.
- Freeze fitur 23.59. Setelah ini hanya bugfix.
- C: poster 4:5 1080x1350 final, proposal final, surat orisinalitas template panitia.
- Repo dibuka publik setelah scan secret dan credential, sesuai rule submission.
- A dan B: QA skenario demo di URL live, perbaiki yang menghalangi demo saja.

### Selasa 5 Januari: video dan submit awal

- Rekam video demo satu take, ulangi sampai bersih.
- Cek ulang semua berkas lawan guidebook: proposal, poster, surat, repo publik, URL live, video.
- Submit hari ini kalau semua siap. Jangan tunggu hari terakhir.

### Rabu 6 Januari: buffer

- Hanya perbaikan darurat dan konfirmasi submission diterima.
- Karya terkunci 23.59 WIB.

## Urutan potong kalau telat

Potong dari atas, jangan potong approval gate, lock deal, dan redistribusi karena itu inti agentic-nya.

1. Voice input, cukup ketik.
2. WhatsApp, cukup web mitra.
3. Laporan akhir hari dibuat sesederhana mungkin.
4. Pembanding harga tengkulak jadi angka seed statis.
5. Polish UI di luar board dan halaman mitra.

## Risiko

- **LLM mati atau kuota habis saat demo.** Mitigasi: fallback deterministik untuk parse dan nego, demo tetap jalan.
- **Scope creep.** Mitigasi: fitur baru hanya masuk kalau menggantikan fitur lain, PM yang menolak.
- **Tim belum sinkron.** Mitigasi: keputusan di atas dikunci 30 Desember, laporan harian tiga hal: selesai, berjalan, menunggu siapa.
- **Klaim melebihi bukti.** Mitigasi: WhatsApp simulasi ditulis simulasi, angka fish loss tidak dikutip sebagai fakta keras, tidak ada klaim validasi lapangan.
- **Deploy mepet.** Mitigasi: live sejak 3 Januari, submit 5 Januari, 6 Januari hanya buffer.

## Aturan main

- Satu skenario demo, scope `AGENT.md` adalah kontrak.
- Board web adalah produknya, chat hanya pintu intake. Kalau web-nya tidak menunjukkan state, approval gate, dan trace, ini akan terlihat seperti GPT wrapper.
- Tiap hari PM lapor: selesai, berjalan, menunggu siapa.
