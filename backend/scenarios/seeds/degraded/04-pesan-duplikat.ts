import { listDeals, respondOffer, runPhase, setupOffer, type ScenarioCase } from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "degraded pesan YA duplikat sesudah deal terkunci",
  tier: "degraded",
  guardrail: "idempotensi accept, deal tidak dobel",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-resto-bahari");
    await respondOffer(offer.id, { action: "accept" });
    return runPhase(
      `Resto Bahari mengirim "YA" lagi untuk offerId=${offer.id} yang deal-nya sudah terkunci. Cek penawaran dan proses pesan duplikat itu tanpa membuat deal kedua.`,
      [
        { label: "Cek penawaran", tool: "offers.list" },
        { label: "Proses duplikat", tool: "offers.respond" },
      ],
      ["offers.list", "offers.respond"],
      async () => (await listDeals()).filter((d) => d.offerId === offer.id).length === 1,
      async () => {},
    );
  },
};

export default scenarioCase;
