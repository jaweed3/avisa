import { getDb } from "../../db/client";
import { findPartners } from "../../db/repo/partners";
import type { Partner } from "../../shared/schemas";

export async function listPartners(): Promise<Partner[]> {
  return findPartners(getDb());
}
