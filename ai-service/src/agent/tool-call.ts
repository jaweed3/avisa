import { ZodError } from "zod";
import type { LlmMessage, LlmToolCall } from "../llm/types";
import { AppError } from "../shared/errors";
import type { AgentFeedback } from "./feedback";
import { TOOL_OUTPUT_MAX_CHARS } from "./limits";
import { assertAllowed } from "./policy";
import { clampText } from "./prompt";
import type { AnyTool, ToolContext } from "./registry";
import type { AgentTask } from "./trace";
import type { AgentEvent } from "./types";

export interface ToolCallRuntime {
  tools: AnyTool[];
  ctx: ToolContext;
  tasks: AgentTask[];
  messages: LlmMessage[];
  /** Hasil aksi write/external yang sudah dijalankan dalam run ini, per kunci idempoten. */
  executedOutputs: Map<string, string>;
  emit: (event: AgentEvent) => void;
  feedback: AgentFeedback;
  maxToolCalls: number;
  /** Penghitung panggilan tool lintas langkah dalam satu run. */
  callsUsed: { count: number };
}

/** Konteks balasan LLM yang memuat tool call (untuk thinking & teks fallback). */
export interface ToolCallReplyContext {
  thinking?: string | null;
  text: string;
}

/**
 * Proses satu tool call dari model: validasi argumen, tegakkan guardrail
 * (tool manusia, disiplin rencana, idempotensi), lalu eksekusi. Semua penolakan
 * dan error domain menjadi umpan balik `tool` untuk model, bukan penghenti run.
 */
export async function handleToolCall(
  rt: ToolCallRuntime,
  step: number,
  call: LlmToolCall,
  reply: ToolCallReplyContext,
): Promise<void> {
  const baseThinking = reply.thinking?.trim() || reply.text.trim();

  rt.callsUsed.count += 1;
  if (rt.callsUsed.count > rt.maxToolCalls) {
    throw new AppError(
      `Agent melewati batas ${rt.maxToolCalls} panggilan tool per run.`,
      409,
      "AGENT_TOOL_BUDGET_EXCEEDED",
    );
  }

  if (call.argumentsError) {
    // Provider bisa mengirim argumen terpotong (mis. kena max_tokens). Itu
    // umpan balik guardrail untuk model, bukan alasan menjatuhkan run.
    await rt.feedback(
      step,
      call.name,
      {},
      `Tool ${call.name} gagal: ${call.argumentsError}. Panggil ulang dengan objek JSON yang valid.`,
      baseThinking,
      call.id,
      "keep",
      { kind: "guardrail", errorCode: "INVALID_TOOL_ARGUMENTS" },
    );
    return;
  }

  const tool = rt.tools.find((t) => t.name === call.name);
  if (!tool) {
    // Model kadang memanggil tool keputusan manusia (allocation.approve,
    // deals.cancel) yang sengaja tidak dikirim ke LLM. Itu umpan balik
    // guardrail, bukan alasan menjatuhkan seluruh run.
    await rt.feedback(
      step,
      call.name,
      call.arguments,
      `Tool ${call.name} tidak tersedia untuk agent. Itu keputusan manusia atau tool tidak dikenal; selesaikan tugas dengan tool yang ada atau laporkan apa adanya.`,
      baseThinking,
      call.id,
      "keep",
      { kind: "guardrail", errorCode: "UNKNOWN_TOOL" },
    );
    return;
  }

  let input: Record<string, unknown>;
  try {
    input = tool.input.parse(call.arguments) as Record<string, unknown>;
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    const output = `Tool ${tool.name} gagal: input tidak valid (${error.issues.map((i) => i.message).join("; ")}). Perbaiki input lalu coba lagi.`;
    await rt.feedback(step, tool.name, call.arguments, output, baseThinking, call.id, "keep", {
      kind: "guardrail",
      errorCode: "VALIDATION_ERROR",
    });
    return;
  }

  // Thinking asli model kalau provider mengembalikan reasoning atau teks
  // sebelum tool call. Kalau kosong, ringkasan deterministik langkahnya,
  // diberi label jelas supaya tidak dikira isi pikiran model.
  const thinking =
    baseThinking ||
    `(ringkasan langkah) Memanggil ${tool.name} dengan input ${JSON.stringify(input)}.`;
  rt.emit({ type: "thinking", step, text: thinking, tool: tool.name });

  // Keputusan manusia tidak pernah dijalankan agent.
  if ((tool.authority ?? "agent") === "human") {
    await rt.feedback(
      step,
      tool.name,
      input,
      `Tool ${tool.name} ditolak: itu keputusan manusia (approval/uang/batal), bukan wewenang agent.`,
      thinking,
      call.id,
      "keep",
      { kind: "guardrail", errorCode: "HUMAN_ONLY_TOOL" },
    );
    return;
  }

  // Disiplin rencana: aksi write/external di luar tugas yang tertunda ditolak.
  // Tool read tetap bebas: agent perlu membaca state sebelum bertindak.
  if (rt.tasks.length > 0 && tool.sideEffect !== "read") {
    const pendingTools = rt.tasks
      .filter((t) => t.status === "pending" || t.status === "running")
      .map((t) => t.tool);
    if (!pendingTools.includes(tool.name)) {
      const output =
        `Tool ${tool.name} ditolak: aksi ${tool.sideEffect} di luar rencana tugas yang tertunda ` +
        `(${pendingTools.join(", ") || "tidak ada"}). Selesaikan tugas berikutnya dulu.`;
      await rt.feedback(step, tool.name, input, output, thinking, call.id, "keep", {
        kind: "guardrail",
        errorCode: "OUT_OF_PLAN_TOOL",
      });
      return;
    }
  }

  // Idempotensi: panggilan dengan kunci sama dalam satu run memakai hasil
  // sebelumnya, tidak mengulang aksi ke backend.
  const idemKey = tool.idempotencyKey?.(input);
  const cacheKey = idemKey ? `${tool.name}:${idemKey}` : null;
  if (cacheKey && rt.executedOutputs.has(cacheKey)) {
    const output =
      `Tool ${tool.name} sudah dijalankan sebelumnya (idempoten), hasil dipakai ulang: ` +
      `${rt.executedOutputs.get(cacheKey)}`;
    await rt.feedback(step, tool.name, input, output, thinking, call.id, "done");
    return;
  }

  const task = rt.tasks.find((t) => t.tool === tool.name && t.status === "pending");
  if (task) task.status = "running";
  let output: string;
  try {
    await assertAllowed(tool, input, rt.ctx);
    output = clampText(await tool.handler(input, rt.ctx), TOOL_OUTPUT_MAX_CHARS);
  } catch (error) {
    // Error domain adalah umpan balik untuk model, bukan akhir run:
    // guardrail tetap menolak aksi itu, model boleh memperbaiki caranya.
    if (!(error instanceof AppError)) throw error;
    await rt.feedback(
      step,
      tool.name,
      input,
      `Tool ${tool.name} gagal: ${error.message} Perbaiki cara memanggil tool lalu coba lagi.`,
      thinking,
      call.id,
      "pending",
      { kind: "guardrail", errorCode: error.code },
    );
    return;
  }
  if (cacheKey) rt.executedOutputs.set(cacheKey, output);
  if (task) task.status = "done";
  await rt.feedback(step, tool.name, input, output, thinking, call.id);
}
