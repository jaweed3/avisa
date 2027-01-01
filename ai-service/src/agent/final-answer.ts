import type { LlmClient, LlmMessage } from "../llm/types";
import { toLlmSchema, type RegisteredTool } from "./registry";
import { trace, type AgentTask } from "./trace";
import type { AgentEvent, AgentUsage } from "./types";

const NO_ANSWER_FALLBACK =
  "Agen berhenti tanpa jawaban akhir dari model. Periksa jejak langkah di bawah atau ulangi goal dengan kalimat yang lebih spesifik.";

/**
 * Model kadang berhenti tanpa jawaban teks (mis. kuota token habis di reasoning).
 * Minta jawaban akhir sekali lagi tanpa tool; kalau tetap kosong, pakai pesan deterministik.
 */
export async function retryFinalAnswer(
  messages: LlmMessage[],
  llm: LlmClient,
  tools: readonly RegisteredTool[],
  usage: AgentUsage,
  maxTokens: number,
): Promise<string> {
  try {
    messages.push({
      role: "user",
      content:
        "Tulis jawaban akhir singkat untuk pengguna sekarang (tanpa memanggil tool apa pun) berdasarkan hasil tool di atas.",
    });
    const retry = await llm.chat(messages, toLlmSchema(tools), {
      toolChoice: "none",
      maxTokens: 4000,
    });
    if (retry.usage) {
      usage.inputTokens += retry.usage.inputTokens;
      usage.outputTokens += retry.usage.outputTokens;
    }
    if (usage.inputTokens + usage.outputTokens > maxTokens) return NO_ANSWER_FALLBACK;
    return retry.text.trim() || NO_ANSWER_FALLBACK;
  } catch {
    return NO_ANSWER_FALLBACK;
  }
}

export interface RunFinaleRuntime {
  runId: string;
  tasks: AgentTask[];
  emit: (event: AgentEvent) => void;
  markPendingDone?: boolean;
}

/** Tutup run dengan jawaban akhir: emit final, simpan trace, tandai run selesai. */
export async function finishAgentRun(
  runtime: RunFinaleRuntime,
  text: string,
  step: number,
  thinking = "",
): Promise<void> {
  runtime.emit({ type: "final", step, text });
  await trace.record(runtime.runId, "agent.final", {}, text, thinking, step, { kind: "final" });
  if (runtime.markPendingDone) {
    for (const task of runtime.tasks) if (task.status === "pending") task.status = "done";
  }
  await trace.updateRun(runtime.runId, { tasks: runtime.tasks, status: "done" });
}
