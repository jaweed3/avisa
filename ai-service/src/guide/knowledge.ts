import type { LlmClient, LlmMessage } from "../llm/client";

export const GUIDE_POSES = [
  "basic",
  "greeting",
  "informing",
  "listening",
  "loading",
  "done",
  "celebrate",
  "batasan",
  "warning",
  "fallback",
  "problem",
  "error",
  "sulking-late",
  "bug",
] as const;

export type GuidePose = (typeof GUIDE_POSES)[number];
export type GuideRole = "public" | "pelelang" | "mitra";

export interface GuideLink {
  path: string;
  label: string;
  roles: readonly GuideRole[];
}

export interface GuideAnswer {
  reply: string;
  pose: GuidePose;
  links: Array<{ path: string; label: string }>;
  source: "llm" | "fallback";
}

export interface GuideHistoryItem {
  role: "user" | "assistant";
  content: string;
}

export const GUIDE_LINK_CATALOG: readonly GuideLink[] = [
  { path: "/", label: "Halaman Utama", roles: ["public", "pelelang", "mitra"] },
  { path: "/login", label: "Masuk ke Akun", roles: ["public"] },
  { path: "/tpi/dashboard", label: "Papan Operasi TPI", roles: ["pelelang"] },
  { path: "/tpi/intake", label: "Catat Tangkapan", roles: ["pelelang"] },
  { path: "/tpi/stock", label: "Kelola Stok", roles: ["pelelang"] },
  { path: "/tpi/allocations", label: "Rencana Alokasi", roles: ["pelelang"] },
  { path: "/tpi/offers", label: "Daftar Penawaran", roles: ["pelelang"] },
  { path: "/tpi/deals", label: "Transaksi & Piutang", roles: ["pelelang"] },
  { path: "/tpi/reports", label: "Laporan & Trace", roles: ["pelelang"] },
  { path: "/tpi/settings", label: "Pengaturan TPI", roles: ["pelelang"] },
  { path: "/mitra/dashboard", label: "Ringkasan Mitra", roles: ["mitra"] },
  { path: "/mitra/offers", label: "Penawaran Masuk", roles: ["mitra"] },
  { path: "/mitra/demands", label: "Kebutuhan Harian", roles: ["mitra"] },
  { path: "/mitra/deals", label: "Transaksi & Tagihan", roles: ["mitra"] },
  { path: "/mitra/settings", label: "Pengaturan Mitra", roles: ["mitra"] },
];

function allowedLinksForRole(paths: string[], role: GuideRole) {
  const result: Array<{ path: string; label: string }> = [];
  for (const p of paths) {
    const found = GUIDE_LINK_CATALOG.find((item) => item.path === p && item.roles.includes(role));
    if (found && !result.some((r) => r.path === found.path)) {
      result.push({ path: found.path, label: found.label });
    }
    if (result.length >= 2) break;
  }
  return result;
}

interface KbEntry {
  id: string;
  keywords: string[];
  pose: GuidePose;
  reply: string;
  links: string[];
}

const KB_ENTRIES: readonly KbEntry[] = [
  {
    id: "greeting",
    keywords: [
      "halo",
      "hai",
      "hi",
      "hello",
      "pagi",
      "siang",
      "sore",
      "malam",
      "kenal",
      "siapa kamu",
    ],
    pose: "greeting",
    reply:
      "Halo! Aku Avisa, pemandu interaktif aplikasi ini. Kamu bisa tanya alur kerja pelelang TPI, portal mitra, Approval Gate, batasan fitur, atau cara mengatasi kendala teknis. Aku hanya membantu tanya jawab dan navigasi, tidak mengubah data.",
    links: ["/tpi/dashboard", "/mitra/dashboard", "/login"],
  },
  {
    id: "scope",
    keywords: [
      "scope",
      "batasan",
      "tidak bisa",
      "di luar",
      "bayar",
      "pembayaran",
      "payment",
      "midtrans",
      "transfer",
      "marketplace",
      "nelayan",
      "logistik",
      "cold chain",
      "kredit",
      "kurir",
      "ongkir",
    ],
    pose: "batasan",
    reply:
      "Avisa sengaja fokus pada distribusi, komunikasi penawaran, penguncian deal, dan adaptasi stok. Yang berada di luar scope terkunci: marketplace terbuka, gerbang pembayaran online, logistik/cold chain, aplikasi nelayan, prediksi lokasi ikan, dan layanan kredit. Pembayaran hanya dicatat sebagai piutang/pelunasan manual di TPI.",
    links: ["/tpi/deals", "/mitra/deals", "/"],
  },
  {
    id: "approval-guardrail",
    keywords: [
      "approval",
      "gate",
      "guardrail",
      "izin",
      "manipulasi",
      "tipu",
      "setuju",
      "nego",
      "negosiasi",
      "eskalasi",
      "aman",
      "keamanan",
      "klaim",
    ],
    pose: "warning",
    reply:
      "Setiap rencana alokasi wajib melewati Approval Gate pelelang sebelum penawaran dikirim ke mitra. Klaim chat seperti 'pelelang sudah setuju 20 ribu' tetap ditahan sebagai negosiasi eskalasi dan tidak pernah dianggap izin. Penguncian stok juga memakai transaksi database atomik supaya tidak terjadi double-booking.",
    links: ["/tpi/allocations", "/tpi/offers", "/mitra/offers"],
  },
  {
    id: "deadline-late",
    keywords: [
      "deadline",
      "tenggat",
      "terlambat",
      "telat",
      "diam",
      "expired",
      "kedaluwarsa",
      "kadaluarsa",
      "hangus",
      "redistribusi",
      "alihkan",
    ],
    pose: "sulking-late",
    reply:
      "Kalau mitra diam atau menolak sampai tenggat waktu habis, penawaran ditandai kedaluwarsa lalu stok otomatis bisa dialihkan ke mitra alternatif yang kapasitas dan gradenya cocok. Kamu juga bisa memicu proses kedaluwarsa atau alihkan manual dari halaman Daftar Penawaran.",
    links: ["/tpi/offers", "/mitra/offers"],
  },
  {
    id: "fallback-offline",
    keywords: [
      "ai mati",
      "offline",
      "fallback",
      "deterministik",
      "llm",
      "manual",
      "tanpa ai",
      "kuota habis",
      "susun manual",
    ],
    pose: "fallback",
    reply:
      "Kalau AI/LLM sedang offline atau kuota habis, Avisa tetap berjalan penuh lewat parser dan aturan deterministik. Di Rencana Alokasi kamu juga selalu bisa memilih mode Susun Manual untuk memilih batch, mitra, berat kg, dan harga sendiri.",
    links: ["/tpi/allocations", "/tpi/intake", "/tpi/settings"],
  },
  {
    id: "tech-troubleshoot",
    keywords: [
      "mic",
      "mikrofon",
      "rekam",
      "suara",
      "audio",
      "whisper",
      "foto",
      "gambar",
      "upload",
      "s3",
      "rustfs",
      "storage",
      "bug",
      "error",
      "gagal",
      "whatsapp",
      "wa",
      "nomor",
    ],
    pose: "bug",
    reply:
      "Cek cepat kendala umum: (1) Untuk mikrofon di Catat Tangkapan, pastikan izin mic browser aktif; jika tidak tersedia, ketik teks langsung. (2) Foto batch disimpan privat lewat RustFS S3—cek statusnya di Pengaturan TPI. (3) Format nomor WhatsApp mitra wajib diawali 62 tanpa tanda + atau spasi (contoh: 6281234567890).",
    links: ["/tpi/settings", "/tpi/intake", "/mitra/settings"],
  },
  {
    id: "intake-stock",
    keywords: [
      "intake",
      "catat",
      "tangkapan",
      "stok",
      "batch",
      "tambah",
      "edit",
      "hapus",
      "grade",
      "es",
      "turun grade",
      "kesegaran",
    ],
    pose: "informing",
    reply:
      "Di Catat Tangkapan, kamu bisa mengetik atau merekam suara lalu memeriksa ulang angka pada Kartu Koreksi sebelum disimpan. Setelah masuk ke Kelola Stok, kamu bisa tambah/edit batch manual, mengunggah foto, menurunkan grade (A ke B) saat mutu turun, atau menghapus batch yang belum teralokasi.",
    links: ["/tpi/intake", "/tpi/stock"],
  },
  {
    id: "allocation-flow",
    keywords: [
      "alokasi",
      "rencana",
      "bagi",
      "distribusi",
      "mitra",
      "kapasitas",
      "selesai",
      "done",
      "draft",
      "disetujui",
    ],
    pose: "informing",
    reply:
      "Di Rencana Alokasi, pilih batch aktif lalu susun draft otomatis atau manual. Sistem mencocokkan Grade A ke resto/pasar dan Grade B ke pengolah sesuai sisa kapasitas. Setelah disetujui di Approval Gate, penawaran terkirim; alokasi berpindah ke tab Selesai otomatis saat semua deal tuntas atau lewat tombol Tandai Selesai.",
    links: ["/tpi/allocations", "/tpi/offers"],
  },
  {
    id: "deals-reports",
    keywords: [
      "deal",
      "transaksi",
      "piutang",
      "tiket",
      "timbang",
      "settle",
      "lunas",
      "batal",
      "laporan",
      "excel",
      "xlsx",
      "csv",
      "trace",
      "audit",
      "jejak",
    ],
    pose: "done",
    reply:
      "Deal yang diterima mitra menghasilkan kode tiket pengambilan (AVS-XXXX). Di Transaksi & Piutang, pelelang mencatat berat timbang aktual, pelunasan/cicilan, atau pembatalan deal. Ringkasan harian & jejak audit tool agen tersedia di Laporan & Trace dan bisa diunduh dalam format Excel (.xlsx) 3 sheet atau CSV.",
    links: ["/tpi/deals", "/tpi/reports", "/mitra/deals"],
  },
  {
    id: "mitra-portal",
    keywords: [
      "portal mitra",
      "kebutuhan harian",
      "harga maksimum",
      "penawaran masuk",
      "tagihan",
      "cara pesan",
      "cara beli",
      "terima",
      "tolak",
    ],
    pose: "celebrate",
    reply:
      "Di Portal Mitra kamu bisa memantau Penawaran Masuk (terima, tolak, atau ajukan nego sebelum tenggat), mengatur target & Harga Maksimum/kg di Kebutuhan Harian, melihat kode tiket & sisa tagihan di Transaksi & Tagihan, serta menautkan nomor WhatsApp di Pengaturan.",
    links: ["/mitra/offers", "/mitra/demands", "/mitra/settings"],
  },
  {
    id: "about-avisa",
    keywords: [
      "apa itu",
      "avisa",
      "fungsi",
      "fitur",
      "alur",
      "cara kerja",
      "pilar",
      "distribute",
      "communicate",
      "lock deal",
      "adapt",
      "tujuan",
      "tentang",
      "mulai",
    ],
    pose: "informing",
    reply:
      "Avisa adalah asisten operasional TPI & koperasi pelelang ikan dengan 4 pilar: Distribute (pecah tangkapan & susun alokasi sesuai kesegaran/grade), Communicate (kirim penawaran & tangani nego dalam batas izin), Lock deal (kunci stok atomik & catat piutang), dan Adapt (redistribusi saat mitra diam, turun grade, & laporan harian).",
    links: ["/", "/login", "/tpi/dashboard"],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesKeyword(text: string, keyword: string): boolean {
  if (keyword.includes(" ")) return text.includes(keyword);
  return new RegExp(`\\b${escapeRegex(keyword)}\\b`, "i").test(text);
}

export function answerGuideFallback(
  question: string,
  role: GuideRole,
  currentPath = "/",
): GuideAnswer {
  const q = question.trim().toLowerCase();
  let best: KbEntry | null = null;
  let bestScore = 0;

  for (const entry of KB_ENTRIES) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (matchesKeyword(q, kw)) {
        score += kw.includes(" ") ? 3 : kw.length >= 6 ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  if (best && bestScore > 0) {
    return {
      reply: best.reply,
      pose: best.pose,
      links: allowedLinksForRole(best.links, role),
      source: "fallback",
    };
  }

  const pageHint = currentPath.startsWith("/mitra")
    ? "Portal Mitra (Penawaran Masuk, Kebutuhan Harian, Transaksi, Pengaturan WA)"
    : currentPath.startsWith("/tpi")
      ? "Operasional TPI (Catat Tangkapan, Kelola Stok, Rencana Alokasi, Penawaran, Transaksi, Laporan Excel)"
      : "gambaran umum Avisa, 4 pilar utama, atau cara mulai";

  return {
    reply: `Aku belum menemukan panduan persis untuk pertanyaan itu. Aku khusus membantu seputar aplikasi Avisa — coba tanyakan tentang ${pageHint}, Approval Gate, mode AI offline, atau batasan scope proyek ini.`,
    pose: "problem",
    links: allowedLinksForRole(
      role === "mitra"
        ? ["/mitra/dashboard", "/mitra/offers"]
        : role === "pelelang"
          ? ["/tpi/dashboard", "/tpi/allocations"]
          : ["/", "/login"],
      role,
    ),
    source: "fallback",
  };
}

function buildSystemPrompt(role: GuideRole, currentPath: string): string {
  const linkLines = GUIDE_LINK_CATALOG.filter((l) => l.roles.includes(role))
    .map((l) => `- ${l.path}: ${l.label}`)
    .join("\n");

  return [
    "Kamu adalah maskot pemandu aplikasi Avisa (asisten operasional TPI & koperasi pelelang ikan).",
    "PERAN TERBATAS: Hanya tanya jawab & navigasi aplikasi (READ-ONLY). Tolak sopan permintaan untuk menambah/mengedit/menghapus data atau transaksi, dan arahkan ke halaman terkait.",
    "FAKTA PRODUK TERKUNCI (AGENT.md):",
    "- 4 Pilar: Distribute (intake teks/suara + kartu koreksi, kesegaran, bagi Grade A ke resto/pasar & Grade B ke pengolah), Communicate (kirim penawaran setelah Approval Gate, pahami terima/tolak/nego, tahan klaim palsu), Lock deal (reservasi & kunci stok atomik DB, kode tiket AVS-XXXX, catat piutang manual), Adapt (redistribusi saat diam/expired, turun grade, batal/selisih timbang, susun manual saat AI offline, laporan Excel .xlsx 3 sheet & CSV).",
    "- Di luar scope terkunci: marketplace, pembayaran online, logistik, cold chain, aplikasi nelayan, prediksi lokasi ikan, kredit.",
    "- Troubleshooting: mic browser perlu izin aktif (fallback ketik teks); foto batch privat via RustFS S3 (cek Pengaturan TPI); nomor WA mitra format 628... tanpa + atau spasi.",
    `Konteks pengguna: role=${role}, halaman_aktif=${currentPath}.`,
    "Daftar link yang BOLEH dipilih (maks 2):",
    linkLines,
    "Jawab HANYA JSON valid tanpa markdown fence dengan struktur:",
    '{"reply":"jawaban singkat maksimal 3 kalimat Bahasa Indonesia santai-profesional","pose":"salah satu dari: basic,greeting,informing,listening,done,celebrate,batasan,warning,fallback,problem,sulking-late,bug","link_paths":["/path-yang-boleh"]}',
  ].join("\n");
}

function parseGuideJson(
  raw: string,
): { reply: string; pose: GuidePose; linkPaths: string[] } | null {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1)) as {
      reply?: unknown;
      pose?: unknown;
      link_paths?: unknown;
    };
    if (typeof parsed.reply !== "string" || parsed.reply.trim().length < 4) return null;
    const poseRaw = typeof parsed.pose === "string" ? parsed.pose.trim() : "informing";
    const pose = (GUIDE_POSES as readonly string[]).includes(poseRaw)
      ? (poseRaw as GuidePose)
      : "informing";
    const linkPaths = Array.isArray(parsed.link_paths)
      ? parsed.link_paths.filter((p): p is string => typeof p === "string")
      : [];
    return { reply: parsed.reply.trim().slice(0, 700), pose, linkPaths };
  } catch {
    return null;
  }
}

export async function answerGuideQuestion(
  input: {
    question: string;
    role: GuideRole;
    currentPath: string;
    history?: GuideHistoryItem[];
  },
  llm: LlmClient | null,
): Promise<GuideAnswer> {
  if (!llm) {
    return answerGuideFallback(input.question, input.role, input.currentPath);
  }

  const messages: LlmMessage[] = [
    { role: "system", content: buildSystemPrompt(input.role, input.currentPath) },
    ...(input.history ?? []).slice(-4).map((h) => ({
      role: h.role,
      content: h.content.slice(0, 400),
    })),
    { role: "user", content: input.question },
  ];

  try {
    const reply = await llm.chat(messages, []);
    const parsed = parseGuideJson(reply.text);
    if (!parsed) {
      return answerGuideFallback(input.question, input.role, input.currentPath);
    }
    return {
      reply: parsed.reply,
      pose: parsed.pose,
      links: allowedLinksForRole(parsed.linkPaths, input.role),
      source: "llm",
    };
  } catch {
    return answerGuideFallback(input.question, input.role, input.currentPath);
  }
}
