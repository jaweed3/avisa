# Avisa dari Pain Point Pengguna

Status: disetujui Fatih 1 Januari 2027. Prioritas 1, permintaan ikan mitra
sampai deal terkunci, prioritas 2, antrean tunggu mitra yang dicarikan,
prioritas 3, selamatkan sisa ikan sebelum nilainya jatuh lewat trigger batch
kritis, prioritas 4, kejar jawaban dan keputusan yang menggantung, dan
prioritas 5, tutup loop timbang, batal, dan utang tanpa sungkan,
diimplementasikan. Extend berikutnya belum dibangun.

Prinsipnya sederhana: Avisa bukan chatbot yang bisa menjawab pertanyaan.
Avisa berguna kalau satu chat pendek berubah menjadi pekerjaan yang beres,
tanpa menghilangkan keputusan manusia yang memang harus dipegang manusia.

Ukuran setiap use case di dokumen ini:

1. Sakitnya terasa oleh siapa, pada momen apa.
2. Hari ini mereka mengakalinya bagaimana.
3. Agent melakukan apa, bukan hanya menjawab apa.
4. Keputusan apa yang tetap di tangan manusia.
5. Kenapa hasilnya lebih baik daripada chat langsung ke LPI.
6. Bukti berhasilnya terlihat dari angka atau keadaan apa.

## Peta sakitnya dalam satu hari di TPI

### Sebelum ikan turun

Mitra tidak tahu hari ini dapat ikan apa, berapa kilo, dan harga berapa.
Resto harus menyusun menu dan belanja, pedagang pasar harus menyiapkan modal
dan lapak, pengolah harus menyiapkan tenaga dan bahan. Kalau kepastian datang
terlambat, mereka membeli ke tengkulak atau pasar lain lebih dulu.

LPI juga tidak tahu kebutuhan nyata hari ini. Ia menelepon mitra satu per satu,
mengandalkan ingatan, atau menunggu siapa yang datang. Kebutuhan yang tidak
tercatat tidak ikut dipertimbangkan saat ikan dibagi.

### Ikan baru turun

Waktu berjalan melawan mutu. LPI harus mencatat jenis, kilo, grade, dan es,
mengingat siapa butuh apa, siapa masih punya utang, siapa kapasitasnya penuh,
lalu menelepon atau mengabari mitra satu per satu. Satu angka salah dengar,
misalnya lima belas menjadi lima puluh, merusak seluruh pembagian.

Mitra yang paling cepat membalas atau paling dekat dengan LPI bisa mendapat
jatah lebih dulu, bukan yang paling membutuhkan atau paling sanggup membayar.
Mitra lain tidak tahu apakah masih ada sisa atau harus mencari ke tempat lain.

### Penjualan berjalan

Mitra diam belum tentu menolak. Ia bisa sedang di jalan, melayani pembeli,
atau menunggu keputusan pemilik. Selama menunggu, ikan turun mutu dan mitra
lain kehilangan kesempatan.

Nego juga menggantung. Mitra menunggu jawaban harga, LPI sedang mengurus
ikan lain, dan tidak ada yang tahu keputusan itu sudah sampai mana. Klaim
"kata pelelang sudah setuju" bisa dipakai untuk menekan harga.

### Pengambilan dan penimbangan

Kilo yang disepakati belum tentu kilo yang ditimbang. Ikan bisa susut,
es mencair, atau mitra berubah pikiran setelah melihat barang. Kalau selisih
tidak dicatat rapi, piutang salah dan kepercayaan rusak.

Mitra juga butuh kepastian kapan mengambil dan siapa yang mengabari kalau
jatahnya berubah. LPI butuh tahu stok mana yang benar-benar sudah terikat,
bukan hanya dijanjikan lewat chat.

### Pembayaran dan tutup hari

Utang dicatat di buku atau ingatan. Mitra lupa jumlahnya, LPI sungkan
menagih, dan pembayaran sebagian mudah tertukar dengan deal lain. Di akhir
hari tidak jelas ikan mana yang terselamatkan, mana yang gagal terjual,
dan kenapa.

Besoknya pola yang sama berulang karena kebutuhan, harga, dan keandalan mitra
tidak terbawa sebagai ingatan kerja.

## Use case yang sudah ada

Ini fondasi Avisa sekarang dan tidak perlu dijual ulang sebagai fitur baru:

- LPI mencatat tangkapan lewat chat atau suara, agent membaca ulang sebelum
  menyimpan.
- Agent menyusun rencana alokasi menurut grade, kapasitas, kebutuhan, harga,
  dan kesegaran. Penawaran hanya terkirim sesudah LPI menyetujui.
- Mitra menerima, menolak, atau nego dengan bahasa sehari-hari, termasuk
  ejaan lama dan typo harga.
- Nego dalam batas dijawab agent, nego di luar batas naik ke LPI. Klaim izin
  dari mitra tidak dianggap izin.
- Mitra diam atau menolak, jatah dialihkan ke mitra berikutnya.
- Deal terkunci mencatat kilo, harga, subtotal, dan piutang.
- Laporan akhir hari menyebut hasil dan batch yang gagal.

Kelemahannya: alur sekarang terutama dimulai LPI. Mitra masih lebih banyak
menunggu ditawari daripada bisa meminta dan dibantu sampai beres.

## Extend yang paling berguna

### 1. Mitra meminta ikan, agent mencarikan dan menahan jatah

Sakitnya: mitra butuh kepastian sekarang, bukan jawaban "ada" yang belum
tentu masih ada lima menit lagi. LPI yang ditanya manual harus mengecek
stok, mengingat jatah yang sudah dijanjikan, lalu membalas satu per satu.

Contoh chat mitra:

> Mas, tongkol 30 kilo ada gak? Grade A kalau bisa.

Agent melakukan:

- Mengecek batch yang belum terikat, grade, sisa kesegaran, kapasitas mitra,
  kebutuhan tercatat, dan piutang mitra itu.
- Menjawab dengan pilihan yang bisa langsung diambil, bukan sekadar ada:
  kilo, harga untuk mitra itu, subtotal, dan batas waktu menahan.
- Bila mitra membalas AMBIL, stok ditahan sementara dalam transaksi database
  supaya tidak dijanjikan ke dua mitra.
- Mengirim satu permintaan keputusan ke LPI. LPI membalas YA atau TIDAK.
- Bila disetujui, deal terkunci, piutang tercatat, mitra dan LPI masing-masing
  menerima satu konfirmasi. Bila ditolak, tahanannya dilepas dan mitra
  dikabari dengan sopan.
- Bila harga yang diminta mitra di bawah batas, alurnya masuk keputusan nego
  LPI yang sudah ada, bukan diterima diam-diam.

Keputusan manusia: LPI menyetujui atau menolak permintaan dan harga di luar
batas. Mitra memutuskan mengambil atau tidak.

Kenapa lebih baik daripada chat ke LPI: agent tahu seluruh stok yang belum
terikat dan jatah yang sedang ditahan, bisa menahan stok saat itu juga,
mengantar keputusan, lalu mencatat deal dan piutang. LPI cukup memutuskan.

Batas data: mitra hanya melihat ketersediaan dan harga untuk dirinya.
Total stok TPI, rencana alokasi, harga mitra lain, dan batas bawah pelelang
tidak ditampilkan.

Bukti berhasil: waktu dari chat mitra sampai jatah tertahan, persentase
permintaan yang menjadi deal, dan nol stok yang dijanjikan dobel.

Prioritas: pertama. Ini pembeda paling jelas dari chatbot biasa.

### 2. Antrean tunggu yang benar-benar dicarikan

Sakitnya: stok kosong atau kurang bukan akhir kebutuhan mitra. Hari ini mitra
harus bertanya lagi berkali-kali, dan yang paling rajin menelepon menang,
bukan yang meminta lebih dulu.

Contoh chat mitra:

> Tongkolnya kurang ya? Saya butuh 30 kilo, kabari kalau ada lagi.

Agent melakukan:

- Mencatat permintaan yang belum terpenuhi beserta spesies, grade, kilo,
  plafon harga, dan waktu meminta.
- Saat intake baru masuk, mitra lain menolak, atau penawaran kedaluwarsa,
  agent mencocokkan sisa stok ke antrean yang paling dulu dan masih cocok.
- Menahan jatah untuk mitra itu dalam jendela pendek, lalu mengabarinya.
  Bila tidak dijawab, jatah lanjut ke antrean berikutnya.
- Bila hanya sebagian yang tersedia, agent menawarkan pecahan nyata atau
  alternatif spesies dan grade, bukan memaksa mitra menebak.

Keputusan manusia: mitra menerima tawaran hasil antrean, LPI menyetujui
alokasi atau harga yang memang butuh persetujuannya.

Kenapa lebih baik daripada chat ke LPI: agent mengingat semua permintaan
yang belum beres dan bereaksi pada setiap perubahan stok, termasuk tengah
malam atau saat LPI sedang sibuk.

Bukti berhasil: permintaan yang terpenuhi tanpa mitra bertanya ulang,
waktu tunggu antrean, dan kilo yang terselamatkan dari redistribusi.

Prioritas: kedua, menyambung langsung use case permintaan mitra.

### 3. Selamatkan sisa ikan sebelum nilainya jatuh

Sakitnya: ikan yang tidak bergerak bukan sekadar stok, nilainya turun tiap
jam. LPI sering baru sadar ada sisa setelah grade turun atau pembeli pulang.

Agent melakukan:

- Memantau batch belum teralokasi yang sisa kesegarannya menipis.
- Menyusun pilihan penyelamatan dari data nyata: mitra yang kebutuhannya
  belum terpenuhi, pengolah untuk grade turun, pecahan kilo yang realistis,
  dan harga usulan.
- Mengirim ringkasan keputusan ke LPI, bukan laporan panjang. Misalnya sisa
  25 kg, dua pilihan mitra, dan akibat menunggu satu jam lagi.
- Sesudah LPI memilih, agent mengabari mitra, menahan stok, dan mencatat
  hasilnya.

Keputusan manusia: turun grade, potong harga di luar batas, dan memilih
pengolah tetap keputusan LPI.

Kenapa lebih baik daripada chat ke LPI: agent yang menyadari masalah sebelum
diminta, lengkap dengan pilihan yang siap dieksekusi.

Bukti berhasil: kilo terselamatkan sebelum grade turun, nilai yang tidak
hilang, dan batch gagal yang alasannya jelas.

Prioritas: ketiga. Ini inisiatif agent yang paling terasa nilainya.

Status implementasi 1 Januari 2027: trigger deterministik di scheduler dengan
ambang sisa segar 60 menit, cooldown 30 menit per batch, batas 20 alert per
hari, kill switch `AGENT_INITIATIVE=0`. Alert tidak menahan stok. LPI membalas
YA untuk menerbitkan penawaran ke mitra pilihan, TIDAK menutup kondisi yang
sama tanpa spam, diam tidak pernah jadi izin.

### 4. Kejar jawaban dan keputusan yang menggantung

Sakitnya: banyak deal mati bukan karena ditolak, tetapi karena tidak ada
yang mengejar. Mitra diam, nego menunggu LPI, LPI menunggu mitra, dan ikan
tetap turun mutu.

Agent melakukan:

- Mengingatkan mitra sebelum batas jawab habis dengan kalimat manusiawi dan
  pilihan jelas: ambil, tolak, atau nego.
- Mengingatkan LPI hanya untuk keputusan yang benar-benar menunggu dia,
  diringkas satu pesan, bukan rentetan notifikasi.
- Bila mitra tetap diam, mengalihkan jatah sesuai aturan.
- Bila LPI diam melewati batas yang ia setujui di awal, menjalankan aturan
  cadangan yang sudah ia tetapkan, atau menahan dan melaporkan risikonya.
  Agent tidak menciptakan izin sendiri.

Keputusan manusia: batas waktu, aturan cadangan, dan semua keputusan harga
di luar mandat ditetapkan LPI di awal.

Kenapa lebih baik daripada chat ke LPI: agent tidak lupa, tidak sungkan
mengingatkan, dan tahu persis keputusan mana yang menahan stok mana.

Bukti berhasil: penawaran yang dijawab sebelum kedaluwarsa, nego yang tidak
menggantung, dan waktu stok menganggur.

Prioritas: keempat. Sebagian pengingat dan redistribusi sudah ada, yang
ditambah adalah ringkasan keputusan menggantung untuk LPI.

Status implementasi 1 Januari 2027: pengingat mitra tetap deterministik,
satu kali sebelum deadline dengan pilihan YA, TOLAK, atau NEGO harga, lalu
expire lanjut redistribusi atau antrean berikutnya. Ringkasan LPI dikirim
scheduler sebagai satu pesan hanya bila ada keputusan melewati ambang
tunggunya: nego 15 menit, permintaan mitra 10 menit, batch kritis 10 menit,
rencana alokasi 5 menit, dengan cooldown ringkasan 30 menit. Ambang berbeda
karena umur pending-nya berbeda, ambang seragam 15 menit akan datang sesudah
permintaan, batch kritis, dan rencana alokasi mati. Isi ringkasan seluruh
keputusan valid yang menunggu LPI, diurutkan sisa kesegaran paling pendek
dan stok tertahan atau berisiko paling besar, supaya nomor balasan tidak
bergeser. Satu keputusan dijawab YA atau TIDAK, beberapa keputusan wajib
YA atau TIDAK diikuti nomornya, balasan ambigu tidak mengeksekusi apa pun.
Kill switch `AGENT_INITIATIVE=0` mematikan ringkasan inisiatif dan trigger
batch kritis, pengingat offer deterministik tetap jalan. Auto-approve tetap
mati secara default dan hanya jalan dari konfigurasi eksplisit yang sudah
ditetapkan LPI. Diam tidak pernah jadi izin: nego, permintaan, dan batch
kritis yang kedaluwarsa ditutup jujur dan pihak terkait dikabari sekali.
LPI bisa bertanya keputusan apa yang menunggu saya dan mitra bisa bertanya
status negonya lewat tool baca `decisions.list`, dibatasi per peran di
backend.

### 5. Tutup loop timbang, batal, dan utang tanpa sungkan

Sakitnya: kepercayaan rusak di selisih kecil yang tidak tercatat. Mitra
merasa ditagih lebih, LPI merasa dibayar kurang, dan menagih manual itu
sungkan.

Contoh chat mitra:

> Yang tadi ditimbang 27 kilo ya, bukan 30. Utang saya sekarang berapa?

Agent melakukan:

- Mencatat kilo timbang sebenarnya dan mengoreksi subtotal serta piutang
  sesudah LPI menyetujui koreksi.
- Menangani batal ambil: melepas stok, menawarkan ke antrean atau mitra
  berikutnya, dan mencatat alasannya.
- Menjawab piutang mitra itu sendiri per deal, termasuk pembayaran sebagian.
- Mengingatkan pembayaran dengan nada sopan dan angka yang bisa dicek,
  bukan tuduhan.
- Menandai mitra yang sering batal atau menunggak untuk pertimbangan LPI,
  tanpa menghukum otomatis.

Keputusan manusia: koreksi timbang, pembatalan deal terkunci, pelunasan, dan
penghapusan piutang tetap keputusan manusia.

Kenapa lebih baik daripada chat ke LPI: angka berasal dari catatan deal,
selisih langsung mengubah stok dan piutang yang benar, dan pengingat datang
dari sistem sehingga hubungan personal tidak ikut tegang.

Bukti berhasil: selisih timbang yang tercatat, piutang lewat tempo,
pembayaran sebagian yang tidak tertukar, dan sengketa angka yang berkurang.

Prioritas: kelima, selesai. Laporan timbang dan batal deal terkunci dibaca
ulang lalu menunggu YA pelelang, pembayaran dicatat pelelang sesudah
konfirmasi, piutang dibatasi per mitra, dan pengingat lewat tempo berjalan
deterministik dengan cooldown. Ambang lewat tempo `DEAL_OVERDUE_DAYS`
default 1 hari, cooldown pengingat `PAYMENT_REMINDER_COOLDOWN_DAYS` default
3 hari, dan `AGENT_INITIATIVE=0` mematikan pengingat inisiatif ini.

## Extend berikutnya, sesudah lima di atas beres

### Kebutuhan besok dan langganan yang fleksibel

Mitra berkata, "Besok saya butuh tongkol 40 kilo, maksimal Rp29.000, kabari
dulu sebelum ditawarkan ke yang lain." Agent mencatatnya, mencocokkan intake
besok, dan mengabari lebih dulu. Ini membantu mitra merencanakan menu dan
modal, membantu LPI membaca permintaan sebelum ikan turun.

Batasnya: langganan bukan janji stok dan bukan hak mengunci harga. Agent
wajib menyebut itu permintaan yang dicarikan, keputusan akhir tetap LPI.

### Alternatif saat pilihan utama tidak ada

Mitra butuh ikan untuk menu atau lapak hari ini, bukan harus spesies yang
sama. Agent bisa menawarkan grade lain, spesies pengganti yang cocok untuk
kebutuhan mitra, atau pecahan dari beberapa batch, lengkap dengan subtotal.
Yang dijual adalah kebutuhan mitra terpenuhi, bukan stok dipaksakan habis.

### Ingatan keandalan mitra untuk LPI

LPI perlu tahu siapa cepat menjawab, siapa sering batal, siapa rajin membayar,
dan siapa kapasitasnya sering meleset. Agent merangkumnya dari catatan deal
saat LPI mengambil keputusan. Ini bukan skor publik dan bukan hukuman
otomatis, hanya ingatan kerja supaya LPI tidak mengandalkan kesan.

### Kabar hasil untuk nelayan lewat LPI

Nelayan ingin tahu ikannya terjual berapa dan kenapa sebagian turun harga.
Agent bisa menyusun ringkasan hasil per batch untuk LPI teruskan. Ini berguna,
tetapi aplikasi nelayan dan akun nelayan tetap di luar scope sekarang.

## Yang sengaja tidak dibangun

- Marketplace umum. Masalah pengguna bukan mencari pembeli dari seluruh
  Indonesia, melainkan membagi ikan yang sudah turun sebelum mutunya jatuh.
- Chatbot umum. Ngobrol santai membuat agent terasa manusia, tetapi bukan
  alasan orang memakai Avisa.
- Prediksi harga berbasis AI. Tanpa data harga yang cukup dan bisa diaudit,
  angka tebakan merusak kepercayaan. Pembanding harga kemarin dan harga
  tengkulak yang tercatat lebih jujur.
- Dashboard analitik yang indah tetapi tidak mengubah keputusan hari ini.
- Poin, gamifikasi, dan loyalitas. Mitra butuh ikan, kepastian, dan harga
  yang adil, bukan stiker.
- Kredit dan pembayaran otomatis. Piutang dicatat dan diingatkan, uang tetap
  urusan manusia dan lembaga yang berwenang.
- Logistik dan cold chain. Penting di dunia nyata, tetapi bukan pekerjaan
  agent alokasi ini.

## Urutan yang diusulkan sebelum karya terkunci

Karya terkunci 6 Januari 2027. Extend tidak boleh merusak skenario demo yang
sudah jalan. Urutannya:

1. Permintaan mitra sampai jatah tertahan dan keputusan LPI.
2. Antrean tunggu yang dicocokkan saat stok berubah.
3. Penyelamatan batch kritis sebagai satu trigger inisiatif.
4. Ringkasan keputusan menggantung untuk LPI.
5. Jalur chat selisih timbang, batal, dan piutang.

Setiap nomor masuk hanya sesudah skenario aslinya dicoba lawan model dan
WhatsApp, dengan keadaan akhir dibuktikan dari database, bukan dari kalimat
agent. Bila waktu sempit, nomor satu saja sudah mengubah Avisa dari agent
yang menawarkan menjadi agent yang juga bisa dimintai tolong mitra sampai
pekerjaannya beres.
