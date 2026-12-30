import {
  cancelDeal,
  listDeals,
  respondOffer,
  runPhase,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "7 batal ambil (keputusan manusia) mengoreksi stok dan piutang",
  run: async () => {
    const offer = await setupOffer("tongkol", 200, "A", "partner-pasar-segar");
    const accepted = await respondOffer(offer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("accept gagal, deal tidak terkunci");
    const dealId = accepted.deal.id;
    // Batal ambil = keputusan manusia: tidak pernah jadi tool agent.
    console.log(`[human]: pelelang membatalkan deal ${dealId} (deals.cancel bukan tool agent)`);
    await cancelDeal(dealId, "mitra tidak jadi ambil");
    return runPhase(
      `Deal ${dealId} sudah dibatalkan pelelang. Cek daftar deal lalu laporkan sisa stok dan piutang.`,
      [
        { label: "Lihat daftar deal", tool: "deals.list" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["deals.list", "report.daily"],
      async () => {
        const deal = (await listDeals()).find((item) => item.id === dealId);
        return deal?.status === "cancelled" && deal.receivable === 0;
      },
      async () => {},
    );
  },
};

export default scenarioCase;
