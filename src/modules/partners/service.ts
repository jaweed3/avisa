import { getDb } from "../../infra/db/client";
import { findPartners } from "../../infra/db/repo/partners";
import type { Partner } from "../../shared/schemas";

export async function listPartners(): Promise<Partner[]> {
  return findPartners(getDb());
}
