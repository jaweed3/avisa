import type { Permission } from "./registry";

export interface ToolSpec {
  name: string;
  permission: Permission;
  sideEffect: "read" | "write" | "external";
  description: string;
  backendEndpoint?: string;
}

/**
 * Katalog 14 tool agen Avisa beserta endpoint backend padanannya.
 * Implementasi eksekusi HTTP via backend-client.ts dipegang tim AI Service.
 */
export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "intake.parse",
    permission: "pelelang",
    sideEffect: "read",
    description: "Ubah teks/transkrip suara menjadi batch ikan terstruktur.",
  },
  {
    name: "intake.confirm",
    permission: "pelelang",
    sideEffect: "write",
    description: "Simpan batch terverifikasi ke database melalui backend.",
    backendEndpoint: "POST /api/batches",
  },
  {
    name: "supply.list",
    permission: "pelelang",
    sideEffect: "read",
    description: "Daftar stok tangkapan hari ini beserta sisa kg yang belum dialokasikan.",
    backendEndpoint: "GET /api/supply",
  },
  {
    name: "demand.list",
    permission: "pelelang",
    sideEffect: "read",
    description: "Daftar kebutuhan harian mitra dan sisa kapasitas.",
    backendEndpoint: "GET /api/demands",
  },
  {
    name: "allocation.plan",
    permission: "pelelang",
    sideEffect: "write",
    description: "Susun usulan rencana alokasi deterministik dengan pembanding harga.",
    backendEndpoint: "POST /api/allocations/plan",
  },
  {
    name: "allocation.approve",
    permission: "pelelang",
    sideEffect: "write",
    description: "Catat persetujuan pelelang dan terbitkan penawaran.",
    backendEndpoint: "POST /api/allocations/:id/approve",
  },
  {
    name: "offers.list",
    permission: "pelelang",
    sideEffect: "read",
    description: "Daftar penawaran beserta status tanggapan mitra.",
    backendEndpoint: "GET /api/offers",
  },
  {
    name: "offers.send",
    permission: "pelelang_approved",
    sideEffect: "external",
    description: "Kirim penawaran ke mitra (wajib alokasi sudah approved).",
  },
  {
    name: "offers.respond",
    permission: "partner_own_offer",
    sideEffect: "write",
    description: "Catat respons terima/tolak/nego mitra.",
    backendEndpoint: "POST /api/offers/:id/respond",
  },
  {
    name: "offers.expire",
    permission: "pelelang",
    sideEffect: "write",
    description: "Tandai penawaran lewat batas waktu dan alihkan stok.",
    backendEndpoint: "POST /api/offers/expire",
  },
  {
    name: "offers.redistribute",
    permission: "pelelang_approved",
    sideEffect: "write",
    description: "Alihkan stok dari offer ditolak/kedaluwarsa ke mitra alternatif.",
  },
  {
    name: "deals.list",
    permission: "pelelang",
    sideEffect: "read",
    description: "Daftar transaksi terkunci dan piutang.",
    backendEndpoint: "GET /api/deals",
  },
  {
    name: "deals.settle",
    permission: "pelelang",
    sideEffect: "write",
    description: "Catat timbang aktual dan pelunasan transaksi.",
    backendEndpoint: "POST /api/deals/:id/settle",
  },
  {
    name: "report.daily",
    permission: "pelelang",
    sideEffect: "read",
    description: "Ringkasan KPI harian.",
    backendEndpoint: "GET /api/reports/daily",
  },
];
