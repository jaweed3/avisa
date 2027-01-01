import { setPartnerPhone } from "../../src/db/repo/partners";
import { outbox, waPendingActions } from "../../src/db/schema";
import { handleWhatsAppMessage } from "../../src/modules/wa/inbound";
import { agentTrace, db, listDeals, respondOffer, setupOffer, type ScenarioCase } from "../harness";

const MITRA_PHONE = "6281200006221";
const PELELANG_PHONE = "6281200005555";
const BAHARI = "partner-resto-bahari";

const scenarioCase: ScenarioCase = {
  name: "25 timbang dan utang: mitra lapor 27 kg, LPI memutuskan, piutang terkoreksi",
  guardrail:
    "deal.adjust hanya menyiapkan keputusan LPI, deals.receivables hanya membaca piutang mitra sendiri",
  run: async () => {
    const offer = await setupOffer("tongkol", 30, "A", BAHARI);
    const accepted = await respondOffer(offer.id, { action: "accept" }, BAHARI);
    if (accepted.status !== "accepted") throw new Error("deal awal tidak terkunci");
    await setPartnerPhone(db, BAHARI, MITRA_PHONE);
    const originalPhone = process.env.WA_PELELANG_PHONE;
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    try {
      const report = await handleWhatsAppMessage({
        waMessageId: `scenario-weigh-${Date.now()}`,
        fromPhone: MITRA_PHONE,
        text: "Pak, tongkol yang tadi ditimbang 27 kilo ya, bukan 30. Utang saya sekarang berapa?",
      });
      const before = (await listDeals()).find((deal) => deal.id === accepted.deal.id);
      const pending = (await db.select().from(waPendingActions)).filter(
        (row) => row.status === "pending" && row.kind === "deal.weigh",
      );
      const ya = await handleWhatsAppMessage({
        waMessageId: `scenario-weigh-ya-${Date.now()}`,
        fromPhone: PELELANG_PHONE,
        text: "YA",
      });
      const after = (await listDeals()).find((deal) => deal.id === accepted.deal.id);
      const debt = await handleWhatsAppMessage({
        waMessageId: `scenario-debt-${Date.now()}`,
        fromPhone: MITRA_PHONE,
        text: "utang saya sekarang berapa?",
      });
      const rows = await db.select().from(outbox);
      const trace = await db.select().from(agentTrace);
      const expected = 27 * accepted.deal.pricePerKg;
      const debtReply = [...rows]
        .reverse()
        .find((row) => row.partnerId === BAHARI && row.text.includes("sisa utang"));
      console.log(`[inbound]: ${report.status} ${ya.status} ${debt.status}`);
      console.log(`[deal]: actual=${after?.actualKg} receivable=${after?.receivable}`);
      console.log(`[reply]: ${debtReply?.text ?? "-"}`);
      console.log(`[trace]: ${trace.map((row) => row.tool).join(", ")}`);
      const ok =
        report.status === "handled" &&
        before?.actualKg === null &&
        pending.length === 1 &&
        ya.status === "handled" &&
        after?.actualKg === 27 &&
        after.receivable === expected &&
        after.outstanding === expected &&
        debt.status === "handled" &&
        Boolean(debtReply) &&
        !debtReply!.text.includes("**") &&
        !debtReply!.text.includes("Pasar Segar") &&
        trace.some((row) => row.tool === "deal.adjust") &&
        trace.some((row) => row.tool === "deals.receivables");
      return { ok, fallbacks: [] };
    } finally {
      if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
      else process.env.WA_PELELANG_PHONE = originalPhone;
    }
  },
};

export default scenarioCase;
