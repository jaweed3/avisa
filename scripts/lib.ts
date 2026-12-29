import { runAgent, type AgentEvent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { getDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { seedPartners } from "../src/infra/db/seed";
import { hasLlmKey, OpenAiCompatibleClient } from "../src/infra/llm/client";

export async function resetDemoData(): Promise<void> {
  await migrate();
  await seedPartners();
  const db = getDb();
  for (const table of [
    "agent_trace",
    "agent_runs",
    "outbox",
    "events",
    "deals",
    "offers",
    "allocation_lines",
    "allocations",
    "batches",
  ]) {
    await db.execute(`DELETE FROM ${table}` as never);
  }
}

const short = (text: string, max = 320) =>
  text.replace(/\s+/g, " ").trim().slice(0, max) + (text.length > max ? "…" : "");

export function printEvent(event: AgentEvent): void {
  if (event.type === "goal") console.log(`\nGOAL: ${event.text}`);
  else if (event.type === "tasks")
    console.log(
      "TASK:\n" +
        (event.tasks ?? []).map((t, i) => `  ${i + 1}. [${t.status}] ${t.label}`).join("\n"),
    );
  else if (event.type === "thinking")
    console.log(`  THINKING (langkah ${event.step}): ${short(event.text)}`);
  else if (event.type === "tool") console.log(`  ACTION ${event.tool} -> ${short(event.text)}`);
  else if (event.type === "final") console.log(`  FINAL: ${short(event.text)}`);
  else if (event.type === "fallback") console.log(`  FALLBACK: ${event.text}`);
}

export interface PhaseResult {
  ok: boolean;
  fallbacks: string[];
  toolsUsed: string[];
}

/**
 * Jalankan satu fase goal lewat agent LLM asli. Kalau model gagal atau
 * tugasnya tidak tuntas, fallback deterministik yang disediakan pemanggil
 * mengambil alih dan titik fallback-nya dicatat jujur di log.
 */
export async function runPhase(
  goal: string,
  tasks: Array<{ label: string; tool: string }>,
  toolNames: string[],
  verify: () => Promise<boolean>,
  fallback: () => Promise<void>,
): Promise<PhaseResult> {
  const fallbacks: string[] = [];
  const toolsUsed: string[] = [];
  const subset = tools.filter((t) => toolNames.includes(t.name));
  if (!hasLlmKey()) {
    console.log(`\nGOAL: ${goal}`);
    console.log("  FALLBACK: LLM_API_KEY kosong, fase dijalankan deterministik.");
    fallbacks.push("tanpa LLM key");
    await fallback();
    return { ok: await verify(), fallbacks, toolsUsed };
  }
  try {
    await runAgent(
      goal,
      subset,
      new OpenAiCompatibleClient(),
      { actorId: "pelelang-demo", role: "pelelang", runId: crypto.randomUUID() },
      {
        tasks,
        onEvent: (event) => {
          printEvent(event);
          if (event.type === "tool" && event.tool) toolsUsed.push(event.tool);
        },
      },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`  FALLBACK: agent gagal (${short(message, 160)}), deterministik mengambil alih.`);
    fallbacks.push(message);
  }
  if (!(await verify())) {
    console.log("  FALLBACK: hasil agent belum tuntas, deterministik menyelesaikan sisanya.");
    fallbacks.push("hasil agent belum tuntas");
    await fallback();
  }
  return { ok: await verify(), fallbacks, toolsUsed };
}
