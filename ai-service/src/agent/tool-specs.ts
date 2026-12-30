import type { Permission } from "./registry";

export type ToolAuthority = "agent" | "human";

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
 * Katalog 14 tool agen Avisa beserta endpoint backend padanannya.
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
    permission: "pelelang",
    side_effect: "read",
    description: "Daftar kebutuhan harian mitra dan sisa kapasitas.",
    backend_endpoint: "GET /api/demands",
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
    name: "offers.list",
    authority: "agent",
    permission: "pelelang",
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
    side_effect: "write",
    description: "Alihkan stok dari offer ditolak/kedaluwarsa ke mitra alternatif.",
    backend_endpoint: "POST /api/offers/{id}/redistribute",
  },
  {
    name: "deals.list",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Daftar transaksi terkunci dan piutang.",
    backend_endpoint: "GET /api/deals",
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
    name: "report.daily",
    authority: "agent",
    permission: "pelelang",
    side_effect: "read",
    description: "Ringkasan KPI harian.",
    backend_endpoint: "GET /api/reports/daily",
  },
];
