import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { env } from "../config/env";
import { getDb, type Db } from "../db/client";
import * as authSchema from "../db/schema/auth";

function createAuth(db: Db) {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    trustedOrigins: env.CORS_ORIGINS,
    database: drizzleAdapter(db, {
      provider: "mysql",
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },
    // Registrasi publik dimatikan: akun operasional dibuat lewat seed/admin agar role terkontrol.
    disabledPaths: ["/sign-up/email"],
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "mitra",
          input: false,
        },
        partnerId: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

let cachedDb: Db | undefined;
let cachedAuth: AuthInstance | undefined;

/**
 * Mengikat instance Better Auth ke koneksi DB aktif. Kalau pool sempat ditutup
 * (mis. di antara berkas test), getDb() mengembalikan instance baru sehingga
 * adapter Better Auth otomatis ikut diperbarui.
 */
export function getAuth(): AuthInstance {
  const db = getDb();
  if (!cachedAuth || cachedDb !== db) {
    cachedDb = db;
    cachedAuth = createAuth(db);
  }
  return cachedAuth;
}

export type AuthSession = AuthInstance["$Infer"]["Session"];
