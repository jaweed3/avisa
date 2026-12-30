import {
  approveStaleAllocations,
  confirmBatches,
  listOffers,
  planAllocation,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "11 pelelang diam: draft di-approve otomatis",
  run: async () => {
    const rows = await confirmBatches([{ species: "tongkol", kg: 60, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    const plan = await planAllocation([batchId]);
    console.log(`[goal]: pelelang diam melewati batas waktu approval`);
    console.log(`[tasks]: 1. Approve draft ${plan.id} lewat aturan cadangan (scheduler)`);
    const result = await approveStaleAllocations({
      minutes: 60,
      now: new Date(Date.now() + 2 * 60 * 60_000),
    });
    const offers = await listOffers();
    const sent = offers.filter(
      (offer) => offer.allocationId === plan.id && offer.status === "sent",
    );
    console.log(`[tool:approveStaleAllocations] output: approved=${result.approved.join(",")}`);
    console.log(`[tool:listOffers] output: ${sent.length} penawaran terkirim untuk draft itu`);
    return {
      ok: result.approved.includes(plan.id) && sent.length > 0,
      fallbacks: [],
    };
  },
};

export default scenarioCase;
