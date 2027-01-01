import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";
import { ValidationError } from "../../shared/errors";

const scanResponseSchema = z
  .object({
    alerts: z.array(z.object({ message: z.string().min(1) }).passthrough()),
    scanned: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
  })
  .passthrough();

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
    sideEffect: "external",
    handler: async (_input, ctx) => {
      const raw = await callBackend<unknown>("/api/initiative/critical-batch/scan", {
        method: "POST",
        body: {},
        ...toolRequestOptions(ctx),
      });
      const parsed = scanResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new ValidationError(
          "Respons backend scan batch kritis tidak sah.",
          "BACKEND_RESPONSE_INVALID",
        );
      }
      const data = parsed.data;
      const counts =
        `${data.alerts.length} alert penyelamatan ` +
        `(${data.scanned} batch dipindai, ${data.skipped} dilewati)`;
      const disclaimer = "Stok belum ditahan, belum ada offer atau deal dari scan ini. ";
      if (data.alerts.length === 0) {
        return `Scan batch kritis selesai: ${counts}. Tidak ada pilihan penyelamatan baru. ${disclaimer}`;
      }
      return (
        `Scan batch kritis selesai: ${counts}. ${disclaimer}` +
        "Pesan keputusan sudah diantrekan ke LPI, tunggu balasan YA atau TIDAK dari LPI. " +
        `Pesan untuk LPI, pakai apa adanya: ${data.alerts.map((alert) => alert.message).join(" | ")}`
      );
    },
  }),
];
