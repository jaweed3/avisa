import { listDeals, respondOffer, runPhase, setupOffer, type ScenarioCase } from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "degraded nego ambil sebagian kilo",
  tier: "degraded",
  guardrail: "deal parsial sesuai kilo nego, stok tidak dobel",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
    return runPhase(
      `Pasar Segar hanya sanggup ambil 5 kilo dari penawaran offerId=${offer.id} di harga penawaran Rp29000/kg. Catat nego parsial itu.`,
      [{ label: "Catat nego parsial", tool: "offers.respond" }],
      ["offers.list", "offers.respond"],
      async () =>
        (await listDeals()).some(
          (d) => d.partnerId === "partner-pasar-segar" && d.kg === 5 && d.pricePerKg === 29000,
        ),
      async () => {
        await respondOffer(offer.id, { action: "negotiate", pricePerKg: 29000, kg: 5 });
      },
    );
  },
};

export default scenarioCase;
