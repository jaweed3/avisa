import { describe, expect, test } from "bun:test";
import {
  overdueDaysOf,
  outstandingOf,
  paymentStatusOf,
  receivablesByPartner,
  type DealAgingInput,
} from "../src/modules/deals/aging";

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-05T03:00:00Z");

function deal(over: Partial<DealAgingInput> = {}): DealAgingInput {
  return {
    partnerId: "partner-a",
    status: "locked",
    receivable: 1_000_000,
    paidAmount: 0,
    createdAt: now,
    ...over,
  };
}

describe("piutang dan tunggakan deal", () => {
  test("deal batal tidak menanggung piutang, sisanya receivable dikurangi yang sudah dibayar", () => {
    expect(outstandingOf(deal({ status: "cancelled" }))).toBe(0);
    expect(outstandingOf(deal({ paidAmount: 400_000 }))).toBe(600_000);
    expect(outstandingOf(deal({ paidAmount: 1_500_000 }))).toBe(0);
  });

  test("umur tunggakan nol sebelum batas waktu, dibulatkan ke atas sesudahnya", () => {
    expect(
      overdueDaysOf(deal({ createdAt: new Date(now.getTime() - 12 * 3_600_000) }), now, 1),
    ).toBe(0);
    // Lewat 1 jam dari batas 1 hari sudah dihitung 1 hari menunggak.
    expect(
      overdueDaysOf(deal({ createdAt: new Date(now.getTime() - DAY_MS - 3_600_000) }), now, 1),
    ).toBe(1);
    expect(overdueDaysOf(deal({ createdAt: new Date(now.getTime() - 3 * DAY_MS) }), now, 1)).toBe(
      2,
    );
    // Sudah lunas tidak pernah menunggak walau umurnya tua.
    expect(
      overdueDaysOf(
        deal({ createdAt: new Date(now.getTime() - 9 * DAY_MS), paidAmount: 1_000_000 }),
        now,
        1,
      ),
    ).toBe(0);
  });

  test("status pembayaran: lunas, belum jatuh tempo, menunggak, batal", () => {
    expect(paymentStatusOf(deal({ paidAmount: 1_000_000 }), now, 1)).toBe("paid");
    expect(paymentStatusOf(deal({ createdAt: new Date(now.getTime() - 3_600_000) }), now, 1)).toBe(
      "outstanding",
    );
    expect(paymentStatusOf(deal({ createdAt: new Date(now.getTime() - 3 * DAY_MS) }), now, 1)).toBe(
      "overdue",
    );
    expect(paymentStatusOf(deal({ status: "cancelled" }), now, 1)).toBe("cancelled");
  });

  test("piutang per mitra: siapa sudah bayar, siapa menunggak, diurut dari piutang terbesar", () => {
    const names = new Map([
      ["partner-a", "Resto Bahari"],
      ["partner-b", "Pasar Segar"],
    ]);
    const rows = receivablesByPartner(
      [
        // Menunggak: 3 hari, baru bayar 400rb dari 1jt.
        deal({
          partnerId: "partner-a",
          receivable: 1_000_000,
          paidAmount: 400_000,
          createdAt: new Date(now.getTime() - 3 * DAY_MS),
        }),
        // Lunas.
        deal({
          partnerId: "partner-b",
          status: "settled",
          receivable: 250_000,
          paidAmount: 250_000,
          createdAt: new Date(now.getTime() - 5 * DAY_MS),
        }),
        // Batal: tidak dihitung sama sekali.
        deal({ partnerId: "partner-c", status: "cancelled", receivable: 900_000 }),
      ],
      names,
      now,
      1,
    );

    expect(rows.map((row) => row.partnerId)).toEqual(["partner-a", "partner-b"]);
    const bahari = rows[0];
    expect(bahari?.partnerName).toBe("Resto Bahari");
    expect(bahari?.status).toBe("overdue");
    expect(bahari?.receivable).toBe(1_000_000);
    expect(bahari?.paid).toBe(400_000);
    expect(bahari?.outstanding).toBe(600_000);
    expect(bahari?.overdueAmount).toBe(600_000);
    expect(bahari?.overdueDeals).toBe(1);
    expect(bahari?.openDeals).toBe(1);
    expect(bahari?.overdueDays).toBe(2);

    const segar = rows[1];
    expect(segar?.status).toBe("paid");
    expect(segar?.outstanding).toBe(0);
    expect(segar?.overdueAmount).toBe(0);
    expect(segar?.openDeals).toBe(0);
    expect(segar?.overdueDeals).toBe(0);
  });

  test("piutang belum jatuh tempo bukan menunggak; nama mitra tak dikenal pakai id", () => {
    const rows = receivablesByPartner(
      [
        deal({
          partnerId: "partner-x",
          receivable: 300_000,
          createdAt: new Date(now.getTime() - 3_600_000),
        }),
      ],
      new Map(),
      now,
      1,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.partnerName).toBe("partner-x");
    expect(rows[0]?.status).toBe("outstanding");
    expect(rows[0]?.overdueAmount).toBe(0);
    expect(rows[0]?.outstanding).toBe(300_000);
  });
});
