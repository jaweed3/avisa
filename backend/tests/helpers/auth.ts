import { eq } from "drizzle-orm";
import type { createApp } from "../../src/app";
import { getDb } from "../../src/db/client";
import { user } from "../../src/db/schema";
import { seedDemoMitraUsers, seedTpiAccount } from "../../src/db/seed";

/** Sandi acak khusus proses test (tidak ada sandi demo hardcoded). */
export const TEST_AUTH_PASSWORD = crypto.randomUUID();

const TEST_TPI_EMAIL = "pelelang@avisa.demo";
let testUsersSeeded = false;

async function ensureTestUsersSeeded(): Promise<void> {
  if (testUsersSeeded) {
    const [existing] = await getDb()
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, TEST_TPI_EMAIL));
    if (existing) return;
  }
  await seedTpiAccount({
    name: "Pelelang TPI Test",
    email: TEST_TPI_EMAIL,
    password: TEST_AUTH_PASSWORD,
  });
  await seedDemoMitraUsers({
    password: TEST_AUTH_PASSWORD,
    tpiEmail: TEST_TPI_EMAIL,
  });
  testUsersSeeded = true;
}

export async function loginCookie(
  app: ReturnType<typeof createApp>,
  email: string,
  password = TEST_AUTH_PASSWORD,
): Promise<string> {
  await ensureTestUsersSeeded();
  const res = await app.handle(
    new Request("http://localhost/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:5173" },
      body: JSON.stringify({ email, password }),
    }),
  );
  if (res.status !== 200) {
    throw new Error(`Login test gagal (${res.status}): ${await res.text()}`);
  }
  const cookies = res.headers.getSetCookie?.() ?? [];
  if (cookies.length > 0) {
    return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  }
  const single = res.headers.get("set-cookie");
  if (!single) throw new Error("Set-Cookie session tidak dikembalikan oleh Better Auth.");
  return single.split(";")[0] ?? "";
}
