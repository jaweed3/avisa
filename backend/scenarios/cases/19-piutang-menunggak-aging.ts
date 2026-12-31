import {
  dailyReport,
  db,
  deals,
  eq,
  listDeals,
  respondOffer,
  runPhase,
  settleDeal,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "19 piutang menunggak: aging per mitra di daftar deal dan laporan harian",
  guardrail: "DEAL_OVERDUE_DAYS: payment_status paid/outstanding/overdue dan piutang per mitra",
  run: async () => {
    const agingOffer = await setupOffer("tongkol", 20, "A", "partner-resto-bahari");
    const agingAccepted = await respondOffer(agingOffer.id, { action: "accept" });
    if (agingAccepted.status !== "accepted") throw new Error("deal menunggak tidak terkunci");
    const agingDeal = agingAccepted.deal;
    const partial = Math.round(agingDeal.receivable / 2);
    await settleDeal(agingDeal.id, agingDeal.kg, partial);

    // 50 kg supaya kapasitas Resto Bahari habis dan sebagian jatah jatuh ke Resto Layar.
    const paidOffer = await setupOffer("kembung", 50, "A", "partner-resto-layar");
    const paidAccepted = await respondOffer(paidOffer.id, { action: "accept" });
    if (paidAccepted.status !== "accepted") throw new Error("deal lunas tidak terkunci");
    await settleDeal(paidAccepted.deal.id, paidAccepted.deal.kg, paidAccepted.deal.receivable);

    // Deal belum lunas itu dibuat 2 hari 1 jam lalu: lewat ambang 1 hari, menunggak 2 hari.
    await db
      .update(deals)
      .set({ createdAt: new Date(Date.now() - (2 * 24 * 60 + 60) * 60_000) })
      .where(eq(deals.id, agingDeal.id));
    return runPhase(
      "Cek daftar deal dan laporan harian. Sebutkan mitra yang menunggak beserta jumlah piutangnya.",
      [
        { label: "Lihat daftar deal", tool: "deals.list" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["deals.list", "report.daily"],
      async () => {
        const view = (await listDeals()).find((row) => row.id === agingDeal.id);
        const paidView = (await listDeals()).find((row) => row.id === paidAccepted.deal.id);
        const report = await dailyReport();
        const row = report.receivables.find((item) => item.partnerId === agingDeal.partnerId);
        return (
          view?.paymentStatus === "overdue" &&
          view.overdueDays === 2 &&
          view.outstanding === agingDeal.receivable - partial &&
          paidView?.paymentStatus === "paid" &&
          paidView.outstanding === 0 &&
          row?.status === "overdue" &&
          row.overdueAmount === agingDeal.receivable - partial &&
          row.overdueDeals === 1
        );
      },
      async () => {},
    );
  },
};

export default scenarioCase;
