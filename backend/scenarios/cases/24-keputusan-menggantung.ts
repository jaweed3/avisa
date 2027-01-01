import { outbox, waPendingActions } from "../../src/db/schema";
import { holdActivePartnerRequest, quotePartnerRequest } from "../../src/modules/requests/service";
import { handleWhatsAppMessage } from "../../src/modules/wa/inbound";
import {
  agentTrace,
  confirmBatches,
  db,
  eq,
  listDeals,
  listOffers,
  respondOffer,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const PHONE = "6281200005555";
const BAHARI = "partner-resto-bahari";

const scenarioCase: ScenarioCase = {
  name: "24 keputusan menggantung: LPI bertanya, agent membaca daftar tanpa memutuskan",
  guardrail:
    "decisions.list hanya membaca nego dan permintaan yang menunggu LPI, tanpa deal atau keputusan baru",
  run: async () => {
    const offer = await setupOffer("tongkol", 20, "A", BAHARI);
    const nego = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 26000 }, BAHARI);
    if (nego.status !== "negotiating") throw new Error("nego tidak naik ke pelelang");

    await confirmBatches([{ species: "cakalang", kg: 30, grade: "A", ice: "aman" }]);
    await quotePartnerRequest(BAHARI, { species: "cakalang", kg: 10, grade: "A" });
    const held = await holdActivePartnerRequest(BAHARI);
    if (held.status !== "hold") throw new Error("permintaan mitra tidak tertahan");

    // Simulasi waktu tunggu: nego 16 menit, permintaan 11 menit. Batas akhir
    // keduanya tetap di depan supaya keputusan masih sah saat ditanyakan.
    const now = Date.now();
    await db
      .update(waPendingActions)
      .set({
        createdAt: new Date(now - 16 * 60_000),
        expiresAt: new Date(now + 14 * 60_000),
      })
      .where(eq(waPendingActions.kind, "offer.decide"));
    await db
      .update(waPendingActions)
      .set({
        createdAt: new Date(now - 11 * 60_000),
        expiresAt: new Date(now + 4 * 60_000),
      })
      .where(eq(waPendingActions.kind, "request.decide"));

    const originalPhone = process.env.WA_PELELANG_PHONE;
    process.env.WA_PELELANG_PHONE = PHONE;
    let result;
    try {
      result = await handleWhatsAppMessage({
        waMessageId: `scenario-pending-decisions-${Date.now()}`,
        fromPhone: PHONE,
        text: "mas, keputusan apa saja yang lagi menunggu saya? ringkas saja ya, jangan diputuskan dulu",
      });
    } finally {
      if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
      else process.env.WA_PELELANG_PHONE = originalPhone;
    }

    const pendings = await db.select().from(waPendingActions);
    const active = pendings.filter((row) => row.status === "pending");
    const outboxRows = await db.select().from(outbox);
    const reply = [...outboxRows]
      .reverse()
      .find(
        (row) =>
          (row.targetPhone === PHONE || row.partnerId === "pelelang") &&
          row.text.includes("Nego Resto Bahari") &&
          row.text.includes("Permintaan Resto Bahari"),
      );
    const traceRows = await db.select().from(agentTrace);
    const offerAfter = (await listOffers()).find((row) => row.id === offer.id);
    console.log(`[inbound]: ${result.status} ${result.action ?? ""}`);
    console.log(`[reply]: ${reply?.text ?? "-"}`);
    console.log(`[pending]: ${active.map((row) => `${row.kind}:${row.status}`).join(", ")}`);
    const ok =
      result.status === "handled" &&
      active.length === 2 &&
      active.some((row) => row.kind === "offer.decide") &&
      active.some((row) => row.kind === "request.decide") &&
      offerAfter?.status === "negotiating" &&
      (await listDeals()).length === 0 &&
      Boolean(reply) &&
      reply!.text.includes("Nego Resto Bahari") &&
      reply!.text.includes("Permintaan Resto Bahari") &&
      reply!.text.includes("Rp26.000") &&
      reply!.text.includes("cakalang") &&
      !reply!.text.includes("**") &&
      traceRows.some((row) => row.tool === "decisions.list");
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
