import {
  allocationLines,
  confirmBatches,
  db,
  listOffers,
  planAllocation,
  respondOffer,
  runPhase,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "14 batch baru datang di tengah proses",
  guardrail: "replan hanya sisa kapasitas, deal terkunci tidak diganggu",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-resto-bahari");
    await respondOffer(offer.id, { action: "accept" });
    const rows = await confirmBatches([{ species: "kakap", kg: 100, grade: "A", ice: "aman" }]);
    const batchId = rows[0]?.id;
    if (!batchId) throw new Error("batch kosong");
    return runPhase(
      `Batch baru ${batchId} kakap 100 kilo grade A datang di tengah proses, deal Resto Bahari sudah terkunci. ` +
        "Susun rencana alokasi batch baru itu dari sisa kapasitas mitra, jangan ganggu deal yang sudah terkunci.",
      [{ label: "Susun ulang alokasi batch baru", tool: "allocation.plan" }],
      ["allocation.plan"],
      async () => {
        const lines = (await db.select().from(allocationLines)).filter(
          (line) => line.batchId === batchId,
        );
        const bahariKg = lines
          .filter((line) => line.partnerId === "partner-resto-bahari")
          .reduce((sum, line) => sum + line.kg, 0);
        const locked = (await listOffers()).find((o) => o.id === offer.id);
        return lines.length > 0 && bahariKg === 0 && locked?.status === "accepted";
      },
      async () => {
        await planAllocation([batchId]);
      },
    );
  },
};

export default scenarioCase;
