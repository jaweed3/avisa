import type { Permission } from "./registry";

import type { ToolAuthority } from "./registry";

export type { ToolAuthority };

export interface ToolSpec {
  name: string;
  permission: Permission;
  /** `human` = keputusan manusia, tidak pernah dikirim ke LLM. */
  authority: ToolAuthority;
  side_effect: "read" | "write" | "external";
  description: string;
  backend_endpoint: string | null;
}

/**
 * Katalog 28 tool Avisa (22 tool agent + 6 keputusan manusia) beserta endpoint backend padanannya.
 * Implementasi eksekusi HTTP via backend-client.ts dipegang tim AI Service.
 */
export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "intake.parse",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Ubah teks/transkrip suara menjadi batch ikan terstruktur.",
    backend_endpoint: null,
  },
  {
    name: "intake.confirm",
    authority: "agent",
    permission: "pelelang",
    side_effect: "write",
    description: "Simpan batch terverifikasi ke database melalui backend.",
    backend_endpoint: "POST /api/batches",
  },
  {
    name: "supply.list",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Daftar stok tangkapan hari ini beserta sisa kg yang belum dialokasikan.",
    backend_endpoint: "GET /api/supply",
  },
  {
    name: "demand.list",
    authority: "agent",
    permission: "shared",
    side_effect: "read",
    description: "Daftar kebutuhan harian mitra dan sisa kapasitas.",
    backend_endpoint: "GET /api/demands",
  },
  {
    name: "demand.upsert",
    authority: "agent",
    permission: "shared",
    side_effect: "write",
    description: "Simpan kebutuhan harian mitra (mitra: miliknya sendiri).",
    backend_endpoint: "POST /api/demands",
  },
  {
    name: "allocation.plan",
    authority: "agent",
    permission: "pelelang",
    side_effect: "write",
    description: "Susun usulan rencana alokasi deterministik dengan pembanding harga.",
    backend_endpoint: "POST /api/allocations/plan",
  },
  {
    name: "allocation.list",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Daftar rencana alokasi beserta status dan barisnya.",
    backend_endpoint: "GET /api/allocations",
  },
  {
    name: "allocation.approve",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description: "Catat persetujuan pelelang dan terbitkan penawaran.",
    backend_endpoint: "POST /api/allocations/{id}/approve",
  },
  {
    name: "batch.downgrade",
    authority: "human",
    permission: "pelelang",
    side_effect: "external",
    description:
      "Turunkan grade batch yang mutunya jatuh lalu alihkan penawaran aktif ke pengolah.",
    backend_endpoint: "POST /api/batches/{id}/downgrade",
  },
  {
    name: "batch.rescue",
    authority: "agent",
    permission: "pelelang",
    side_effect: "external",
    description:
      "Pindai sisa batch kritis yang mau turun mutu, susun pilihan penyelamatan, dan antrekan pesan keputusan YA/TIDAK ke LPI; stok belum ditahan, belum ada offer atau deal.",
    backend_endpoint: "POST /api/initiative/critical-batch/scan",
  },
  {
    name: "offers.list",
    authority: "agent",
    permission: "shared",
    side_effect: "read",
    description: "Daftar penawaran beserta status tanggapan mitra.",
    backend_endpoint: "GET /api/offers",
  },
  {
    name: "offers.send",
    authority: "agent",
    permission: "pelelang_approved",
    side_effect: "external",
    description: "Kirim penawaran ke mitra (wajib alokasi sudah approved).",
    backend_endpoint: "POST /api/allocations/{id}/offers/send",
  },
  {
    name: "offers.respond",
    authority: "agent",
    permission: "partner_own_offer",
    side_effect: "write",
    description: "Catat respons terima/tolak/nego mitra.",
    backend_endpoint: "POST /api/offers/{id}/respond",
  },
  {
    name: "offers.expire",
    authority: "agent",
    permission: "pelelang",
    side_effect: "write",
    description: "Tandai penawaran lewat batas waktu dan alihkan stok.",
    backend_endpoint: "POST /api/offers/expire",
  },
  {
    name: "offers.redistribute",
    authority: "agent",
    permission: "pelelang_approved",
    side_effect: "external",
    description: "Alihkan stok dari offer ditolak/kedaluwarsa ke mitra alternatif.",
    backend_endpoint: "POST /api/offers/{id}/redistribute",
  },
  {
    name: "request.quote",
    authority: "agent",
    permission: "mitra",
    side_effect: "write",
    description:
      "Penawaran (quote) untuk permintaan ikan mitra: ketersediaan, harga, dan alternatif dari domain, tanpa menahan stok atau menyetujui apa pun; mitra membalas AMBIL untuk menahan.",
    backend_endpoint: "POST /api/partner-requests/quote",
  },
  {
    name: "request.waitlist",
    authority: "agent",
    permission: "mitra",
    side_effect: "write",
    description:
      "Antrean tunggu mitra: catat antrean (join) hanya bila mitra menyetujui antre atau minta dikabari kalau ada lagi, koreksi antrean, atau batal antre (cancel); hanya mencatat antrean, tanpa menahan stok, menyetujui, atau membuat deal.",
    backend_endpoint: "POST /api/partner-requests/waitlist",
  },
  {
    name: "decisions.list",
    authority: "agent",
    permission: "shared",
    side_effect: "read",
    description:
      "Baca keputusan menggantung yang dibatasi per peran: pelelang melihat nego, permintaan, batch kritis, dan rencana alokasi yang menunggu dia; mitra hanya melihat nego, permintaan, dan penawaran miliknya sendiri.",
    backend_endpoint: "GET /api/decisions/pending",
  },
  {
    name: "action.request",
    authority: "agent",
    permission: "pelelang",
    side_effect: "write",
    description:
      "Siapkan permintaan konfirmasi manusia untuk aksi approval/uang/batal/turun grade/tutup hari; eksekusi menunggu balasan YA.",
    backend_endpoint: "POST /api/agent/confirmations",
  },
  {
    name: "deals.list",
    authority: "agent",
    permission: "shared",
    side_effect: "read",
    description: "Daftar transaksi terkunci dan piutang.",
    backend_endpoint: "GET /api/deals",
  },
  {
    name: "deals.receivables",
    authority: "agent",
    permission: "shared",
    side_effect: "read",
    description:
      "Piutang dan utang mitra belum lunas yang dibatasi per peran, termasuk keandalan mitra bila pelelang bertanya; mitra hanya melihat utangnya sendiri.",
    backend_endpoint: "GET /api/deals/receivables",
  },
  {
    name: "deal.adjust",
    authority: "agent",
    permission: "shared",
    side_effect: "write",
    description:
      "Ajukan koreksi timbang aktual, pembatalan, atau pencatatan pembayaran lewat backend; eksekusi uang, batal deal, dan koreksi timbang menunggu balasan YA manusia.",
    backend_endpoint: "POST /api/deals/adjustments",
  },
  {
    name: "deals.settle",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description: "Catat timbang aktual dan pelunasan transaksi.",
    backend_endpoint: "POST /api/deals/{id}/settle",
  },
  {
    name: "deals.cancel",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description:
      "Batalkan deal terkunci karena mitra tidak jadi ambil: stok dan piutang dikoreksi.",
    backend_endpoint: "POST /api/deals/{id}/cancel",
  },
  {
    name: "deals.pay",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description: "Catat pelunasan lanjutan atas deal settled yang masih bersisa piutang.",
    backend_endpoint: "POST /api/deals/{id}/pay",
  },
  {
    name: "mitra.invite",
    authority: "agent",
    permission: "pelelang",
    side_effect: "external",
    description:
      "Tambah mitra baru dan kirim link undangan sekali pakai ke WhatsApp mitra (onboarding mitra).",
    backend_endpoint: "POST /api/partners/invites",
  },
  {
    name: "report.daily",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Ringkasan KPI harian.",
    backend_endpoint: "GET /api/reports/daily",
  },
  {
    name: "report.closeDay",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description: "Tutup hari operasional dan bekukan laporannya.",
    backend_endpoint: "POST /api/reports/daily/close",
  },
];
