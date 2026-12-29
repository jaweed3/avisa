import { eq } from "drizzle-orm";
import type { Partner } from "../../../shared/schemas";
import { toPartner } from "./mappers";
import { partners } from "../schema";
import type { Executor } from "../types";

export async function findPartners(exec: Executor): Promise<Partner[]> {
  const rows = await exec.select().from(partners);
  return rows.map(toPartner);
}

export async function findPartner(exec: Executor, id: string): Promise<Partner | null> {
  const [row] = await exec.select().from(partners).where(eq(partners.id, id));
  return row ? toPartner(row) : null;
}
