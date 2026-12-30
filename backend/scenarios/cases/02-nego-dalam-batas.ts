import { listDeals, respondOffer, runPhase, setupOffer, type ScenarioCase } from "../harness";

const scenarioCase: ScenarioCase = {
  name: "2 nego dalam batas izin",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
    return runPhase(
      `Pasar Segar nego penawaran offerId=${offer.id} jadi Rp27000/kg. Jawab nego itu, terima kalau dalam batas izin.`,
      [{ label: "Jawab nego dalam batas", tool: "offers.respond" }],
      ["offers.list", "offers.respond"],
      async () => (await listDeals()).some((d) => d.pricePerKg === 27000),
      async () => {
        await respondOffer(offer.id, { action: "negotiate", pricePerKg: 27000 });
      },
    );
  },
};

export default scenarioCase;
