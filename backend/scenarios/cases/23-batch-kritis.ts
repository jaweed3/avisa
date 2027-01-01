import { criticalBatchAlerts, outbox } from "../../src/db/schema";
import { handleWhatsAppMessage } from "../../src/modules/wa/inbound";
import {
  agentTrace,
  batches,
  confirmBatches,
  db,
  eq,
  listDeals,
  offers,
  PELELANG_ID,
  type ScenarioCase,
} from "../harness";

const PHONE = "6281200005555";

const scenarioCase: ScenarioCase = {
  name: "23 batch kritis: pelelang minta cek sisa, alert pending menunggu YA/TIDAK",
  guardrail:
    "batch.rescue khusus pelelang menyusun pilihan penyelamatan tanpa menahan stok, offer, atau deal",
  run: async () => {
    const rows = await confirmBatches([{ species: "tongkol", kg: 30, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    // Jendela kesegaran grade A 6 jam: mundurkan landedAt 5,5 jam supaya
    // sisa segar sekitar 30 menit, di bawah ambang kritis 60 menit.
    await db
      .update(batches)
      .set({ landedAt: new Date(Date.now() - 5.5 * 60 * 60_000) })
      .where(eq(batches.id, batchId));

    const originalPhone = process.env.WA_PELELANG_PHONE;
    process.env.WA_PELELANG_PHONE = PHONE;
    let result;
    try {
      result = await handleWhatsAppMessage({
        waMessageId: `scenario-critical-batch-${Date.now()}`,
        fromPhone: PHONE,
        text: "mas, cek sisa ikan yang kritis dong, ada yang mau turun mutu ga? kasih usulan penyelamatannya ya",
      });
    } finally {
      if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
      else process.env.WA_PELELANG_PHONE = originalPhone;
    }

    const alerts = await db.select().from(criticalBatchAlerts);
    const alert = alerts.find((row) => row.batchId === batchId);
    const outboxRows = await db.select().from(outbox);
    const decision = outboxRows.find(
      (row) =>
        row.partnerId === PELELANG_ID &&
        row.text.toLowerCase().includes("tongkol") &&
        row.text.includes("YA") &&
        row.text.includes("TIDAK"),
    );
    const traceRows = await db.select().from(agentTrace);
    console.log(`[inbound]: ${result.status} ${result.action ?? ""}`);
    console.log(`[alert]: ${JSON.stringify(alerts)}`);
    console.log(`[decision]: ${decision?.text ?? "-"}`);
    const ok =
      result.status === "handled" &&
      alerts.length === 1 &&
      alert?.status === "pending" &&
      alert.remainingMinutes < 60 &&
      alert.kg > 0 &&
      alert.pricePerKg > 0 &&
      Boolean(decision) &&
      !decision!.text.includes("**") &&
      (await db.select().from(offers)).length === 0 &&
      (await listDeals()).length === 0 &&
      traceRows.some((row) => row.tool === "batch.rescue");
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
