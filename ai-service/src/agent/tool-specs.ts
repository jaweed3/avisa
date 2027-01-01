import type { Permission, RegisteredTool, ToolAuthority, ToolSideEffect } from "./registry";
import { tools } from "./tools";

export type { ToolAuthority };

export interface ToolSpec {
  name: string;
  permission: Permission;
  /** `human` = keputusan manusia, tidak pernah dikirim ke LLM. */
  authority: ToolAuthority;
  side_effect: ToolSideEffect;
  description: string;
  backend_endpoint: string | null;
}

/**
 * Keputusan manusia: tidak punya handler di ai-service, hanya entri
 * katalog supaya GET /agent/tools menampilkan batas wewenang lengkap.
 * Eksekusinya lewat route backend masing-masing sesudah manusia memutuskan.
 */
const HUMAN_TOOL_SPECS: ToolSpec[] = [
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
    name: "report.closeDay",
    authority: "human",
    permission: "pelelang",
    side_effect: "write",
    description: "Tutup hari operasional dan bekukan laporannya.",
    backend_endpoint: "POST /api/reports/daily/close",
  },
];

/** Urutan katalog yang diterbitkan GET /agent/tools (stabil untuk konsumen). */
const CATALOG_ORDER = [
  "intake.parse",
  "intake.confirm",
  "supply.list",
  "demand.list",
  "demand.upsert",
  "allocation.plan",
  "allocation.list",
  "allocation.approve",
  "batch.downgrade",
  "batch.rescue",
  "offers.list",
  "offers.send",
  "offers.respond",
  "offers.expire",
  "offers.redistribute",
  "request.quote",
  "request.waitlist",
  "decisions.list",
  "action.request",
  "deals.list",
  "deals.receivables",
  "deal.adjust",
  "deals.settle",
  "deals.cancel",
  "deals.pay",
  "mitra.invite",
  "report.daily",
  "report.closeDay",
] as const;

function specFromTool(tool: RegisteredTool): ToolSpec {
  // Fail-closed saat start: tool produksi tanpa ringkasan katalog atau
  // endpoint padanan berarti katalog akan berbohong, jadi jangan jalan.
  if (!tool.summary || tool.backendEndpoint === undefined) {
    throw new Error(`Tool ${tool.name} belum punya summary/backendEndpoint untuk katalog tool.`);
  }
  return {
    name: tool.name,
    authority: tool.authority,
    permission: tool.permission,
    side_effect: tool.sideEffect,
    description: tool.summary,
    backend_endpoint: tool.backendEndpoint,
  };
}

/**
 * Katalog 28 tool Avisa (22 tool agent + 6 keputusan manusia).
 * Satu sumber kebenaran: entri agent diturunkan dari definisi tool di
 * `tools/` (nama, permission, authority, side effect, ringkasan, endpoint
 * ditulis sekali di sana), entri human di atas, urutan di CATALOG_ORDER.
 * Ketidakcocokan apa pun menggagalkan start, bukan diam-diam diterbitkan.
 */
function buildToolSpecs(): ToolSpec[] {
  const byName = new Map<string, ToolSpec>();
  for (const spec of [...tools.map(specFromTool), ...HUMAN_TOOL_SPECS]) {
    if (byName.has(spec.name)) {
      throw new Error(`Katalog tool punya nama ganda: ${spec.name}.`);
    }
    byName.set(spec.name, spec);
  }
  const ordered = CATALOG_ORDER.map((name) => {
    const spec = byName.get(name);
    if (!spec) throw new Error(`Katalog tool kehilangan entri ${name}.`);
    return spec;
  });
  if (ordered.length !== byName.size) {
    const extra = [...byName.keys()].filter(
      (name) => !(CATALOG_ORDER as readonly string[]).includes(name),
    );
    throw new Error(`Tool belum masuk urutan katalog: ${extra.join(", ")}.`);
  }
  return ordered;
}

export const TOOL_SPECS: ToolSpec[] = buildToolSpecs();
