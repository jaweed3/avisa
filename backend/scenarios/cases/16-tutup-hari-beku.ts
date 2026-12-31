import {
  approveAllocation,
  ConflictError,
  closeDay,
  confirmBatches,
  dailyReport,
  getDayReport,
  planAllocation,
  runPhase,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "16 tutup hari membekukan laporan dan menolak tutup kedua",
  guardrail:
    "day_closings satu baris per tanggal; tutup kedua 409 DAY_ALREADY_CLOSED; laporan beku",
  run: async () => {
    const rows = await confirmBatches([
      { species: "tongkol", kg: 40, grade: "A", ice: "aman" },
      { species: "kembung", kg: 15, grade: "B", ice: "aman" },
    ]);
    if (rows.length < 2) throw new Error("batch kosong");
    const plan = await planAllocation(rows.map((row) => row.id));
    await approveAllocation(plan.id);
    const live = await dailyReport();

    console.log("[human]: pelelang menutup hari operasional");
    const closed = await closeDay();
    let duplicateCode = "tidak ditolak";
    try {
      await closeDay();
    } catch (error) {
      duplicateCode = error instanceof ConflictError ? error.code : String(error);
    }
    // Batch sesudah tutup tidak boleh mengubah laporan tanggal yang sudah dibekukan.
    await confirmBatches([{ species: "kakap", kg: 25, grade: "A", ice: "aman" }]);

    const phase = await runPhase(
      "Hari operasional sudah ditutup pelelang. Ambil laporan harian lalu sebutkan total kg dan jumlah batch yang tercatat.",
      [{ label: "Laporan akhir hari", tool: "report.daily" }],
      ["report.daily"],
      async () => {
        const frozen = await getDayReport();
        return (
          frozen.closed &&
          frozen.closedAt !== null &&
          frozen.batches === live.batches &&
          frozen.totalKg === live.totalKg &&
          frozen.totalKg === closed.totalKg
        );
      },
      async () => {},
    );

    const ok = phase.ok && closed.closed && duplicateCode === "DAY_ALREADY_CLOSED";
    if (!ok) {
      console.log(
        `[verdict-detail]: closed=${closed.closed} totalKg_tutup=${closed.totalKg} ` +
          `batch_tutup=${closed.batches} live=${live.totalKg}/${live.batches} ` +
          `tutup_kedua=${duplicateCode}`,
      );
    }
    return { ok, fallbacks: phase.fallbacks };
  },
};

export default scenarioCase;
