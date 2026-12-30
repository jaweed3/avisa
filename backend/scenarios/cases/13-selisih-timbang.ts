import {
  dailyReport,
  listDeals,
  respondOffer,
  runPhase,
  settleDeal,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "13 selisih timbang mengoreksi piutang",
  guardrail: "settle keputusan manusia, piutang ikut kilo aktual",
  run: async () => {
    const offer = await setupOffer("tongkol", 30, "A", "partner-resto-bahari");
    const accepted = await respondOffer(offer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("deal tidak terkunci");
    const deal = accepted.deal;
    // Manusia menimbang ulang: 30 kg di kertas, 27 kg aktual, dibayar penuh
    // sesuai kilo aktual. Agent hanya melaporkan hasil koreksinya.
    await settleDeal(deal.id, 27, 27 * deal.pricePerKg);
    return runPhase(
      `Deal ${deal.id} Resto Bahari ditimbang ulang manusia: 27 kilo aktual dari 30 kilo, sudah dibayar penuh sesuai kilo aktual. ` +
        "Lihat daftar deal lalu laporan akhir hari, sebutkan piutang terkoreksinya.",
      [
        { label: "Lihat daftar deal", tool: "deals.list" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["deals.list", "report.daily"],
      async () => {
        const row = (await listDeals()).find((d) => d.id === deal.id);
        const report = await dailyReport();
        return (
          row?.actualKg === 27 &&
          row.receivable === 27 * deal.pricePerKg &&
          report.outstandingReceivable === 0
        );
      },
      async () => {},
    );
  },
};

export default scenarioCase;
