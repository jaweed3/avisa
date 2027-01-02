import { env } from "../src/config/env";
import { getDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { seedDemoMitraUsers, seedPartners, seedTpiAccount } from "../src/db/seed";
import {
  agentRuns,
  agentTrace,
  allocationLines,
  allocations,
  batches,
  criticalBatchAlerts,
  dayClosings,
  deals,
  events,
  offers,
  outbox,
  partnerRequestLines,
  partnerRequests,
  partnerWaitlist,
  waPendingActions,
} from "../src/db/schema";
import { checkAiHealth, parseIntakeText } from "../src/infra/ai-client";
import type { BatchInput } from "../src/shared/schemas";

export function backendUrl(): string {
  return `http://localhost:${env.PORT}`;
}

/** Kosongkan tabel domain lalu seed ulang akun TPI (env), mitra, dan akun mitra demo. */
export async function resetDemoData(): Promise<void> {
  await migrate();
  const tpi = await seedTpiAccount();
  if (tpi.status === "skipped") {
    throw new Error("SEED_TPI_EMAIL dan SEED_TPI_PASSWORD wajib diisi di backend/.env untuk demo.");
  }
  await seedPartners();
  await seedDemoMitraUsers();
  const db = getDb();
  const tables = [
    agentTrace,
    agentRuns,
    dayClosings,
    outbox,
    events,
    deals,
    offers,
    allocationLines,
    allocations,
    batches,
    criticalBatchAlerts,
    partnerRequestLines,
    partnerRequests,
    partnerWaitlist,
    criticalBatchAlerts,
    waPendingActions,
  ];
  for (const table of tables) await db.delete(table);
}

/** Login akun TPI dari env lewat Better Auth untuk dapat cookie session. */
export async function loginPelelang(): Promise<string> {
  if (!env.SEED_TPI_EMAIL || !env.SEED_TPI_PASSWORD) {
    throw new Error("SEED_TPI_EMAIL dan SEED_TPI_PASSWORD wajib diisi di backend/.env untuk demo.");
  }
  const res = await fetch(`${backendUrl()}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:5173" },
    body: JSON.stringify({ email: env.SEED_TPI_EMAIL, password: env.SEED_TPI_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Login demo gagal (${res.status}): ${await res.text()}`);
  }
  const cookies = res.headers.getSetCookie?.() ?? [];
  if (cookies.length > 0) return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  const single = res.headers.get("set-cookie");
  if (!single) throw new Error("Set-Cookie session tidak dikembalikan oleh Better Auth.");
  return single.split(";")[0] ?? "";
}

/** Parse intake lewat ai-service (fallback deterministik) dan petakan ke BatchInput backend. */
export async function parseIntakeBatches(text: string): Promise<BatchInput[]> {
  const result = await parseIntakeText(text);
  return result.batches.map((batch) => {
    const raw = batch as unknown as { ask_price_per_kg?: number | null };
    return {
      species: batch.species,
      kg: batch.kg,
      grade: batch.grade,
      ice: batch.ice,
      askPricePerKg: batch.askPricePerKg ?? raw.ask_price_per_kg ?? undefined,
    };
  });
}

const short = (text: string, max = 320) =>
  text.replace(/\s+/g, " ").trim().slice(0, max) + (text.length > max ? "…" : "");

/** Daftar tool yang dipanggang ai-service (katalog 26 tool), buat baris [list-tools]. */
export async function fetchAiToolNames(): Promise<string[]> {
  const headers: Record<string, string> = {};
  if (env.AI_SERVICE_KEY) headers["x-internal-key"] = env.AI_SERVICE_KEY;
  try {
    const res = await fetch(`${env.AI_SERVICE_URL}/agent/tools`, {
      headers,
      signal: AbortSignal.timeout(1500),
    });
    const body = (await res.json()) as {
      success?: boolean;
      data?: { items?: Array<{ name: string }> };
    };
    return (body.data?.items ?? []).map((item) => item.name);
  } catch {
    return [];
  }
}

export interface PhaseResult {
  ok: boolean;
  fallbacks: string[];
  toolsUsed: string[];
}

interface AgentRunResponse {
  run_id: string;
  steps: number;
  text: string;
  source: "llm" | "fallback";
  tasks: Array<{ label: string; tool: string; status: string }>;
  trace: Array<{
    step: number;
    tool: string;
    thinking: string;
    input?: unknown;
    output: string;
  }>;
}

/**
 * Jalankan satu fase goal lewat backend POST /api/agent/run (orkestrasi di
 * ai-service). Kalau ai-service mati, LLM tidak ada, atau tugasnya tidak
 * tuntas, fallback deterministik yang disediakan pemanggil mengambil alih dan
 * titik fallback-nya dicatat jujur di log.
 */
export async function runPhase(
  goal: string,
  tasks: Array<{ label: string; tool: string }>,
  _toolNames: string[],
  verify: () => Promise<boolean>,
  fallback: () => Promise<void>,
): Promise<PhaseResult> {
  const fallbacks: string[] = [];
  const toolsUsed: string[] = [];
  const ai = await checkAiHealth();
  const availableTools = await fetchAiToolNames();
  if (!ai.ok || !ai.llm) {
    console.log(`\n[goal]: ${goal}`);
    console.log(`[tasks]: ${tasks.map((t, i) => `${i + 1}. ${t.label} (${t.tool})`).join(" | ")}`);
    console.log(`[list-tools]: ${availableTools.join(", ") || "-"}`);
    console.log(
      `[fallback]: ${ai.ok ? "LLM_API_KEY kosong di ai-service" : `ai-service tidak terjangkau di ${env.AI_SERVICE_URL}`}, fase dijalankan deterministik.`,
    );
    fallbacks.push(ai.ok ? "tanpa LLM key" : "ai-service mati");
    await fallback();
    return { ok: await verify(), fallbacks, toolsUsed };
  }
  try {
    const cookie = await loginPelelang();
    const res = await fetch(`${backendUrl()}/api/agent/run`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ goal, tasks }),
    });
    const body = (await res.json()) as {
      success: boolean;
      message?: string;
      data?: AgentRunResponse;
    };
    if (!res.ok || !body.success || !body.data) {
      throw new Error(body.message ?? `agent run gagal (${res.status})`);
    }
    console.log(`\n[goal]: ${goal}`);
    console.log(`[tasks]: ${tasks.map((t, i) => `${i + 1}. ${t.label} (${t.tool})`).join(" | ")}`);
    console.log(`[list-tools]: ${availableTools.join(", ") || "-"}`);
    for (const item of body.data.trace ?? []) {
      if (item.tool === "agent.final") continue;
      if (item.thinking) {
        console.log(`[thinking][step ${item.step}]: ${short(item.thinking, 600)}`);
      }
      const input = item.input === undefined ? {} : item.input;
      console.log(
        `[tool:${item.tool}][step ${item.step}] input: ${short(JSON.stringify(input), 300)}`,
      );
      console.log(`[tool:${item.tool}][step ${item.step}] output: ${short(item.output, 600)}`);
      toolsUsed.push(item.tool);
    }
    if (body.data.source === "fallback") {
      fallbacks.push("ai-service tanpa LLM key");
    }
    console.log(`[final]: ${short(body.data.text, 600)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[fallback]: agent gagal (${short(message, 160)}), deterministik mengambil alih.`);
    fallbacks.push(message);
  }
  if (!(await verify())) {
    console.log("[fallback]: hasil agent belum tuntas, deterministik menyelesaikan sisanya.");
    fallbacks.push("hasil agent belum tuntas");
    await fallback();
  }
  return { ok: await verify(), fallbacks, toolsUsed };
}
