import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { env } from "../config/env";
import { getAuth } from "../lib/auth";
import { newId } from "../shared/id";
import { getDb } from "./client";
import { saveDemand } from "./repo/demands";
import { account, partners, session, user } from "./schema";

export const SEED_PARTNERS = [
  {
    id: "partner-resto-bahari",
    name: "Resto Bahari",
    kind: "resto",
    capacityKg: 60,
    grades: "A",
    basePrice: 32000,
    yesterdayPrice: 30000,
    tengkulakPrice: 26000,
  },
  {
    id: "partner-resto-layar",
    name: "Resto Layar",
    kind: "resto",
    capacityKg: 50,
    grades: "A",
    basePrice: 30000,
    yesterdayPrice: 29000,
    tengkulakPrice: 26000,
  },
  {
    id: "partner-pasar-segar",
    name: "Pasar Segar",
    kind: "pasar",
    capacityKg: 80,
    grades: "A",
    basePrice: 29000,
    yesterdayPrice: 28000,
    tengkulakPrice: 25500,
  },
  {
    id: "partner-pasar-subuh",
    name: "Pasar Subuh",
    kind: "pasar",
    capacityKg: 60,
    grades: "A",
    basePrice: 28000,
    yesterdayPrice: 27500,
    tengkulakPrice: 25000,
  },
  {
    id: "partner-pengolah-pindang",
    name: "Pengolah Pindang",
    kind: "pengolah",
    capacityKg: 100,
    grades: "B",
    basePrice: 12000,
    yesterdayPrice: 11500,
    tengkulakPrice: 9000,
  },
  {
    id: "partner-pengolah-abon",
    name: "Pengolah Abon",
    kind: "pengolah",
    capacityKg: 60,
    grades: "B",
    basePrice: 11000,
    yesterdayPrice: 10500,
    tengkulakPrice: 8500,
  },
  {
    id: "partner-umkm-sambal",
    name: "UMKM Sambal",
    kind: "umkm",
    capacityKg: 40,
    grades: "B",
    basePrice: 10000,
    yesterdayPrice: 9800,
    tengkulakPrice: 8000,
  },
] as const;

export const SEED_DEMANDS = [
  {
    partnerId: "partner-resto-bahari",
    species: null,
    grade: "A",
    kgPerDay: 60,
    maxPricePerKg: 32000,
  },
  {
    partnerId: "partner-resto-layar",
    species: null,
    grade: "A",
    kgPerDay: 50,
    maxPricePerKg: 30000,
  },
  {
    partnerId: "partner-resto-layar",
    species: "kakap",
    grade: "A",
    kgPerDay: 20,
    maxPricePerKg: 34000,
  },
  {
    partnerId: "partner-pasar-segar",
    species: null,
    grade: "A",
    kgPerDay: 80,
    maxPricePerKg: 29000,
  },
  {
    partnerId: "partner-pasar-subuh",
    species: null,
    grade: "A",
    kgPerDay: 60,
    maxPricePerKg: 28000,
  },
  {
    partnerId: "partner-pengolah-pindang",
    species: null,
    grade: "B",
    kgPerDay: 100,
    maxPricePerKg: 12000,
  },
  {
    partnerId: "partner-pengolah-abon",
    species: null,
    grade: "B",
    kgPerDay: 60,
    maxPricePerKg: 12000,
  },
  {
    partnerId: "partner-umkm-sambal",
    species: null,
    grade: "B",
    kgPerDay: 40,
    maxPricePerKg: 11000,
  },
] as const;

/** Akun mitra demo sintetis. Akun TPI pertama selalu berasal dari env (SEED_TPI_*). */
export const DEMO_MITRA_ACCOUNTS = [
  {
    name: "Resto Bahari",
    email: "bahari@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-resto-bahari",
  },
  {
    name: "Resto Layar",
    email: "layar@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-resto-layar",
  },
  {
    name: "Pasar Segar",
    email: "segar@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-pasar-segar",
  },
  {
    name: "Pasar Subuh",
    email: "subuh@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-pasar-subuh",
  },
  {
    name: "Pengolah Pindang",
    email: "pindang@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-pengolah-pindang",
  },
  {
    name: "Pengolah Abon",
    email: "abon@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-pengolah-abon",
  },
  {
    name: "UMKM Sambal",
    email: "sambal@avisa.demo",
    role: "mitra" as const,
    partnerId: "partner-umkm-sambal",
  },
] as const;

export interface SeedTpiConfig {
  name: string;
  email: string;
  password: string;
}

export type SeedTpiResult =
  | { status: "skipped"; reason: "unconfigured" }
  | { status: "created" | "overwritten"; email: string; userId: string };

export function resolveSeedTpiConfig(override?: SeedTpiConfig | null): SeedTpiConfig | null {
  if (override === null) return null;
  if (override !== undefined) {
    const email = override.email.trim().toLowerCase();
    const name = override.name.trim() || "Pelelang TPI";
    if (name.length > 120) {
      throw new Error("SEED_TPI_NAME maksimal 120 karakter.");
    }
    if (!z.email().safeParse(email).success) {
      throw new Error("SEED_TPI_EMAIL harus berupa alamat email yang valid.");
    }
    if (override.password.trim().length === 0 || override.password.length < 8) {
      throw new Error("SEED_TPI_PASSWORD minimal 8 karakter (sesuai batas Better Auth).");
    }
    return { name, email, password: override.password };
  }
  if (!env.SEED_TPI_EMAIL || !env.SEED_TPI_PASSWORD) return null;
  return {
    name: env.SEED_TPI_NAME,
    email: env.SEED_TPI_EMAIL,
    password: env.SEED_TPI_PASSWORD,
  };
}

async function upsertCredentialUser(input: {
  name: string;
  email: string;
  role: "pelelang" | "mitra";
  partnerId: string | null;
  hashedPassword: string;
  revokeSessions?: boolean;
}): Promise<{ status: "created" | "overwritten"; userId: string }> {
  const db = getDb();
  const now = new Date();
  const [existing] = await db.select().from(user).where(eq(user.email, input.email));

  if (existing) {
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          name: input.name,
          role: input.role,
          partnerId: input.partnerId,
          emailVerified: true,
          updatedAt: now,
        })
        .where(eq(user.id, existing.id));

      const [credAccount] = await tx
        .select({ id: account.id })
        .from(account)
        .where(and(eq(account.userId, existing.id), eq(account.providerId, "credential")));

      if (credAccount) {
        await tx
          .update(account)
          .set({ password: input.hashedPassword, updatedAt: now })
          .where(eq(account.id, credAccount.id));
      } else {
        await tx.insert(account).values({
          id: newId(),
          accountId: existing.id,
          providerId: "credential",
          userId: existing.id,
          password: input.hashedPassword,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (input.revokeSessions) {
        await tx.delete(session).where(eq(session.userId, existing.id));
      }
    });
    return { status: "overwritten", userId: existing.id };
  }

  const userId = newId();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id: userId,
      name: input.name,
      email: input.email,
      emailVerified: true,
      role: input.role,
      partnerId: input.partnerId,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(account).values({
      id: newId(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: input.hashedPassword,
      createdAt: now,
      updatedAt: now,
    });
  });
  return { status: "created", userId };
}

export async function seedPartners(): Promise<void> {
  const db = getDb();
  for (const p of SEED_PARTNERS) {
    await db
      .insert(partners)
      .values({ ...p })
      .onDuplicateKeyUpdate({ set: { name: p.name } });
  }
  for (const d of SEED_DEMANDS) {
    await saveDemand(db, {
      partnerId: d.partnerId,
      species: d.species,
      grade: d.grade,
      kgPerDay: d.kgPerDay,
      maxPricePerKg: d.maxPricePerKg,
      active: true,
    });
  }
}

/**
 * Seed / timpa akun TPI (pelelang) pertama dari env SEED_TPI_*.
 * Menjaga tautan provider Google yang sudah ada dan mencabut session lama saat overwrite.
 */
export async function seedTpiAccount(override?: SeedTpiConfig | null): Promise<SeedTpiResult> {
  const config = resolveSeedTpiConfig(override);
  if (!config) return { status: "skipped", reason: "unconfigured" };

  const ctx = await getAuth().$context;
  const hashedPassword = await ctx.password.hash(config.password);
  const result = await upsertCredentialUser({
    name: config.name,
    email: config.email,
    role: "pelelang",
    partnerId: null,
    hashedPassword,
    revokeSessions: true,
  });
  return { status: result.status, email: config.email, userId: result.userId };
}

/**
 * Seed 7 akun mitra demo memakai DEMO_MITRA_PASSWORD dari env (tanpa fallback hardcoded).
 * Menolak berjalan bila email akun TPI bentrok dengan salah satu email mitra demo.
 */
export async function seedDemoMitraUsers(override?: {
  password?: string;
  tpiEmail?: string;
}): Promise<void> {
  const password = override?.password ?? env.DEMO_MITRA_PASSWORD;
  if (!password || password.trim().length === 0 || password.length < 8) {
    throw new Error(
      "DEMO_MITRA_PASSWORD wajib diisi minimal 8 karakter di .env untuk menjalankan seed demo.",
    );
  }
  const tpiEmail = (override?.tpiEmail ?? env.SEED_TPI_EMAIL).trim().toLowerCase();
  if (tpiEmail && DEMO_MITRA_ACCOUNTS.some((item) => item.email === tpiEmail)) {
    throw new Error(`SEED_TPI_EMAIL tidak boleh sama dengan email akun mitra demo (${tpiEmail}).`);
  }

  const ctx = await getAuth().$context;
  const hashedPassword = await ctx.password.hash(password);
  for (const demo of DEMO_MITRA_ACCOUNTS) {
    await upsertCredentialUser({
      name: demo.name,
      email: demo.email,
      role: demo.role,
      partnerId: demo.partnerId,
      hashedPassword,
      revokeSessions: true,
    });
  }
}
