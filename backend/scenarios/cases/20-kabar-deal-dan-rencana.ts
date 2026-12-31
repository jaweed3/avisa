import {
  cancelDeal,
  db,
  findOutboxByDedupeKey,
  PELELANG_ID,
  respondOffer,
  settleDeal,
  setupOffer,
  type ScenarioCase,
} from "../harness";

const scenarioCase: ScenarioCase = {
  name: "20 kabar deal dan rencana alokasi sampai ke mitra dan pelelang",
  guardrail:
    "outbox: rencana alokasi minta approval; deal terkunci, settle, dan batal kabari mitra + pelelang",
  run: async () => {
    const firstOffer = await setupOffer("tongkol", 10, "A", "partner-resto-bahari");
    const planned = await findOutboxByDedupeKey(
      db,
      `allocation-planned:${firstOffer.allocationId}`,
    );
    const accepted = await respondOffer(firstOffer.id, { action: "accept" });
    if (accepted.status !== "accepted") throw new Error("deal tidak terkunci");
    const deal = accepted.deal;
    const lockedPartner = await findOutboxByDedupeKey(db, `deal:${deal.id}`);
    const lockedPelelang = await findOutboxByDedupeKey(db, `deal-locked-pelelang:${deal.id}`);

    await settleDeal(deal.id, deal.kg, deal.receivable);
    const settledPartner = await findOutboxByDedupeKey(db, `deal-settled:${deal.id}`);
    const settledPelelang = await findOutboxByDedupeKey(db, `deal-settled-pelelang:${deal.id}`);

    // 100 kg supaya kapasitas Resto Bahari penuh dan sebagian jatah jatuh ke Resto Layar.
    const cancelOffer = await setupOffer("kembung", 100, "A", "partner-resto-layar");
    const cancelAccepted = await respondOffer(cancelOffer.id, { action: "accept" });
    if (cancelAccepted.status !== "accepted") throw new Error("deal tidak terkunci");
    const cancelled = cancelAccepted.deal;
    await cancelDeal(cancelled.id, "mitra tidak jadi ambil");
    const cancelPartner = await findOutboxByDedupeKey(db, `deal-cancel:${cancelled.id}`);
    const cancelPelelang = await findOutboxByDedupeKey(db, `deal-cancel-pelelang:${cancelled.id}`);

    const ok =
      planned?.partnerId === PELELANG_ID &&
      planned.text.includes("menunggu keputusan") &&
      lockedPartner?.partnerId === deal.partnerId &&
      lockedPelelang?.partnerId === PELELANG_ID &&
      settledPartner?.partnerId === deal.partnerId &&
      settledPelelang?.partnerId === PELELANG_ID &&
      cancelPartner?.partnerId === cancelled.partnerId &&
      cancelPelelang?.partnerId === PELELANG_ID;
    if (!ok) {
      console.log(
        `[verdict-detail]: rencana=${planned?.partnerId ?? "-"} kunci_mitra=${lockedPartner?.partnerId ?? "-"} ` +
          `kunci_pelelang=${lockedPelelang?.partnerId ?? "-"} settle_mitra=${settledPartner?.partnerId ?? "-"} ` +
          `settle_pelelang=${settledPelelang?.partnerId ?? "-"} batal_mitra=${cancelPartner?.partnerId ?? "-"} ` +
          `batal_pelelang=${cancelPelelang?.partnerId ?? "-"}`,
      );
    }
    return { ok, fallbacks: [] };
  },
};

export default scenarioCase;
