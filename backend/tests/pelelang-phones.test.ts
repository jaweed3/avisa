import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { pingDb } from "../src/db/client";
import {
  addPelelangPhone,
  isPelelangPhoneDb,
  listPelelangPhones,
  removePelelangPhone,
} from "../src/modules/wa/pelelang-phones";
import { getDb } from "../src/db/client";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const originalPhone = process.env.WA_PELELANG_PHONE;

afterEach(() => {
  if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
  else process.env.WA_PELELANG_PHONE = originalPhone;
});

describe.skipIf(!dbUp)("nomor LPI di database", () => {
  beforeEach(async () => {
    process.env.WA_PELELANG_PHONE = "";
    await resetTestDb();
  });

  test("benih env disalin ke database, cek sesudahnya dari database", async () => {
    process.env.WA_PELELANG_PHONE = "081299998888";
    expect(await listPelelangPhones()).toEqual(["6281299998888"]);
    // Env dikosongkan: nomor tetap dikenal karena hidup di database.
    process.env.WA_PELELANG_PHONE = "";
    expect(await isPelelangPhoneDb(getDb(), "6281299998888")).toBe(true);
  });

  test("tambah dan hapus nomor LPI tanpa env, hapus tidak dihidupkan benih", async () => {
    process.env.WA_PELELANG_PHONE = "081299998888";
    await listPelelangPhones();
    expect(await addPelelangPhone("081311112222")).toEqual(["6281299998888", "6281311112222"]);
    expect(await removePelelangPhone("081299998888")).toEqual(["6281311112222"]);
    // Benih env masih berisi nomor lama, tapi status revoked menang.
    expect(await listPelelangPhones()).toEqual(["6281311112222"]);
    expect(await isPelelangPhoneDb(getDb(), "6281299998888")).toBe(false);
  });

  test("nomor LPI terakhir tidak bisa dihapus", async () => {
    await addPelelangPhone("081299998888");
    await expect(removePelelangPhone("081299998888")).rejects.toThrow(/terakhir/);
  });
});
