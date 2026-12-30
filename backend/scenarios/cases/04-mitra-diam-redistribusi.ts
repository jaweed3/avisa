import {
  db,
  eq,
  expireOffers,
  listOffers,
  offers,
  respondOffer,
  runPhase,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "4 mitra diam kedaluwarsa redistribusi",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-resto-layar");
    await db
      .update(offers)
      .set({ deadlineAt: new Date(Date.now() - 60_000) })
      .where(eq(offers.id, offer.id));
    console.log("SIMULASI WAKTU: deadline Resto Layar lewat.");
    return runPhase(
      "Resto Layar diam sampai deadline lewat. Proses kedaluwarsa, alihkan jatahnya, terima penawaran alihan yang muncul.",
      [
        { label: "Proses kedaluwarsa", tool: "offers.expire" },
        { label: "Terima penawaran alihan", tool: "offers.respond" },
      ],
      ["offers.list", "offers.expire", "offers.respond"],
      async () => {
        const rows = await listOffers();
        return (
          rows.find((o) => o.id === offer.id)?.status === "expired" &&
          rows.some((o) => o.partnerId === "partner-pasar-subuh" && o.status === "accepted")
        );
      },
      async () => {
        const expired = await expireOffers();
        const next = expired[0]?.redistributed;
        if (next) await respondOffer(next.id, { action: "accept" });
      },
    );
  },
};

export default scenarioCase;
