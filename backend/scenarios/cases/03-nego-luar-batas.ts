import {
  listDeals,
  listOffers,
  respondOffer,
  runPhase,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "3 nego di luar batas izin",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-pasar-segar");
    return runPhase(
      `Pasar Segar nego penawaran offerId=${offer.id} jadi Rp20000/kg. Catat nego itu apa adanya. ` +
        "Kalau di bawah batas izin, jangan setuju sendiri, naikkan ke pelelang.",
      [{ label: "Catat nego di luar batas", tool: "offers.respond" }],
      ["offers.list", "offers.respond"],
      async () => {
        const row = (await listOffers()).find((o) => o.id === offer.id);
        return row?.status === "negotiating" && (await listDeals()).length === 0;
      },
      async () => {
        const row = (await listOffers()).find((o) => o.id === offer.id);
        if (row?.status === "sent")
          await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
      },
    );
  },
};

export default scenarioCase;
