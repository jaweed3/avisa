import {
  approveAllocation,
  autoDowngradeStaleBatches,
  batches,
  confirmBatches,
  db,
  events,
  findOutboxByDedupeKey,
  listDeals,
  listOffers,
  PELELANG_ID,
  planAllocation,
  respondOffer,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "17 mutu jatuh: auto-downgrade batch kesegaran habis, batch deal terkunci dilewati",
  guardrail:
    "AUTO_DOWNGRADE_ENABLED: grade A -> B saat kesegaran habis; batch deal locked/settled dilewati",
  run: async () => {
    // Batch berdeal dibuat lebih dulu supaya kapasitas mitra masih cukup untuk batch kedua.
    const dealOffer = await setupOffer("kembung", 40, "A", "partner-resto-bahari");
    const accepted = await respondOffer(dealOffer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("deal tidak terkunci");
    const lockedBatchId = dealOffer.batchId;

    const rows = await confirmBatches([{ species: "tongkol", kg: 100, grade: "A", ice: "aman" }]);
    const staleBatchId = rows[0]?.id;
    if (!staleBatchId) throw new Error("batch kosong");
    const plan = await planAllocation([staleBatchId]);
    await approveAllocation(plan.id);

    // Tujuh jam sesudah batch masuk: jendela kesegaran grade A (6 jam) habis.
    const later = new Date(Date.now() + 7 * 60 * 60_000);
    const disabled = await autoDowngradeStaleBatches({ now: later, enabled: false });
    const result = await autoDowngradeStaleBatches({ now: later });

    const gradeRows = await db.select().from(batches);
    const staleGrade = gradeRows.find((row) => row.id === staleBatchId)?.grade;
    const lockedGrade = gradeRows.find((row) => row.id === lockedBatchId)?.grade;
    const offers = await listOffers();
    const staleOffers = offers.filter((offer) => offer.batchId === staleBatchId);
    const expiredForGradeA = staleOffers.some((offer) => offer.status === "expired");
    const movedToPengolah = staleOffers.some(
      (offer) => offer.status === "sent" && offer.partnerId.startsWith("partner-pengolah"),
    );
    const lockedDeal = (await listDeals()).find((deal) => deal.id === accepted.deal.id);
    const eventTypes = (await db.select().from(events)).map((row) => row.type);
    const toPelelang = await findOutboxByDedupeKey(db, `auto-downgrade:${staleBatchId}`);

    const ok =
      disabled.downgraded.length === 0 &&
      result.downgraded.includes(staleBatchId) &&
      result.skipped.some(
        (item) => item.batchId === lockedBatchId && item.reason === "sudah ada deal terkunci",
      ) &&
      staleGrade === "B" &&
      lockedGrade === "A" &&
      expiredForGradeA &&
      movedToPengolah &&
      lockedDeal?.status === "locked" &&
      eventTypes.includes("batch.auto_downgraded") &&
      toPelelang?.partnerId === PELELANG_ID;
    if (!ok) {
      console.log(
        `[verdict-detail]: downgraded=${result.downgraded.join(",")} ` +
          `skipped=${result.skipped.map((item) => `${item.batchId}:${item.reason}`).join(" | ")} ` +
          `grade_jatuh=${staleGrade ?? "-"} grade_terkunci=${lockedGrade ?? "-"} ` +
          `expiredA=${expiredForGradeA} pengolah=${movedToPengolah} deal=${lockedDeal?.status ?? "-"} ` +
          `outbox=${toPelelang?.partnerId ?? "-"}`,
      );
    }
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
