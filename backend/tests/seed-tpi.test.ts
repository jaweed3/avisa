import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { assertSafeRuntimeConfig, loadEnv } from "../src/config/env";
import { getDb, pingDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { account, session, user } from "../src/db/schema";
import { resolveSeedTpiConfig, seedDemoMitraUsers, seedTpiAccount } from "../src/db/seed";
import { resetRateLimits } from "../src/lib/rate-limit";
import { newId } from "../src/shared/id";

const dbUp = await pingDb();
const TEST_EMAIL = "seed-tpi-unit@avisa.local";
const INITIAL_PASSWORD = `TpiInit-${crypto.randomUUID()}`;
const UPDATED_PASSWORD = `TpiNext-${crypto.randomUUID()}`;

async function cleanupTestUser(): Promise<void> {
  await getDb().delete(user).where(eq(user.email, TEST_EMAIL));
}

describe("konfigurasi env seeding akun TPI", () => {
  test("default DEMO_SEED_AUTH mati dan konfigurasi kosong valid (nonaktif)", () => {
    const loaded = loadEnv({ NODE_ENV: "development" });
    expect(loaded.DEMO_SEED_AUTH).toBe(false);
    expect(loaded.SEED_TPI_EMAIL).toBe("");
    expect(loaded.SEED_TPI_PASSWORD).toBe("");
    expect(loaded.SEED_TPI_NAME).toBe("Pelelang TPI");
    expect(resolveSeedTpiConfig(null)).toBeNull();
  });

  test("SEED_TPI_EMAIL dan SEED_TPI_PASSWORD wajib diisi berpasangan", () => {
    expect(() => loadEnv({ NODE_ENV: "development", SEED_TPI_EMAIL: "tpi@avisa.local" })).toThrow(
      /berpasangan/,
    );
    expect(() => loadEnv({ NODE_ENV: "development", SEED_TPI_PASSWORD: INITIAL_PASSWORD })).toThrow(
      /berpasangan/,
    );
  });

  test("validasi format email, panjang sandi, spasi saja, dan nama", () => {
    expect(() =>
      loadEnv({
        NODE_ENV: "development",
        SEED_TPI_EMAIL: "bukan-email",
        SEED_TPI_PASSWORD: INITIAL_PASSWORD,
      }),
    ).toThrow(/email/);
    expect(() =>
      loadEnv({
        NODE_ENV: "development",
        SEED_TPI_EMAIL: "tpi@avisa.local",
        SEED_TPI_PASSWORD: "pendek",
      }),
    ).toThrow(/minimal 8/);
    expect(() =>
      loadEnv({
        NODE_ENV: "development",
        SEED_TPI_EMAIL: "tpi@avisa.local",
        SEED_TPI_PASSWORD: " ".repeat(10),
      }),
    ).toThrow(/minimal 8/);
    expect(() =>
      loadEnv({
        NODE_ENV: "development",
        SEED_TPI_EMAIL: "tpi@avisa.local",
        SEED_TPI_PASSWORD: INITIAL_PASSWORD,
        SEED_TPI_NAME: "x".repeat(121),
      }),
    ).toThrow(/120/);

    const normalized = loadEnv({
      NODE_ENV: "development",
      SEED_TPI_EMAIL: "  TPI@Avisa.Local  ",
      SEED_TPI_PASSWORD: INITIAL_PASSWORD,
      SEED_TPI_NAME: "   ",
    });
    expect(normalized.SEED_TPI_EMAIL).toBe("tpi@avisa.local");
    expect(normalized.SEED_TPI_NAME).toBe("Pelelang TPI");
  });

  test("guardrail produksi menolak sandi lemah/pendek dan DEMO_MITRA_PASSWORD terisi", () => {
    const baseProd = {
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "s".repeat(48),
      DEMO_SEED_AUTH: "0",
      AI_SERVICE_KEY: "k".repeat(40),
      CORS_ORIGINS: "https://avisa.example.id",
      DB_PASSWORD: "rahasia-produksi-kuat",
    };

    expect(() =>
      assertSafeRuntimeConfig(
        loadEnv({
          ...baseProd,
          SEED_TPI_EMAIL: "tpi@example.id",
          SEED_TPI_PASSWORD: "pendek123",
        }),
      ),
    ).toThrow(/SEED_TPI_PASSWORD/);

    expect(() =>
      assertSafeRuntimeConfig(
        loadEnv({
          ...baseProd,
          SEED_TPI_EMAIL: "tpi@example.id",
          SEED_TPI_PASSWORD: "Password123456",
        }),
      ),
    ).toThrow(/SEED_TPI_PASSWORD/);

    expect(() =>
      assertSafeRuntimeConfig(
        loadEnv({
          ...baseProd,
          DEMO_MITRA_PASSWORD: INITIAL_PASSWORD,
        }),
      ),
    ).toThrow(/DEMO_MITRA_PASSWORD/);

    expect(() =>
      assertSafeRuntimeConfig(
        loadEnv({
          ...baseProd,
          SEED_TPI_EMAIL: "tpi@example.id",
          SEED_TPI_PASSWORD: "Kuat!BukanPolaUmum#99",
        }),
      ),
    ).not.toThrow();
  });
});

describe.skipIf(!dbUp)("seeding akun TPI dan mitra demo di database", () => {
  const app = createApp();

  beforeEach(async () => {
    await migrate();
    resetRateLimits();
    await cleanupTestUser();
  });

  afterEach(async () => {
    await cleanupTestUser();
  });

  test("membuat akun pelelang baru dari config dan bisa login email+password", async () => {
    const result = await seedTpiAccount({
      name: "Admin TPI Utama",
      email: "  SEED-TPI-UNIT@AVISA.LOCAL ",
      password: INITIAL_PASSWORD,
    });
    expect(result.status).toBe("created");
    expect(result.status !== "skipped" && result.email).toBe(TEST_EMAIL);

    const res = await app.handle(
      new Request("http://localhost/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:5173" },
        body: JSON.stringify({ email: TEST_EMAIL, password: INITIAL_PASSWORD }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      user: { name: string; role: string; partnerId: string | null; emailVerified: boolean };
    };
    expect(body.user.name).toBe("Admin TPI Utama");
    expect(body.user.role).toBe("pelelang");
    expect(body.user.partnerId ?? null).toBeNull();
    expect(body.user.emailVerified).toBe(true);
  });

  test("overwrite menimpa nama, role mitra -> pelelang, sandi, cabut session lama, dan jaga tautan google", async () => {
    const db = getDb();
    const userId = newId();
    const now = new Date();
    await db.insert(user).values({
      id: userId,
      name: "Akun Mitra Lama",
      email: TEST_EMAIL,
      emailVerified: false,
      role: "mitra",
      partnerId: "partner-resto-bahari",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(account).values({
      id: newId(),
      accountId: "google-sub-123",
      providerId: "google",
      userId,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(session).values({
      id: newId(),
      userId,
      token: `sess-${crypto.randomUUID()}`,
      expiresAt: new Date(Date.now() + 60 * 60_000),
      createdAt: now,
      updatedAt: now,
    });

    const result = await seedTpiAccount({
      name: "Admin TPI Baru",
      email: TEST_EMAIL,
      password: UPDATED_PASSWORD,
    });
    expect(result.status).toBe("overwritten");

    const [updated] = await db.select().from(user).where(eq(user.id, userId));
    expect(updated?.name).toBe("Admin TPI Baru");
    expect(updated?.role).toBe("pelelang");
    expect(updated?.partnerId ?? null).toBeNull();
    expect(updated?.emailVerified).toBe(true);

    const sessions = await db.select().from(session).where(eq(session.userId, userId));
    expect(sessions).toHaveLength(0);

    const googleAccounts = await db
      .select()
      .from(account)
      .where(and(eq(account.userId, userId), eq(account.providerId, "google")));
    expect(googleAccounts).toHaveLength(1);

    const loginRes = await app.handle(
      new Request("http://localhost/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:5173" },
        body: JSON.stringify({ email: TEST_EMAIL, password: UPDATED_PASSWORD }),
      }),
    );
    expect(loginRes.status).toBe(200);
  });

  test("seedDemoMitraUsers menolak sandi kosong dan bentrok email TPI", async () => {
    await expect(seedDemoMitraUsers({ password: "" })).rejects.toThrow(/DEMO_MITRA_PASSWORD/);
    await expect(
      seedDemoMitraUsers({
        password: INITIAL_PASSWORD,
        tpiEmail: "bahari@avisa.demo",
      }),
    ).rejects.toThrow(/SEED_TPI_EMAIL/);
  });
});
