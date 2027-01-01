import type { LlmClient, LlmMessage } from "../llm/types";
import { toLlmSchema, type RegisteredTool } from "./registry";
import { trace, type AgentTask } from "./trace";
import type { AgentEvent, AgentUsage } from "./types";

const NO_ANSWER_FALLBACK =
  "Agen berhenti tanpa jawaban akhir dari model. Periksa jejak langkah di bawah atau ulangi goal dengan kalimat yang lebih spesifik.";

/**
 * Paragraf pembuka yang jelas-jelas reasoning model, bukan jawaban pengguna:
 * meta soal tugas/tool dalam bahasa Inggris. Jawaban sah Avisa berbahasa
 * Indonesia, jadi pola ini aman dibuang deterministik.
 */
const REASONING_PARAGRAPH =
  /^(?:thinking|reasoning|thought)\s*:|^(?:the user|we need|we should|we must|i need|i should|i must|i will|i'll|let me|let's|first,?\s+i|now,?\s+i|based on (?:the )?tool|according to (?:the )?tool|the tool (?:result|output|returned)|tool (?:result|output) shows|looking at (?:the )?tool|from (?:the )?tool (?:result|output)|i (?:have|got) (?:the )?(?:result|data|information)|now i (?:can|will|have)|so,?\s+(?:the|i|we)\b|okay,?\s+(?:the|i|we|so)\b|alright,?\s+(?:the|i|we|so)\b)/i;

/**
 * Saring jawaban final dari reasoning yang bocor ke content model:
 * blok <think>, paragraf reasoning Inggris di awal atau tengah, dan
 * penanda meta. Bila sesudah disaring tidak ada jawaban tersisa,
 * kembalikan fallback aman, bukan reasoning-nya.
 */
export function sanitizeFinalAnswer(text: string): string {
  const withoutThink = text
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "")
    .replace(/<think(?:ing)?>[\s\S]*$/i, "")
    .trim();
  if (!withoutThink) return NO_ANSWER_FALLBACK;
  const paragraphs = withoutThink
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const kept = paragraphs.filter((paragraph) => !REASONING_PARAGRAPH.test(paragraph));
  const cleaned = kept.join("\n\n").trim();
  return cleaned || NO_ANSWER_FALLBACK;
}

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
    return sanitizeFinalAnswer(retry.text);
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
