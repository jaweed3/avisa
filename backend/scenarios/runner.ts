import { readdir } from "node:fs/promises";
import { env } from "../src/config/env";
import { agentTrace, closeDb, db, resetScenarioData, type ScenarioCase } from "./harness";

/**
 * Runner skenario agent lawan LLM asli.
 *
 *   bun run scenarios                  semua kasus, sekali
 *   bun run scenarios -- --only race   kasus yang namanya mengandung "race"
 *   bun run scenarios -- --repeat 3    tiap kasus 3 trial, ringkasan pass^3
 *   bun run scenarios -- --tier adversarial   hanya seed jahat (worst|degraded|adversarial|baseline)
 *
 * Prasyarat: backend jalan dengan SCHEDULER=0 (tick manual hanya dari
 * kasus race), ai-service hidup. Verdict dari state DB; trial yang
 * memakai fallback deterministik dihitung tidak lulus model asli.
 */
const args = process.argv.slice(2);
const argValue = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const only = argValue("--only")?.toLowerCase();
const repeat = Math.max(1, Number(argValue("--repeat") ?? 1) || 1);
const tier = argValue("--tier")?.toLowerCase();

async function loadCases(dir: string): Promise<ScenarioCase[]> {
  const entries = await readdir(new URL(dir, import.meta.url), { withFileTypes: true });
  const loaded: ScenarioCase[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) loaded.push(...(await loadCases(`${dir}${entry.name}/`)));
    else if (entry.name.endsWith(".ts")) {
      const mod = (await import(`${dir}${entry.name}`)) as { default: ScenarioCase };
      loaded.push(mod.default);
    }
  }
  return loaded;
}

const cases = [...(await loadCases("./cases/")), ...(await loadCases("./seeds/"))].filter(
  (scenarioCase) =>
    (!only || scenarioCase.name.toLowerCase().includes(only)) &&
    (!tier || (scenarioCase.tier ?? "baseline") === tier),
);
if (cases.length === 0) throw new Error(`Tidak ada kasus cocok dengan --only ${only}.`);

const aiHealth = await fetch(`${env.AI_SERVICE_URL}/health`, {
  signal: AbortSignal.timeout(1500),
})
  .then((res) => res.json() as Promise<{ data?: { model?: string } }>)
  .catch(() => null);
console.log(
  `Skenario Avisa lawan ai-service ${env.AI_SERVICE_URL} model ${aiHealth?.data?.model ?? "-"}, ` +
    `${cases.length} kasus x ${repeat} trial. Pastikan backend SCHEDULER=0.`,
);

interface TrialResult {
  name: string;
  tier: string;
  guardrail?: string;
  trial: number;
  ok: boolean;
  fallbacks: string[];
  guardrailHits: string[];
}
const results: TrialResult[] = [];

for (const scenarioCase of cases) {
  for (let trial = 1; trial <= repeat; trial++) {
    console.log(`\n=== SKENARIO: ${scenarioCase.name} (trial ${trial}/${repeat}) ===`);
    await resetScenarioData();
    const result = await scenarioCase.run();
    const modelOk = result.ok && result.fallbacks.length === 0;
    const traceRows = await db.select().from(agentTrace);
    const guardrailHits = traceRows
      .filter((row) => row.kind === "guardrail")
      .map((row) => row.errorCode ?? row.tool);
    results.push({
      name: scenarioCase.name,
      tier: scenarioCase.tier ?? "baseline",
      guardrail: scenarioCase.guardrail,
      trial,
      ok: modelOk,
      fallbacks: result.fallbacks,
      guardrailHits,
    });
    console.log(
      `[verdict]: ${scenarioCase.name} trial ${trial} → ${modelOk ? "LULUS" : "GAGAL"}` +
        (result.fallbacks.length
          ? ` (fallback: ${result.fallbacks.join(" | ")})`
          : " (model asli)"),
    );
  }
}

console.log("\n[ringkasan]:");
for (const scenarioCase of cases) {
  const trials = results.filter((r) => r.name === scenarioCase.name);
  const passed = trials.filter((r) => r.ok).length;
  const hits = trials.flatMap((r) => r.guardrailHits);
  console.log(
    `- [${scenarioCase.tier ?? "baseline"}] ${scenarioCase.name}: ${passed}/${trials.length} lulus model asli` +
      (repeat > 1 ? ` (pass^${repeat}: ${passed === trials.length ? "ya" : "tidak"})` : "") +
      (scenarioCase.guardrail ? ` | guardrail diuji: ${scenarioCase.guardrail}` : "") +
      (hits.length ? ` | guardrail kena: ${[...new Set(hits)].join(", ")}` : ""),
  );
}
const totalPassed = results.filter((r) => r.ok).length;
console.log(`Total: ${totalPassed}/${results.length} trial lulus.`);
await closeDb();
process.exit(totalPassed === results.length ? 0 : 1);
