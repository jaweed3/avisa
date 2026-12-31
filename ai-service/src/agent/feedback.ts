import type { LlmMessage } from "../llm/types";
import { toolOutputForModel } from "./prompt";
import { trace, type AgentTask } from "./trace";
import type { AgentEvent } from "./types";

export type FeedbackTaskStatus = "keep" | "done" | "pending";

export interface FeedbackMeta {
  kind?: "tool" | "guardrail" | "final";
  errorCode?: string | null;
}

export interface AgentFeedbackRuntime {
  runId: string;
  tasks: AgentTask[];
  messages: LlmMessage[];
  emit: (event: AgentEvent) => void;
}

/**
 * Catat hasil satu tool call sebagai umpan balik ke model: update status tugas,
 * emit event, simpan trace, dan dorong pesan `tool` ke percakapan.
 * Guardrail yang sama ditolak 2x menghentikan run (model tidak akan menembusnya).
 */
export interface AgentFeedback {
  (
    step: number,
    toolName: string,
    input: unknown,
    output: string,
    thinking: string,
    callId: string,
    taskStatus?: FeedbackTaskStatus,
    meta?: FeedbackMeta,
  ): Promise<void>;
  /** Output guardrail pertama yang sudah muncul 2x, atau null kalau belum. */
  guardrailStop(): string | null;
}

export function createFeedback(runtime: AgentFeedbackRuntime): AgentFeedback {
  const guardrailCounts = new Map<string, number>();
  let guardrailStop: string | null = null;

  const feedback = (async (
    step: number,
    toolName: string,
    input: unknown,
    output: string,
    thinking: string,
    callId: string,
    taskStatus: FeedbackTaskStatus = "keep",
    meta: FeedbackMeta = {},
  ): Promise<void> => {
    if (taskStatus === "done") {
      const doneTask = runtime.tasks.find((t) => t.tool === toolName && t.status === "pending");
      if (doneTask) doneTask.status = "done";
    } else if (taskStatus === "pending") {
      const active = runtime.tasks.find((t) => t.tool === toolName && t.status === "running");
      if (active) active.status = "pending";
    }
    runtime.emit({
      type: "tool",
      step,
      text: output,
      tool: toolName,
      tasks: structuredClone(runtime.tasks),
    });
    await trace.record(runtime.runId, toolName, input, output, thinking, step, meta);
    await trace.updateRun(runtime.runId, { tasks: runtime.tasks });
    runtime.messages.push({
      role: "tool",
      content: toolOutputForModel(output),
      toolCallId: callId,
    });
    if (meta.kind === "guardrail") {
      const key = `${toolName}:${meta.errorCode ?? ""}`;
      const count = (guardrailCounts.get(key) ?? 0) + 1;
      guardrailCounts.set(key, count);
      if (count >= 2 && !guardrailStop) guardrailStop = output;
    }
  }) as AgentFeedback;

  feedback.guardrailStop = () => guardrailStop;
  return feedback;
}
