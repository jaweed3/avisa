import { describe, expect, test } from "bun:test";
import { runAgent } from "../src/agent/loop";
import { tools } from "../src/agent/tools";
import { closeDb, getDb, pingDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { getAgentLog } from "../src/modules/agent-log/service";
import {
  approveAllocation,
  confirmBatches,
  planAllocation,
} from "../src/modules/allocation/service";
import { listDeals } from "../src/modules/deals/service";
import { offerOutcomeMessage } from "../src/modules/offers/outcome";
import { listOffers, respondOffer, sendOffers } from "../src/modules/offers/service";
import { seedPartners } from "../src/infra/db/seed";
import { FakeLlmClient } from "../src/infra/llm/client";

const dbUp = await pingDb();

async function reset() {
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

describe.skipIf(!dbUp)("log goal, task, thinking agent", () => {
  test("goal, task status, dan thinking tercatat di database", async () => {
    await reset();
    const llm = new FakeLlmClient((_messages, step) =>
      step === 0
        ? {
            text: "",
            thinking: "Laporan dulu sebelum menyimpulkan.",
            toolCalls: [{ id: "1", name: "report.daily", arguments: {} }],
          }
        : { text: "Selesai.", toolCalls: [] },
    );
    const runId = crypto.randomUUID();
    const result = await runAgent(
      "Buat laporan akhir hari",
      tools,
      llm,
      { actorId: "pelelang-test", role: "pelelang", runId },
      { tasks: [{ label: "Laporan akhir hari", tool: "report.daily" }] },
    );
    expect(result.tasks[0]?.status).toBe("done");
    const log = await getAgentLog(runId);
    expect(log.run?.goal).toBe("Buat laporan akhir hari");
    expect(log.run?.status).toBe("done");
    expect(log.trace[0]?.tool).toBe("report.daily");
    expect(log.trace[0]?.thinking).toContain("Laporan dulu");
  });
});

describe.skipIf(!dbUp)("guardrail nego dan approval", () => {
  test("nego di luar batas naik ke pelelang, tidak ada deal", async () => {
    await reset();
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer kurang");
    const outcome = await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    expect(outcome.status).toBe("negotiating");
    expect(offerOutcomeMessage(outcome)).toContain("perlu persetujuan pelelang");
    expect(await listDeals()).toHaveLength(0);
  });

  test("offer nego di luar batas tidak bisa diterima tanpa approval pelelang", async () => {
    await reset();
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await approveAllocation(plan.id);
    const offer = (await listOffers()).find((o) => o.partnerId === "partner-pasar-segar");
    if (!offer) throw new Error("offer kurang");
    await respondOffer(offer.id, { action: "negotiate", pricePerKg: 20000 });
    await expect(respondOffer(offer.id, { action: "accept" })).rejects.toThrow(
      "approval eksplisit pelelang",
    );
    const approved = await respondOffer(offer.id, {
      action: "accept",
      approvedByPelelang: true,
    });
    expect(approved.status).toBe("accepted");
  });

  test("penawaran tidak bisa dikirim sebelum approval pelelang", async () => {
    await reset();
    const rows = await confirmBatches([{ species: "tongkol", kg: 120, grade: "A", ice: "aman" }]);
    const plan = await planAllocation(rows.map((r) => r.id));
    await expect(sendOffers(plan.id)).rejects.toThrow();
    await closeDb();
  });
});
