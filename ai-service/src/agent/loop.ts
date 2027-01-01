import { liveEnvNumber } from "../config/env";
import type { LlmClient, LlmMessage, LlmReply } from "../llm/types";
import { AppError } from "../shared/errors";
import { createFeedback, type AgentFeedback } from "./feedback";
import { finishAgentRun, retryFinalAnswer, sanitizeFinalAnswer } from "./final-answer";
import {
  MAX_AGENT_STEPS,
  MAX_TOKENS_PER_RUN_DEFAULT,
  MAX_TOOL_CALLS_PER_RUN,
  MAX_TOOL_CALLS_PER_STEP,
} from "./limits";
import { buildInitialMessages, toolOutputForModel } from "./prompt";
import { selectToolsForRun, toLlmSchema, type RegisteredTool, type ToolContext } from "./registry";
import { handleToolCall } from "./tool-call";
import { trace, type AgentTask } from "./trace";
import type { AgentEvent, AgentRunResult, AgentUsage, RunOptions } from "./types";

export {
  MAX_AGENT_STEPS,
  MAX_TOKENS_PER_RUN_DEFAULT,
  MAX_TOOL_CALLS_PER_RUN,
  MAX_TOOL_CALLS_PER_STEP,
  TOOL_OUTPUT_MAX_CHARS,
} from "./limits";
export type { AgentEvent, AgentRunResult, AgentUsage, RunOptions } from "./types";

async function callModel(
  llm: LlmClient,
  messages: LlmMessage[],
  tools: readonly RegisteredTool[],
  pending: boolean,
): Promise<LlmReply> {
  try {
    return await llm.chat(messages, toLlmSchema(tools), {
      toolChoice: pending ? "required" : "auto",
    });
  } catch (error) {
    // Model kadang menjawab teks padahal tool wajib: ingatkan sekali, coba lagi.
    if (!String(error).includes("tool_use_failed")) throw error;
    messages.push({
      role: "user",
      content: "Tugas belum tuntas. Panggil tool berikutnya sekarang, jangan jawab teks.",
    });
    return llm.chat(messages, toLlmSchema(tools), { toolChoice: "required" });
  }
}

function chargeUsage(usage: AgentUsage, reply: LlmReply, maxTokens: number): void {
  if (!reply.usage) return;
  usage.inputTokens += reply.usage.inputTokens;
  usage.outputTokens += reply.usage.outputTokens;
  if (usage.inputTokens + usage.outputTokens > maxTokens) {
    throw new AppError(
      `Batas token per run (${maxTokens}) terlampaui.`,
      429,
      "AGENT_BUDGET_EXCEEDED",
    );
  }
}

/**
 * Jalankan agent loop: model → tool call (ditangani `tool-call.ts`) → umpan balik
 * (`feedback.ts`) sampai jawaban akhir, guardrail berhenti, atau tugas tuntas.
 */
export async function runAgent(
  goal: string,
  tools: readonly RegisteredTool[],
  llm: LlmClient,
  ctx: ToolContext,
  options: RunOptions = {},
): Promise<AgentRunResult> {
  const tasks: AgentTask[] = (options.tasks ?? []).map((t) => ({ ...t, status: "pending" }));
  const emit = (event: AgentEvent) => options.onEvent?.(event);
  emit({ type: "goal", step: 0, text: goal });
  emit({ type: "tasks", step: 0, text: "Rencana tugas", tasks: structuredClone(tasks) });
  await trace.startRun(ctx.runId, goal, tasks);

  // Hanya tool yang relevan untuk peran + konteks tugas yang dikirim ke
  // model (skema dan bagian prompt-nya). Registry penuh tetap dipakai
  // handleToolCall untuk menolak panggilan terlarang dengan pesan jelas.
  const visibleTools = selectToolsForRun(tools, {
    role: ctx.role,
    taskTools: tasks.map((task) => task.tool),
  });
  const messages: LlmMessage[] = buildInitialMessages(goal, tasks, options.history, {
    role: ctx.role,
    toolNames: visibleTools.map((tool) => tool.name),
  });

  // Tool read tidak di-cache: state bisa berubah di belakang agent
  // (scheduler, inbound WA), bacaan berikutnya wajib segar.
  const executedOutputs = new Map<string, string>();
  const usage: AgentUsage = { inputTokens: 0, outputTokens: 0 };
  const maxToolCalls = Math.floor(liveEnvNumber("AGENT_MAX_TOOL_CALLS", MAX_TOOL_CALLS_PER_RUN));
  const maxTokens = Math.floor(
    liveEnvNumber("AGENT_MAX_TOKENS_PER_RUN", MAX_TOKENS_PER_RUN_DEFAULT),
  );
  if (tasks.length > 0) {
    // Fail-closed: tugas yang menyebut tool manusia, tool peran lain, atau
    // tool tidak dikenal ditolak di muka, bukan dibiarkan menggantung.
    const allowed = new Set(visibleTools.map((tool) => tool.name));
    const unknown = tasks.find((task) => !allowed.has(task.tool));
    if (unknown) {
      throw new AppError(
        `Tugas memakai tool yang tidak tersedia untuk agent: ${unknown.tool}.`,
        400,
        "VALIDATION_ERROR",
      );
    }
  }

  const feedback: AgentFeedback = createFeedback({
    runId: ctx.runId,
    tasks,
    messages,
    emit,
  });
  const callsUsed = { count: 0 };

  try {
    for (let step = 1; step <= MAX_AGENT_STEPS; step++) {
      const pending = tasks.some((t) => t.status === "pending");
      const reply = await callModel(llm, messages, visibleTools, pending);
      chargeUsage(usage, reply, maxTokens);

      if (reply.toolCalls.length === 0) {
        const thinking = reply.thinking?.trim() || reply.text.trim();
        let finalText = reply.text.trim() ? sanitizeFinalAnswer(reply.text) : "";
        if (!finalText) {
          // Model berhenti tanpa jawaban (mis. seluruh kuota token habis di reasoning).
          finalText = await retryFinalAnswer(messages, llm, visibleTools, usage, maxTokens);
        }
        await finishAgentRun(
          { runId: ctx.runId, tasks, emit, markPendingDone: true },
          finalText,
          step,
          thinking,
        );
        return { text: finalText, steps: step, runId: ctx.runId, tasks, usage };
      }

      messages.push({ role: "assistant", content: reply.text, toolCalls: reply.toolCalls });
      const stepCalls = reply.toolCalls.slice(0, MAX_TOOL_CALLS_PER_STEP);
      for (const call of reply.toolCalls.slice(MAX_TOOL_CALLS_PER_STEP)) {
        messages.push({
          role: "tool",
          content: toolOutputForModel(
            `Tool call dipotong: maksimal ${MAX_TOOL_CALLS_PER_STEP} panggilan per langkah.`,
          ),
          toolCallId: call.id,
        });
      }
      for (const call of stepCalls) {
        await handleToolCall(
          {
            tools,
            ctx,
            tasks,
            messages,
            executedOutputs,
            emit,
            feedback,
            maxToolCalls,
            callsUsed,
          },
          step,
          call,
          reply,
        );
      }

      const stopped = feedback.guardrailStop();
      if (stopped) {
        const text = `Berhenti, ditolak guardrail berulang: ${stopped}`;
        await finishAgentRun({ runId: ctx.runId, tasks, emit }, text, step);
        return { text, steps: step, runId: ctx.runId, tasks, usage };
      }
      // Semua tugas tuntas: berhenti deterministik, jangan beri model
      // kesempatan memanggil tool tambahan di luar rencana.
      if (tasks.length && tasks.every((t) => t.status === "done")) {
        const text = `Semua tugas selesai: ${tasks.map((t) => t.label).join(", ")}.`;
        await finishAgentRun({ runId: ctx.runId, tasks, emit }, text, step);
        return { text, steps: step, runId: ctx.runId, tasks, usage };
      }
    }
    throw new AppError(`Agent melewati batas ${MAX_AGENT_STEPS} langkah.`, 500, "INTERNAL_ERROR");
  } catch (error) {
    for (const task of tasks) if (task.status === "running") task.status = "failed";
    await trace.updateRun(ctx.runId, { tasks, status: "failed" });
    throw error;
  }
}
