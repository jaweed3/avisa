/** Katalog tool agent yang sinkron dengan ai-service/src/agent/tool-specs.ts. */
export const AGENT_TOOL_NAMES = [
  "intake.parse",
  "intake.confirm",
  "supply.list",
  "demand.list",
  "demand.upsert",
  "allocation.plan",
  "allocation.list",
  "offers.list",
  "offers.send",
  "offers.respond",
  "offers.expire",
  "offers.redistribute",
  "deals.list",
  "deals.receivables",
  "deal.adjust",
  "action.request",
  "report.daily",
  "request.quote",
  "request.waitlist",
  "batch.rescue",
  "decisions.list",
  "mitra.invite",
] as const;

/** Keputusan manusia: tidak pernah boleh jadi tugas agent. */
export const HUMAN_ONLY_TOOLS = [
  "allocation.approve",
  "batch.downgrade",
  "deals.settle",
  "deals.cancel",
  "deals.pay",
  "report.closeDay",
] as const;
