import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { env } from "../config/env";
import { getDb, type Db } from "../db/client";
import * as authSchema from "../db/schema/auth";

/** Login Google aktif hanya bila client id & secret terisi. */
export function googleOAuthEnabled(): boolean {
  return env.GOOGLE_CLIENT_ID.trim().length > 0 && env.GOOGLE_CLIENT_SECRET.trim().length > 0;
}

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
    ...(googleOAuthEnabled()
      ? {
          socialProviders: {
            google: {
              clientId: env.GOOGLE_CLIENT_ID.trim(),
              clientSecret: env.GOOGLE_CLIENT_SECRET.trim(),
            },
          },
        }
      : {}),
    // Akun email+password yang emailnya sama boleh masuk lewat Google (linking tepercaya).
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ["google"],
      },
    },
    // Email akun TPI (SEED_TPI_EMAIL) otomatis jadi pelelang; email Google lain default mitra.
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const email = typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
            if (env.SEED_TPI_EMAIL && email === env.SEED_TPI_EMAIL) {
              return { data: { ...user, role: "pelelang", partnerId: null } };
            }
            return undefined;
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },
    // Registrasi publik email+password dimatikan: onboarding lewat Google + undangan mitra.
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
