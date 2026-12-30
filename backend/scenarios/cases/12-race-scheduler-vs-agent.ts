import {
  db,
  eq,
  listOffers,
  offers,
  respondOffer,
  runPhase,
  runSchedulerTick,
  setupOffer,
  type ScenarioCase,
} from "../harness";

/**
 * Race yang bikin demo fase 3 fallback pada 2026-12-30: scheduler expire
 * offer duluan sebelum agent sempat memanggil offers.expire. Agent harus
 * tetap melihat offer alihan (dari output offers.expire / offers.list
 * segar) dan menerimanya, tanpa fallback.
 */
const scenarioCase: ScenarioCase = {
  name: "12 race scheduler expire duluan, agent tetap terima alihan",
  run: async () => {
    const offer = await setupOffer("tongkol", 120, "A", "partner-resto-layar");
    await db
      .update(offers)
      .set({ deadlineAt: new Date(Date.now() - 60_000) })
      .where(eq(offers.id, offer.id));
    const tick = await runSchedulerTick();
    console.log(
      `SIMULASI RACE: tick scheduler manual sebelum agent jalan, expired=${tick.expired} redistributed=${tick.redistributed}.`,
    );
    return runPhase(
      "Resto Layar diam sampai deadline lewat dan penawarannya mungkin sudah diproses scheduler. " +
        "Proses kedaluwarsa, terima penawaran alihan yang muncul.",
      [
        { label: "Proses kedaluwarsa", tool: "offers.expire" },
        { label: "Terima penawaran alihan", tool: "offers.respond" },
      ],
      ["offers.list", "offers.expire", "offers.respond"],
      async () => {
        const rows = await listOffers();
        return (
          rows.find((o) => o.id === offer.id)?.status === "expired" &&
          rows.some((o) => o.partnerId === "partner-pasar-subuh" && o.status === "accepted")
        );
      },
      async () => {
        const next = (await listOffers()).find(
          (o) => o.partnerId === "partner-pasar-subuh" && o.status === "sent",
        );
        if (next) await respondOffer(next.id, { action: "accept" });
      },
    );
  },
};

export default scenarioCase;
