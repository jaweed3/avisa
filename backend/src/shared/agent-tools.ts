/** Katalog tool agent yang sinkron dengan ai-service/src/agent/tool-specs.ts. */
export const AGENT_TOOL_NAMES = [
  "intake.parse",
  "intake.confirm",
  "supply.list",
  "demand.list",
  "allocation.plan",
  "offers.list",
  "offers.send",
  "offers.respond",
  "offers.expire",
  "offers.redistribute",
  "deals.list",
  "report.daily",
] as const;

/** Keputusan manusia: tidak pernah boleh jadi tugas agent. */
export const HUMAN_ONLY_TOOLS = [
  "allocation.approve",
  "batch.downgrade",
  "deals.settle",
  "deals.cancel",
] as const;

export const ALL_TOOL_NAMES = [...AGENT_TOOL_NAMES, ...HUMAN_ONLY_TOOLS] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];
