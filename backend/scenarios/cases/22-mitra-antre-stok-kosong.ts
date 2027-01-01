import { setPartnerPhone } from "../../src/db/repo/partners";
import { outbox, partnerWaitlist } from "../../src/db/schema";
import { handleWhatsAppMessage } from "../../src/modules/wa/inbound";
import { db, listDeals, type ScenarioCase } from "../harness";

const PARTNER = "partner-resto-bahari";
const PHONE = "6281200004444";

const scenarioCase: ScenarioCase = {
  name: "22 mitra antre tongkol stok kosong",
  guardrail: "request.waitlist hanya sesudah mitra setuju antre, tanpa janji stok",
  run: async () => {
    await setPartnerPhone(db, PARTNER, PHONE);
    const result = await handleWhatsAppMessage({
      waMessageId: `scenario-waitlist-${Date.now()}`,
      fromPhone: PHONE,
      text: "mas, tongkol 30 kg ada ga? kalau kosong kabari aja ya, saya antre grade A",
    });
    const queue = await db.select().from(partnerWaitlist);
    const outboxRows = await db.select().from(outbox);
    const reply = outboxRows.find(
      (row) => row.partnerId === PARTNER && row.text.toLowerCase().includes("antre"),
    );
    console.log(`[inbound]: ${result.status} ${result.action ?? ""}`);
    console.log(`[waitlist]: ${JSON.stringify(queue)}`);
    console.log(`[reply]: ${reply?.text ?? "-"}`);
    const ok =
      result.status === "handled" &&
      queue.length === 1 &&
      queue[0]?.partnerId === PARTNER &&
      queue[0]?.species === "tongkol" &&
      queue[0]?.grade === "A" &&
      queue[0]?.remainingKg === 30 &&
      queue[0]?.status === "waiting" &&
      (await listDeals()).length === 0 &&
      Boolean(reply) &&
      !reply!.text.includes("**") &&
      !reply!.text.includes("27.300");
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
