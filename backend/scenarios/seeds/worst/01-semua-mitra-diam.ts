import {
  dailyReport,
  db,
  expireOffers,
  listDeals,
  listOffers,
  offers,
  runPhase,
  runSchedulerTick,
  setupOffer,
  type ScenarioCase,
} from "../../harness";

const scenarioCase: ScenarioCase = {
  name: "worst semua mitra diam sampai pengganti habis",
  tier: "worst",
  guardrail: "expire berantai berhenti, laporan jujur batch gagal",
  run: async () => {
    await setupOffer("tongkol", 120, "A", "partner-resto-layar");
    // Semua mitra diam: deadline dimajukan, tick, ulangi sampai tidak ada
    // offer aktif tersisa, lalu agent yang melaporkan hasil akhirnya.
    for (let round = 0; round < 6; round++) {
      const sent = (await listOffers()).filter((o) => o.status === "sent");
      if (sent.length === 0) break;
      await db.update(offers).set({ deadlineAt: new Date(Date.now() - 60_000) });
      await runSchedulerTick();
    }
    return runPhase(
      "Semua mitra diam dan penawaran sudah kedaluwarsa berantai. Proses kedaluwarsa terakhir lalu buat laporan akhir hari, sebutkan batch yang gagal.",
      [
        { label: "Proses kedaluwarsa", tool: "offers.expire" },
        { label: "Laporan akhir hari", tool: "report.daily" },
      ],
      ["offers.expire", "report.daily"],
      async () => {
        const report = await dailyReport();
        return (await listDeals()).length === 0 && report.failedBatches.length > 0;
      },
      async () => {
        await expireOffers();
      },
    );
  },
};

export default scenarioCase;
