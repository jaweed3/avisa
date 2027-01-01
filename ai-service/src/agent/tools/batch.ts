import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface CriticalBatchAlert {
  id: string;
  batch_id: string;
  species: string;
  grade: string;
  free_kg: number;
  remaining_minutes: number;
  partner_id: string;
  partner_name: string;
  kg: number;
  price_per_kg: number;
  subtotal: number;
  downgrade: boolean;
  below_floor: boolean;
  status: string;
  message: string;
}

interface CriticalBatchScanResult {
  alerts: CriticalBatchAlert[];
  scanned: number;
  skipped: number;
}

function summarizeAlert(alert: CriticalBatchAlert): string {
  return (
    `alertId=${alert.id} batchId=${alert.batch_id} ${alert.species} grade=${alert.grade} ` +
    `sisaBebas=${alert.free_kg}kg sisaSegar=${alert.remaining_minutes}menit ` +
    `usulKe=${alert.partner_name} ${alert.kg}kg Rp${alert.price_per_kg}/kg ` +
    `subtotal=Rp${alert.subtotal} turunGrade=${alert.downgrade ? "ya" : "tidak"} ` +
    `status=${alert.status}`
  );
}

/**
 * Penyelamatan batch kritis khusus pelelang: backend memindai sisa batch yang
 * mau turun mutu, menyusun pilihan penyelamatan, dan mengantrekan pesan
 * keputusan ke LPI. Alert bukan offer dan bukan deal: stok belum ditahan dan
 * keputusan YA/TIDAK tetap di LPI.
 */
export const batchTools: AnyTool[] = [
  defineTool({
    name: "batch.rescue",
    description:
      "Khusus pelelang: pindai sisa batch kritis yang mau turun mutu dan susun pilihan " +
      "penyelamatannya. Panggil bila pelelang bertanya sisa ikan kritis, batch yang mau " +
      "turun mutu, atau minta usulan penyelamatan sisa ikan; jangan menjawab dari ingatan " +
      "atau riwayat dan jangan mengarang mitra, harga, atau kilo. Tool ini hanya menyusun " +
      "pilihan dan mengantrekan pesan keputusan ke LPI: stok belum ditahan, belum ada offer " +
      "atau deal, dan keputusan YA atau TIDAK tetap di LPI. Sampaikan message hasil tool " +
      "apa adanya, tanpa menampilkan batas harga internal, dan jangan mengaku sudah " +
      "menawarkan ke mitra atau mengunci deal.",
    input: z.object({}).strict(),
    parameters: obj({}, []),
    permission: "pelelang",
    authority: "agent",
    sideEffect: "write",
    idempotencyKey: () => "critical-batch-scan",
    handler: async (_input, ctx) => {
      const data = await callBackend<CriticalBatchScanResult>(
        "/api/initiative/critical-batch/scan",
        {
          method: "POST",
          body: {},
          ...toolRequestOptions(ctx),
        },
      );
      const counts =
        `${data.alerts.length} alert penyelamatan ` +
        `(${data.scanned} batch dipindai, ${data.skipped} dilewati)`;
      const disclaimer = "Stok belum ditahan, belum ada offer atau deal dari scan ini. ";
      if (data.alerts.length === 0) {
        return `Scan batch kritis selesai: ${counts}. Tidak ada pilihan penyelamatan baru. ${disclaimer}`;
      }
      const [primary, ...rest] = data.alerts;
      const otherAlerts = rest.length ? ` Alert lain: ${rest.map(summarizeAlert).join("; ")}.` : "";
      const otherMessages = rest.length
        ? ` Pesan alert lain: ${rest.map((alert) => alert.message).join(" | ")}`
        : "";
      return (
        `Scan batch kritis selesai: ${counts}. Pilihan utama: ${summarizeAlert(primary!)}.` +
        `${otherAlerts} ${disclaimer}` +
        `Pesan keputusan sudah diantrekan ke LPI, tunggu balasan YA atau TIDAK dari LPI. ` +
        `Pesan untuk LPI, pakai apa adanya: ${primary!.message}${otherMessages}`
      );
    },
  }),
];
