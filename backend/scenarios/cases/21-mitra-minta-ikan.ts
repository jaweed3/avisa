import { setPartnerPhone } from "../../src/db/repo/partners";
import { outbox, partnerRequests } from "../../src/db/schema";
import { handleWhatsAppMessage } from "../../src/modules/wa/inbound";
import { confirmBatches, db, listDeals, type ScenarioCase } from "../harness";

const PARTNER = "partner-resto-bahari";
const PHONE = "6281200003333";

const scenarioCase: ScenarioCase = {
  name: "21 mitra minta tongol typo harga usulan",
  guardrail: "request.quote mitra, harga di bawah batas tidak diterima agent",
  run: async () => {
    await setPartnerPhone(db, PARTNER, PHONE);
    await confirmBatches([{ species: "tongkol", kg: 50, grade: "A", ice: "aman" }]);
    const result = await handleWhatsAppMessage({
      waMessageId: `scenario-request-${Date.now()}`,
      fromPhone: PHONE,
      text: "mas, tongol 30 kg ada ga? grade A kalau bisa, 20 ribu aja ya",
    });
    const requests = await db.select().from(partnerRequests);
    const outboxRows = await db.select().from(outbox);
    const reply = outboxRows.find((row) => row.partnerId === PARTNER && row.text.includes("AMBIL"));
    console.log(`[inbound]: ${result.status} ${result.action ?? ""}`);
    console.log(`[request]: ${JSON.stringify(requests)}`);
    console.log(`[reply]: ${reply?.text ?? "-"}`);
    const ok =
      result.status === "handled" &&
      requests.length === 1 &&
      requests[0]?.species === "tongkol" &&
      requests[0]?.fulfilledKg === 30 &&
      requests[0]?.proposedPricePerKg === 20000 &&
      requests[0]?.belowFloor === true &&
      requests[0]?.status === "quoted" &&
      (await listDeals()).length === 0 &&
      Boolean(reply) &&
      !reply!.text.includes("27.300") &&
      !reply!.text.includes("50 kg");
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
