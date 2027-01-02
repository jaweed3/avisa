import type { HotspotRegionId } from "./indonesiaMapPaths";

export type CitationId = "kkp2025" | "jppik2025" | "brin" | "jpisi2025";

export interface CitationRef {
  id: CitationId;
  label: string;
  fullTitle: string;
  url: string;
}

export interface ArchipelagoHotspot {
  id: HotspotRegionId;
  regionName: string;
  shortLabel: string;
  tag: string;
  metric: string;
  headline: string;
  problemSolved: string;
  citationIds: readonly CitationId[];
  accent: "teal" | "amber" | "sky" | "emerald";
  labelOffset: { dx: number; dy: number; anchor: "start" | "end" };
}

export interface LoopPillar {
  num: string;
  code: string;
  title: string;
  depthLabel: string;
  zoneLabel: string;
  accentClass: string;
  accentHex: string;
  badgeClass: string;
  summary: string;
  chips: readonly string[];
  telemetryTitle: string;
  telemetryDetail: string;
}

export interface ProblemStat {
  id: "volume" | "temp" | "loss";
  label: string;
  value: string;
  unit?: string;
  detail: string;
  citationId: CitationId;
  regionId: HotspotRegionId;
  accentClass: string;
}

export interface ProblemReality {
  id: "chat" | "price" | "cancel";
  title: string;
  desc: string;
  regionId: HotspotRegionId;
  regionLabel: string;
  citationId: CitationId;
}

export interface ImpactIndicator {
  title: string;
  measure: string;
  note: string;
}

export interface PublicNavLink {
  to: "/" | "/produk" | "/faq";
  label: string;
}

export interface ProductAnchorLink {
  id: string;
  label: string;
}

export interface HowToUseStep {
  step: string;
  title: string;
  desc: string;
  note: string;
}

export type HowToUseRole = "pelelang" | "mitra";

export type FaqCategory = "umum" | "keamanan";

export interface FaqItem {
  id: string;
  category: FaqCategory;
  categoryLabel: string;
  question: string;
  answer: string;
}

export const PUBLIC_NAV_LINKS: readonly PublicNavLink[] = [
  { to: "/", label: "Beranda" },
  { to: "/produk", label: "Produk" },
  { to: "/faq", label: "FAQ" },
];

export const PRODUCT_ANCHOR_LINKS: readonly ProductAnchorLink[] = [
  { id: "cara-pakai", label: "Cara Pakai" },
  { id: "dampak", label: "Dampak & Cakupan" },
];

export const CITATIONS: Record<CitationId, CitationRef> = {
  kkp2025: {
    id: "kkp2025",
    label: "KKP RI 2025",
    fullTitle:
      "KKP RI — Data Insight Produksi Ikan Tangkap (8,07 juta ton, naik 3,27% dibanding 2024)",
    url: "https://portaldata.kkp.go.id/datainsight/produksi-ikan-tangkap",
  },
  jppik2025: {
    id: "jppik2025",
    label: "JPPIK 2025",
    fullTitle:
      "JPPIK (2025) — Analisis Susut Hasil Tangkapan Ikan Tongkol di Perairan Teluk Semangka, Lampung",
    url: "https://jppik.id/index.php/jppik/article/view/679",
  },
  brin: {
    id: "brin",
    label: "BRIN",
    fullTitle: "BRIN — Penyebab dan Dampak Ekologis dari Susut Hasil Produksi Ikan di Indonesia",
    url: "https://penerbit.brin.go.id/press/catalog/download/908/886/20253?inline=1",
  },
  jpisi2025: {
    id: "jpisi2025",
    label: "JPISI 2025",
    fullTitle:
      "JPISI (2025) — Peran Modal Sosial dalam Tindakan Interaksi Nelayan dengan Tengkulak",
    url: "https://jurnal.line.or.id/index.php/jpisi/article/view/177",
  },
};

export const ARCHIPELAGO_HOTSPOTS: readonly ArchipelagoHotspot[] = [
  {
    id: "lampung",
    regionName: "Teluk Semangka, Lampung",
    shortLabel: "Lampung",
    tag: "Studi Lapangan Tongkol",
    metric: "4,3 ± 0,28 °C · 0,24% susut fisik",
    headline: "Penanganan cepat di dermaga menekan susut mutu 0,37% dan finansial 0,14%",
    problemSolved:
      "Avisa mengurutkan batch dari yang paling cepat turun mutu agar tangkapan segera teralokasi sebelum suhu naik.",
    citationIds: ["jppik2025"],
    accent: "teal",
    labelOffset: { dx: -16, dy: 26, anchor: "end" },
  },
  {
    id: "jateng",
    regionName: "Pantura, Jawa Tengah",
    shortLabel: "Jawa Tengah",
    tag: "Kontributor #1 Nasional",
    metric: "657.113 ton tangkap / tahun",
    headline: "Bongkar harian paling padat membuat chat & telepon mudah tercecer",
    problemSolved:
      "Input suara atau teks sekali langsung memetakan jatah, revisi, dan antrean mitra secara terstruktur.",
    citationIds: ["kkp2025"],
    accent: "amber",
    labelOffset: { dx: -14, dy: -32, anchor: "end" },
  },
  {
    id: "jatim",
    regionName: "Pesisir Jawa Timur",
    shortLabel: "Jawa Timur",
    tag: "Kontributor #2 Nasional",
    metric: "548.487 ton tangkap / tahun",
    headline: "Pembeli batal membuat stok telat dialihkan dan rentan susut pascapanen",
    problemSolved:
      "Begitu mitra diam atau batal, Avisa otomatis memindahkan jatah ke mitra cadangan atau UMKM pengolah.",
    citationIds: ["kkp2025", "brin"],
    accent: "sky",
    labelOffset: { dx: 14, dy: 28, anchor: "start" },
  },
  {
    id: "sulsel",
    regionName: "Pesisir Sulawesi Selatan",
    shortLabel: "Sulawesi Selatan",
    tag: "Kontributor #3 Nasional",
    metric: "545.340 ton tangkap / tahun",
    headline: "Informasi harga terbatas memperkuat ketergantungan pada tengkulak lokal",
    problemSolved:
      "Setiap usulan penawaran menampilkan pembanding harga kemarin dan harga tengkulak lokal secara transparan.",
    citationIds: ["kkp2025", "jpisi2025"],
    accent: "emerald",
    labelOffset: { dx: 28, dy: 6, anchor: "start" },
  },
];

export const PROBLEM_STATS: readonly ProblemStat[] = [
  {
    id: "volume",
    label: "Produksi Tangkap RI 2025",
    value: "8,07 juta",
    unit: "ton",
    detail: "Naik 3,27% dibanding 2024; distribusi harian makin padat.",
    citationId: "kkp2025",
    regionId: "jateng",
    accentClass: "text-teal-bright",
  },
  {
    id: "temp",
    label: "Suhu Bongkar Ideal",
    value: "4,3 ± 0,28",
    unit: "°C",
    detail: "Acuan penanganan cepat ikan tongkol di dermaga Lampung.",
    citationId: "jppik2025",
    regionId: "lampung",
    accentClass: "text-sky-300",
  },
  {
    id: "loss",
    label: "Susut Bila Tertangani Baik",
    value: "0,24%",
    unit: "fisik",
    detail: "Susut mutu 0,37% dan finansial 0,14% saat alur rapi.",
    citationId: "jppik2025",
    regionId: "lampung",
    accentClass: "text-emerald-300",
  },
];

export const PROBLEM_REALITIES: readonly ProblemReality[] = [
  {
    id: "chat",
    title: "Chat & telepon tercecer",
    desc: "Jatah, revisi, dan pembeli batal mudah terlewat saat ramai bongkar.",
    regionId: "jateng",
    regionLabel: "Jawa Tengah",
    citationId: "kkp2025",
  },
  {
    id: "price",
    title: "Harga kurang transparan",
    desc: "Pelelang butuh acuan harga kemarin dan tengkulak lokal saat menawar.",
    regionId: "sulsel",
    regionLabel: "Sulawesi Selatan",
    citationId: "jpisi2025",
  },
  {
    id: "cancel",
    title: "Batal bikin stok telat dialihkan",
    desc: "Ikan cepat turun mutu bila jatah batal tidak segera ditawarkan ulang.",
    regionId: "jatim",
    regionLabel: "Jawa Timur",
    citationId: "brin",
  },
];

export const LOOP_PILLARS: readonly LoopPillar[] = [
  {
    num: "01",
    code: "DISTRIBUTE",
    title: "Input Sekali, Alokasi Berbasis Kesegaran",
    depthLabel: "-15m",
    zoneLabel: "Zona Dermaga",
    accentClass: "text-teal-300",
    accentHex: "#16B8B3",
    badgeClass: "bg-teal-bright/15 text-teal-200 border-teal-bright/40",
    summary:
      "Input suara atau teks langsung jadi batch terstruktur, diurutkan dari ikan yang paling cepat turun mutu.",
    chips: [
      "Grade A ke Resto & Pasar, Grade B ke UMKM",
      "Pembanding harga kemarin & tengkulak",
      "Antrean mitra & hitungan aturan server",
    ],
    telemetryTitle: "Prioritas Kesegaran Aktif",
    telemetryDetail: "Tongkol 120 kg · Grade A · 4 jam segar",
  },
  {
    num: "02",
    code: "COMMUNICATE",
    title: "Tawar & Nego Dalam Batas Izin",
    depthLabel: "-40m",
    zoneLabel: "Zona Terumbu",
    accentClass: "text-amber-300",
    accentHex: "#FBBF24",
    badgeClass: "bg-amber-400/15 text-amber-200 border-amber-300/40",
    summary:
      "Setelah Approval Gate dibuka, penawaran meluncur otomatis dan nego di luar batas langsung naik ke pelelang.",
    chips: [
      "Nego dalam batas izin dijawab otomatis",
      "Klaim sepihak & batas luar dieskalasikan",
      "Pengingat otomatis sebelum tenggat habis",
    ],
    telemetryTitle: "Approval Gate Pelelang",
    telemetryDetail: "Kendali penuh · 0 penawaran tanpa izin",
  },
  {
    num: "03",
    code: "LOCK DEAL",
    title: "Kunci Deal Transaksional Bebas Bentrok",
    depthLabel: "-70m",
    zoneLabel: "Zona Pelagis",
    accentClass: "text-emerald-300",
    accentHex: "#57B956",
    badgeClass: "bg-emerald-400/15 text-emerald-200 border-emerald-300/40",
    summary:
      "Reservasi stok berjalan lewat transaksi database atomik agar dua mitra tidak pernah menerima jatah yang sama.",
    chips: [
      "Kunci stok atomik bebas bentrok",
      "Catat timbang aktual & status piutang",
      "Koreksi selisih & jejak keputusan rapi",
    ],
    telemetryTitle: "Transaksi Atomik Terkunci",
    telemetryDetail: "Stok terikat · 0 bentrok jatah",
  },
  {
    num: "04",
    code: "ADAPT",
    title: "Alihkan Jatah Sebelum Mutu Jatuh",
    depthLabel: "-100m",
    zoneLabel: "Zona Palung",
    accentClass: "text-rose-300",
    accentHex: "#FB7185",
    badgeClass: "bg-rose-400/15 text-rose-200 border-rose-300/40",
    summary:
      "Saat mitra diam atau membatalkan, kuota langsung dialihkan ke cadangan atau diturunkan grade ke pengolah.",
    chips: [
      "Redistribusi cepat ke mitra berikutnya",
      "Turun grade ke Pindang, Abon & UMKM",
      "Laporan tutup hari kg terselamatkan",
    ],
    telemetryTitle: "Redistribusi Mutu Aktif",
    telemetryDetail: "Kuota dialihkan · Susut ditekan",
  },
];

export const IMPACT_INDICATORS: readonly ImpactIndicator[] = [
  {
    title: "Kecepatan Alokasi",
    measure: "Selisih waktu dari konfirmasi tangkapan sampai transaksi terkunci.",
    note: "Mengukur efisiensi koordinasi",
  },
  {
    title: "Stok Terserap",
    measure: "Persentase kilogram terkunci sebelum batas kesegaran batch habis.",
    note: "Menekan risiko susut mutu",
  },
  {
    title: "Transparansi Harga",
    measure: "Selisih harga penawaran terhadap harga kemarin dan harga tengkulak.",
    note: "Mendukung posisi tawar adil",
  },
  {
    title: "Kepatuhan Persetujuan",
    measure: "Jumlah penawaran yang terkirim tanpa izin resmi pelelang.",
    note: "Target: 0 pelanggaran gate",
  },
];

export const SUSTAINABILITY_POINTS = [
  "Pelelang cukup membuka peramban di komputer, tablet, atau ponsel.",
  "Mitra tidak perlu memasang aplikasi tambahan untuk merespons penawaran.",
  "Biaya operasional ditekan dengan model ringan dan mode cadangan deterministik.",
] as const;

export const SCOPE_IN = [
  "Input ketik/suara dengan konfirmasi baca ulang",
  "Alokasi berbasis kesegaran, grade, kapasitas & pembanding tengkulak",
  "Approval gate server & anti-manipulasi klaim mitra",
  "Reservasi & kunci stok transaksional + catatan piutang",
  "Redistribusi kedaluwarsa, trace 28 tool agent & laporan harian",
] as const;

export const SCOPE_OUT = [
  "Marketplace jual-beli ikan terbuka",
  "Payment gateway atau pemrosesan pembayaran",
  "Logistik & armada pengiriman",
  "Sensor cold-chain IoT & aplikasi nelayan melaut",
  "Prediksi lokasi ikan berbasis GPS & layanan kredit",
] as const;

export const DEMO_TRANSPARENCY = [
  "Seluruh data mitra, tangkapan, harga, dan transaksi pada demo bersifat sintetis.",
  "Kanal WhatsApp berjalan pada mode simulasi secara default; opsi Baileys dan Telegram tersedia.",
  "Jika kunci LLM tidak tersedia atau layanan terganggu, parser & demo tetap jalan lewat mode cadangan deterministik.",
] as const;

export const HOW_TO_USE_STEPS: Record<HowToUseRole, readonly HowToUseStep[]> = {
  pelelang: [
    {
      step: "01",
      title: "Masuk ke Papan Operasi",
      desc: "Buka halaman masuk lewat peramban desktop atau ponsel, lalu pantau ringkasan kesegaran batch, kapasitas mitra, dan penawaran aktif hari ini.",
      note: "Halaman: Papan Operasi",
    },
    {
      step: "02",
      title: "Catat Tangkapan & Baca Ulang",
      desc: "Ketik atau rekam suara hasil bongkar pagi. Periksa hasil baca ulang jenis ikan, kilo, grade, dan kondisi es sebelum disimpan sebagai stok.",
      note: "Halaman: Catat Tangkapan",
    },
    {
      step: "03",
      title: "Tinjau & Buka Approval Gate",
      desc: "Periksa usulan alokasi per mitra beserta pembanding harga kemarin dan tengkulak. Sesuaikan bila perlu, lalu setujui rencana agar penawaran terkirim.",
      note: "Halaman: Rencana Alokasi",
    },
    {
      step: "04",
      title: "Awasi Penawaran & Eskalasi",
      desc: "Terima, tolak, dan nego dalam batas izin diproses otomatis. Tawaran di luar batas atau klaim sepihak masuk ke pelelang untuk diputuskan manual.",
      note: "Halaman: Daftar Penawaran",
    },
    {
      step: "05",
      title: "Kunci Deal & Tutup Hari",
      desc: "Catat timbang aktual, piutang, dan status pelunasan. Di akhir hari, periksa laporan kg terselamatkan, nilai total, dan jejak keputusan agent.",
      note: "Halaman: Transaksi & Laporan",
    },
  ],
  mitra: [
    {
      step: "01",
      title: "Aktifkan Akun & Tautan Kanal",
      desc: "Buka tautan undangan dari pelelang untuk masuk ke Portal Mitra. Atur tautan kanal WhatsApp atau Telegram di pengaturan bila ingin menerima notifikasi pesan.",
      note: "Halaman: Undangan & Pengaturan",
    },
    {
      step: "02",
      title: "Isi Kebutuhan Harian",
      desc: "Tetapkan jenis ikan, grade, kapasitas harian, dan plafon harga maksimum supaya alokasi yang masuk sesuai kebutuhan operasional Anda.",
      note: "Halaman: Kebutuhan Harian",
    },
    {
      step: "03",
      title: "Cek Penawaran Masuk",
      desc: "Setiap penawaran menampilkan berat, harga, grade, serta sisa batas waktu respons agar Anda bisa memutuskan sebelum mutu tangkapan turun.",
      note: "Halaman: Penawaran Masuk",
    },
    {
      step: "04",
      title: "Terima, Tolak, atau Nego",
      desc: "Pilih langsung lewat Portal Mitra atau balas pesan sesuai format. Bila stok kosong, permintaan Anda masuk antrean hari yang sama secara berurutan.",
      note: "Respons dalam batas waktu",
    },
    {
      step: "05",
      title: "Ambil Ikan & Pantau Tagihan",
      desc: "Setelah kesepakatan terkunci, lihat tiket pengambilan, realisasi timbang aktual, dan status pelunasan di satu tempat.",
      note: "Halaman: Transaksi & Tagihan",
    },
  ],
};

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "what-is-avisa",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apa itu Avisa dan siapa yang memakainya?",
    answer:
      "Avisa adalah AI agent berbasis web untuk membantu pelelang atau koperasi TPI mengalokasikan tangkapan pagi ke mitra pembeli (resto, pasar, pengolah, dan UMKM). Avisa menghubungkan pencatatan batch, penawaran, negosiasi, penguncian deal, hingga adaptasi stok saat terjadi penolakan atau keterlambatan.",
  },
  {
    id: "not-marketplace",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apakah Avisa merupakan marketplace atau memproses pembayaran?",
    answer:
      "Bukan. Cakupan Avisa dikunci pada alokasi, komunikasi penawaran, penguncian stok transaksional, catatan piutang, dan adaptasi stok. Marketplace terbuka, payment gateway, armada logistik, sensor cold-chain IoT, aplikasi nelayan melaut, prediksi lokasi GPS, dan layanan kredit tidak termasuk.",
  },
  {
    id: "install-app",
    category: "umum",
    categoryLabel: "Umum",
    question: "Apakah pelelang atau mitra wajib memasang aplikasi tambahan?",
    answer:
      "Tidak. Pelelang cukup membuka papan operasi lewat peramban di komputer, tablet, atau ponsel. Mitra juga bisa merespons penawaran dari Portal Mitra berbasis web atau lewat kanal pesan yang ditautkan.",
  },
  {
    id: "voice-readback",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana Avisa mencegah salah dengar dari input suara?",
    answer:
      "Setiap input suara atau teks selalu dibacakan ulang terlebih dahulu (jenis ikan, berat, grade, dan kondisi es). Pelelang wajib memeriksa dan mengoreksi jika ada kekeliruan sebelum batch disimpan dan dipakai untuk menyusun rencana alokasi.",
  },
  {
    id: "approval-gate",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Apakah AI bisa mengirim penawaran atau mengubah harga tanpa izin?",
    answer:
      "Tidak. Draft rencana alokasi dikunci oleh Approval Gate di server sampai disetujui pelelang. Semua perhitungan kilo, harga penawaran, batas nego, kapasitas mitra, dan sisa kesegaran dijalankan oleh aturan pasti di server, bukan tebakan AI.",
  },
  {
    id: "anti-spoof",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana bila mitra mengklaim pelelang sudah setuju harga murah di chat?",
    answer:
      "Sistem menahan klaim sepihak tersebut dan tidak menganggapnya izin resmi. Negosiasi di luar batas kewenangan otomatis dinaikkan ke pelelang untuk diputuskan secara manual.",
  },
  {
    id: "race-condition",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Apa yang terjadi jika dua mitra menerima jatah batch yang sama bersamaan?",
    answer:
      "Reservasi dan penguncian stok dijalankan lewat transaksi database berbatas waktu. Dengan cara ini, satu jatah batch tidak pernah diberikan kepada dua mitra sekaligus.",
  },
  {
    id: "partner-timeout",
    category: "keamanan",
    categoryLabel: "Alur & Keamanan",
    question: "Bagaimana jika mitra diam melewati batas waktu atau membatalkan?",
    answer:
      "Kuota otomatis dialihkan ke mitra cadangan yang kapasitasnya tersedia, atau diturunkan grade-nya ke pengolah sebelum mutu ikan turun. Semua perubahan dan alasan tercatat di laporan tutup hari.",
  },
];
