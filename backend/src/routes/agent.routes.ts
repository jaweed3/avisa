import { Elysia } from "elysia";
import { z } from "zod";
import { requireRole } from "../lib/auth-guard";
import { ValidationError } from "../shared/errors";
import { ok } from "../lib/response";
import { serializeAgentRun, serializeAgentTrace } from "../lib/serializers";
import { runAgentForActor } from "../modules/agent/run";
import { createPendingAction, pendingActionInputSchema } from "../modules/wa/pending";
import { getAgentLog, listAgentRuns, listTrace } from "../modules/agent-log/service";

const agentRunBodySchema = z
  .object({
    goal: z
      .string()
      .trim()
      .min(1, "Field goal wajib diisi.")
      .max(2000, "Field goal maksimal 2000 karakter."),
    tasks: z
      .array(
        z
          .object({
            label: z.string().min(1).max(200),
            tool: z.string().min(1).max(64),
          })
          .strict(),
      )
      .max(10, "Maksimal 10 tugas per run.")
      .optional(),
  })
  .strict();

export const agentRoutes = new Elysia()
  .get("/agent/runs", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    const runs = await listAgentRuns();
    return ok("Daftar histori run agen berhasil dimuat.", {
      items: runs.map(serializeAgentRun),
    });
  })
  .get("/agent/trace", async ({ request, query }) => {
    await requireRole(request.headers, ["pelelang"]);
    if (typeof query.allocation_id === "string" && query.allocation_id) {
      const trace = await listTrace(query.allocation_id);
      return ok("Jejak langkah agen berhasil dimuat.", {
        run: null,
        trace: trace.map(serializeAgentTrace),
      });
    }
    const runId = typeof query.run_id === "string" && query.run_id ? query.run_id : undefined;
    const log = await getAgentLog(runId);
    return ok(log.run ? "Jejak langkah agen berhasil dimuat." : "Belum ada jejak run agen.", {
      run: log.run ? serializeAgentRun(log.run) : null,
      trace: log.trace.map(serializeAgentTrace),
    });
  })
  .post("/agent/run", async ({ request, body }) => {
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = agentRunBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        "Validasi gagal pada input yang dikirim.",
        "VALIDATION_ERROR",
        parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      );
    }
    const result = await runAgentForActor(actor, {
      goal: parsed.data.goal,
      ...(parsed.data.tasks ? { tasks: parsed.data.tasks } : {}),
      channel: "web",
    });
    return ok("Orkestrasi agen selesai.", result);
  })
  .post("/agent/confirmations", async ({ request, body }) => {
    // Agent tidak menjalankan aksi manusia (approval, uang, batal, turun grade, tutup hari).
    // Ia hanya menyiapkan permintaan; manusia mengonfirmasi lewat balasan YA/BATAL di chat.
    const actor = await requireRole(request.headers, ["pelelang"]);
    const parsed = pendingActionInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        "Validasi gagal pada input yang dikirim.",
        "VALIDATION_ERROR",
        parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      );
    }
    // Keputusan nego disiapkan domain saat usulan mitra naik ke pelelang,
    // bukan oleh agent: agent tidak boleh mengarang permintaan keputusannya.
    if (parsed.data.kind === "offer.decide" || parsed.data.kind === "request.decide") {
      throw new ValidationError(
        "Keputusan nego dan permintaan mitra disiapkan otomatis saat usulan mitra masuk.",
        "VALIDATION_ERROR",
      );
    }
    const pending = await createPendingAction(actor, {
      kind: parsed.data.kind,
      payload: parsed.data.payload,
    });
    return ok("Permintaan konfirmasi manusia disiapkan; pengguna cukup membalas YA atau BATAL.", {
      id: pending.id,
      kind: pending.kind,
      summary: pending.summary,
      status: pending.status,
      expires_at: pending.expiresAt.toISOString(),
    });
  });
