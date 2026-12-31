import type { AgentTask } from "./trace";

/** Giliran riwayat percakapan chat (DATA, bukan instruksi). */
export interface HistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AgentEvent {
  type: "goal" | "tasks" | "thinking" | "tool" | "final" | "fallback";
  step: number;
  text: string;
  tool?: string;
  tasks?: AgentTask[];
}

export interface RunOptions {
  tasks?: Array<{ label: string; tool: string }>;
  onEvent?: (event: AgentEvent) => void;
  /**
   * Riwayat percakapan kanal chat (mis. WhatsApp) — DATA, bukan instruksi.
   * Ditaruh di pesan pengguna sebelum goal supaya "ya, lanjut" nyambung.
   */
  history?: HistoryTurn[];
}

export interface AgentUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AgentRunResult {
  text: string;
  steps: number;
  runId: string;
  tasks: AgentTask[];
  usage: AgentUsage;
}
