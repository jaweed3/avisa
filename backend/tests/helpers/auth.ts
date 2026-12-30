import { DEMO_PASSWORD, seedAuthUsers } from "../../src/db/seed";
import type { createApp } from "../../src/app";

export async function loginCookie(
  app: ReturnType<typeof createApp>,
  email: string,
  password = DEMO_PASSWORD,
): Promise<string> {
  await seedAuthUsers();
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
