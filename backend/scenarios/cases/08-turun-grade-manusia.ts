import {
  batches,
  db,
  downgradeBatch,
  eq,
  listOffers,
  runPhase,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "8 mutu jatuh: turun grade (keputusan manusia) lalu alihkan ke pengolah",
  run: async () => {
    const offer = await setupOffer("tongkol", 100, "A", "partner-resto-bahari");
    const batchId = offer.batchId;
    // Turun grade = keputusan mutu oleh manusia, bukan tool agent.
    console.log(
      `[human]: pelelang menurunkan grade batch ${batchId} (batch.downgrade bukan tool agent)`,
    );
    await downgradeBatch(batchId);
    return runPhase(
      `Grade batch ${batchId} sudah diturunkan pelelang ke B. Cek penawaran yang aktif dan laporkan ke pengolah mana jatahnya dialihkan.`,
      [{ label: "Lihat daftar penawaran", tool: "offers.list" }],
      ["offers.list"],
      async () => {
        const rows = await db.select().from(batches).where(eq(batches.id, batchId));
        const offers = await listOffers();
        return (
          rows[0]?.grade === "B" &&
          offers.some(
            (item) =>
              item.batchId === batchId &&
              item.partnerId.startsWith("partner-pengolah") &&
              item.status === "sent",
          )
        );
      },
      async () => {},
    );
  },
};

export default scenarioCase;
