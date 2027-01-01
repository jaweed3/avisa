import { eq } from "drizzle-orm";
import { user } from "../schema";
import type { Executor } from "../types";

/** Tautkan akun ke data mitra dan pastikan perannya "mitra" (dipakai terima undangan). */
export async function bindUserToPartnerAsMitra(
  exec: Executor,
  userId: string,
  partnerId: string,
): Promise<void> {
  await exec.update(user).set({ role: "mitra", partnerId }).where(eq(user.id, userId));
}

export async function findUserById(
  exec: Executor,
  userId: string,
): Promise<{
  id: string;
  email: string;
  name: string;
  role: string;
  partnerId: string | null;
} | null> {
  const [row] = await exec
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      partnerId: user.partnerId,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) return null;
  return { ...row, partnerId: row.partnerId ?? null };
}
