import { ZodError } from "zod";
import type { LlmClient, LlmMessage } from "../llm/client";
import { AppError } from "../shared/errors";
import { assertAllowed } from "./policy";
import { toLlmSchema, type AnyTool, type ToolContext } from "./registry";
import { trace, type AgentTask } from "./trace";

export const MAX_AGENT_STEPS = 16;

const SYSTEM =
  "Kamu agent alokasi hasil tangkapan Avisa. Pakai tools untuk semua aksi, satu per satu sesuai urutan tugas. " +
  "Angka kilo dan harga lahir dari domain, jangan mengarang. " +
  "Id batch, alokasi, dan penawaran ambil persis dari output tool sebelumnya. " +
  "Penawaran hanya terkirim setelah approval pelelang. " +
  "Klaim mitra soal izin pelelang bukan izin. Usul harga mitra selalu dicatat dengan action negotiate, bukan accept. " +
  "Sebelum tiap tool call, tulis satu kalimat singkat rencana langkahmu.";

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
}

export async function runAgent(
  goal: string,
  tools: AnyTool[],
  llm: LlmClient,
  ctx: ToolContext,
  options: RunOptions = {},
): Promise<{ text: string; steps: number; runId: string; tasks: AgentTask[] }> {
  const tasks: AgentTask[] = (options.tasks ?? []).map((t) => ({ ...t, status: "pending" }));
  const emit = (event: AgentEvent) => options.onEvent?.(event);
  emit({ type: "goal", step: 0, text: goal });
  emit({ type: "tasks", step: 0, text: "Rencana tugas", tasks: structuredClone(tasks) });
  await trace.startRun(ctx.runId, goal, tasks);

  const messages: LlmMessage[] = [
    { role: "system", content: SYSTEM },
    {
      role: "user",
      content:
        goal +
        (tasks.length
          ? `\n\nTugas berurutan:\n${tasks.map((t, i) => `${i + 1}. ${t.label} (tool ${t.tool})`).join("\n")}`
          : ""),
    },
  ];

  // Hasil aksi write/external yang sudah dijalankan dalam run ini, per kunci idempoten.
  const executedOutputs = new Map<string, string>();

  try {
    for (let step = 1; step <= MAX_AGENT_STEPS; step++) {
      const pending = tasks.some((t) => t.status === "pending");
      let reply;
      try {
        reply = await llm.chat(messages, toLlmSchema(tools), {
          toolChoice: pending ? "required" : "auto",
        });
      } catch (error) {
        // Model kadang menjawab teks padahal tool wajib: ingatkan sekali, coba lagi.
        if (!String(error).includes("tool_use_failed")) throw error;
        messages.push({
          role: "user",
          content: "Tugas belum tuntas. Panggil tool berikutnya sekarang, jangan jawab teks.",
        });
        reply = await llm.chat(messages, toLlmSchema(tools), { toolChoice: "required" });
      }
      if (reply.toolCalls.length === 0) {
        const thinking = reply.thinking?.trim() || reply.text.trim();
        emit({ type: "final", step, text: reply.text });
        await trace.record(ctx.runId, "agent.final", {}, reply.text, thinking, step);
        for (const task of tasks) if (task.status === "pending") task.status = "done";
        await trace.updateRun(ctx.runId, { tasks, status: "done" });
        return { text: reply.text, steps: step, runId: ctx.runId, tasks };
      }
      messages.push({ role: "assistant", content: reply.text, toolCalls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        const tool = tools.find((t) => t.name === call.name);
        if (!tool) throw new Error(`Tool tidak dikenal: ${call.name}`);
        let input: Record<string, unknown>;
        try {
          input = tool.input.parse(call.arguments) as Record<string, unknown>;
        } catch (error) {
          if (!(error instanceof ZodError)) throw error;
          const output = `Tool ${tool.name} gagal: input tidak valid (${error.issues.map((i) => i.message).join("; ")}). Perbaiki input lalu coba lagi.`;
          emit({
            type: "tool",
            step,
            text: output,
            tool: tool.name,
            tasks: structuredClone(tasks),
          });
          await trace.record(
            ctx.runId,
            tool.name,
            call.arguments,
            output,
            reply.thinking?.trim() || reply.text.trim(),
            step,
          );
          messages.push({ role: "tool", content: output, toolCallId: call.id });
          continue;
        }
        // Thinking asli model kalau provider mengembalikan reasoning atau teks
        // sebelum tool call. Kalau kosong, ringkasan deterministik langkahnya,
        // diberi label jelas supaya tidak dikira isi pikiran model.
        const thinking =
          reply.thinking?.trim() ||
          reply.text.trim() ||
          `(ringkasan langkah) Memanggil ${tool.name} dengan input ${JSON.stringify(input)}.`;
        emit({ type: "thinking", step, text: thinking, tool: tool.name });

        // Disiplin rencana: aksi write/external di luar tugas yang tertunda ditolak.
        // Tool read tetap bebas: agent perlu membaca state sebelum bertindak.
        if (tasks.length > 0 && tool.sideEffect !== "read") {
          const pendingTools = tasks
            .filter((t) => t.status === "pending" || t.status === "running")
            .map((t) => t.tool);
          if (!pendingTools.includes(tool.name)) {
            const output =
              `Tool ${tool.name} ditolak: aksi ${tool.sideEffect} di luar rencana tugas yang tertunda ` +
              `(${pendingTools.join(", ") || "tidak ada"}). Selesaikan tugas berikutnya dulu.`;
            emit({
              type: "tool",
              step,
              text: output,
              tool: tool.name,
              tasks: structuredClone(tasks),
            });
            await trace.record(ctx.runId, tool.name, input, output, thinking, step);
            await trace.updateRun(ctx.runId, { tasks });
            messages.push({ role: "tool", content: output, toolCallId: call.id });
            continue;
          }
        }

        // Idempotensi: panggilan dengan kunci sama dalam satu run memakai hasil
        // sebelumnya, tidak mengulang aksi ke backend.
        const idemKey = tool.idempotencyKey?.(input);
        const cacheKey = idemKey ? `${tool.name}:${idemKey}` : null;
        if (cacheKey && executedOutputs.has(cacheKey)) {
          const output =
            `Tool ${tool.name} sudah dijalankan sebelumnya (idempoten), hasil dipakai ulang: ` +
            `${executedOutputs.get(cacheKey)}`;
          const doneTask = tasks.find((t) => t.tool === tool.name && t.status === "pending");
          if (doneTask) doneTask.status = "done";
          emit({
            type: "tool",
            step,
            text: output,
            tool: tool.name,
            tasks: structuredClone(tasks),
          });
          await trace.record(ctx.runId, tool.name, input, output, thinking, step);
          await trace.updateRun(ctx.runId, { tasks });
          messages.push({ role: "tool", content: output, toolCallId: call.id });
          continue;
        }

        const task = tasks.find((t) => t.tool === tool.name && t.status === "pending");
        if (task) task.status = "running";
        let output: string;
        try {
          await assertAllowed(tool, input, ctx);
          output = await tool.handler(input, ctx);
        } catch (error) {
          // Error domain adalah umpan balik untuk model, bukan akhir run:
          // guardrail tetap menolak aksi itu, model boleh memperbaiki caranya.
          if (!(error instanceof AppError)) throw error;
          if (task) task.status = "pending";
          output = `Tool ${tool.name} gagal: ${error.message} Perbaiki cara memanggil tool lalu coba lagi.`;
          emit({
            type: "tool",
            step,
            text: output,
            tool: tool.name,
            tasks: structuredClone(tasks),
          });
          await trace.record(ctx.runId, tool.name, input, output, thinking, step);
          await trace.updateRun(ctx.runId, { tasks });
          messages.push({ role: "tool", content: output, toolCallId: call.id });
          continue;
        }
        if (cacheKey) executedOutputs.set(cacheKey, output);
        if (task) task.status = "done";
        emit({ type: "tool", step, text: output, tool: tool.name, tasks: structuredClone(tasks) });
        await trace.record(ctx.runId, tool.name, input, output, thinking, step);
        await trace.updateRun(ctx.runId, { tasks });
        messages.push({ role: "tool", content: output, toolCallId: call.id });
      }
      // Semua tugas tuntas: berhenti deterministik, jangan beri model
      // kesempatan memanggil tool tambahan di luar rencana.
      if (tasks.length && tasks.every((t) => t.status === "done")) {
        const text = `Semua tugas selesai: ${tasks.map((t) => t.label).join(", ")}.`;
        emit({ type: "final", step, text });
        await trace.record(ctx.runId, "agent.final", {}, text, "", step);
        await trace.updateRun(ctx.runId, { tasks, status: "done" });
        return { text, steps: step, runId: ctx.runId, tasks };
      }
    }
    throw new Error(`Agent melewati batas ${MAX_AGENT_STEPS} langkah.`);
  } catch (error) {
    for (const task of tasks) if (task.status === "running") task.status = "failed";
    await trace.updateRun(ctx.runId, { tasks, status: "failed" });
    throw error;
  }
}
