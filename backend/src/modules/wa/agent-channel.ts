import { env } from "../../config/env";
import { getDb } from "../../db/client";
import { markInboundFailed, markInboundHandled, markInboundIgnored } from "../../db/repo/inbound";
import { listOutboxDedupeKeys } from "../../db/repo/outbox";
import { findWaHistory } from "../../db/repo/wa";
import type { AuthActor } from "../../lib/auth-guard";
import { AppError } from "../../shared/errors";
import { WA_HISTORY_LIMIT } from "../../shared/limits";
import { runAgentForActor } from "../agent/run";
import { enqueueNotification } from "../notifications/service";
import { replyToPartner, type InboundMessageResult } from "../offers/inbound";
import { AGENT_DISABLED_REPLY, EMPTY_AGENT_REPLY, toHistory, truncateReply } from "./messages";
import { listPendingActions } from "./pending-store";

export type WaAgentRunner = (
  actor: AuthActor,
  input: { goal: string; history: Array<{ role: "user" | "assistant"; content: string }> },
) => Promise<{ text: string; source?: string; run_id?: string }>;

const defaultAgentRunner: WaAgentRunner = async (actor, input) => {
  const outcome = await runAgentForActor(actor, {
    goal: input.goal,
    history: input.history,
    channel: "wa",
  });
  return { text: outcome.text, source: outcome.source, run_id: outcome.run_id };
};

/**
 * Pesan balasan saat run agent gagal. Batas token hampir selalu berarti
 * pesan pengguna tidak bisa dipahami model (ketikan acak) sehingga loop
 * berputar tanpa hasil: itu bukan "gangguan", jadi minta ketik ulang
 * dengan jelas, sesuai masukan pengguna uji. Kegagalan infrastruktur
 * tetap disebut gangguan.
 */
export function replyForAgentError(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  if (/token per run|AGENT_BUDGET_EXCEEDED/i.test(reason)) {
    return "Maaf, pesanmu belum bisa saya proses. Boleh ketik ulang dengan kata yang lebih jelas ya? Misalnya sebutkan jenis ikan dan kilonya, atau ketik BANTUAN untuk contoh perintah.";
  }
  // Detail teknis (nama model, ECONNREFUSED, dsb) tidak untuk dibaca manusia;
  // alasannya tetap tercatat di inbound_messages untuk audit.
  if (
    error instanceof AppError &&
    !/LLM|ECONN|fetch|timeout|socket|internal|validasi|validation/i.test(reason)
  ) {
    return `Maaf, pesan ini belum bisa saya proses: ${reason}`;
  }
  return "Maaf, saya sedang gangguan sehingga pesan ini belum bisa diproses. Coba lagi sebentar ya.";
}

export interface AgentChannelInput {
  actor: AuthActor;
  partnerScopeId: string;
  partnerId: string | null;
  phone: string;
  inboundId: string;
  text: string;
  runner?: WaAgentRunner;
}

/**
 * Tahap terakhir router WA: teruskan pesan ke agent atas nama aktor pemilik
 * nomor (scoped lewat token aktor), kirim balasannya ke outbox, dan catat status.
 */
export async function replyWithAgent(input: AgentChannelInput): Promise<InboundMessageResult> {
  const db = getDb();
  const { actor, partnerScopeId, partnerId, phone, inboundId, text } = input;
  const base = { inboundId, ...(partnerId ? { partnerId } : {}) };

  if (!env.AGENT_ENABLED) {
    await replyToPartner(db, partnerScopeId, inboundId, AGENT_DISABLED_REPLY, phone);
    await markInboundIgnored(db, inboundId, "Agent dimatikan (AGENT_ENABLED=0).", "agent");
    return { status: "ignored", ...base, reason: "AGENT_DISABLED" };
  }

  const runner = input.runner ?? defaultAgentRunner;
  try {
    const turns = await findWaHistory(db, {
      phone,
      partnerScopeId,
      limit: WA_HISTORY_LIMIT,
      excludeInboundId: inboundId,
    });
    // Pesan rencana alokasi domain dikirim planAllocation sendiri. Kalau run
    // ini baru membuatnya, balasan akhir agent yang mengulang isi rencana yang
    // sama diganti ack pendek supaya pelelang tidak menerima dua pesan dobel.
    const planKeysBefore =
      actor.role === "pelelang"
        ? await listOutboxDedupeKeys(db, partnerScopeId, "allocation-planned:")
        : new Set<string>();
    const result = await runner(actor, { goal: text, history: toHistory(turns) });
    let reply = truncateReply(result.text.trim() || EMPTY_AGENT_REPLY);
    if (actor.role === "pelelang" && /rencana|alokasi/i.test(reply)) {
      const planKeysAfter = await listOutboxDedupeKeys(db, partnerScopeId, "allocation-planned:");
      const planSentDuringRun = [...planKeysAfter].some((key) => !planKeysBefore.has(key));
      if (planSentDuringRun) {
        const pending = await listPendingActions(actor.userId);
        const awaitingApproval = pending.some((row) => row.kind === "allocation.approve");
        reply =
          "Siap Pak/Bu, tangkapannya sudah tercatat dan rencananya sudah saya kirim " +
          "di pesan terpisah. Penawaran belum dikirim ke mitra" +
          (awaitingApproval
            ? ", balas YA kalau rencananya disetujui ya."
            : ", menunggu keputusan Bapak/Ibu.");
      }
    }
    await enqueueNotification(db, {
      partnerId: partnerScopeId,
      targetPhone: phone,
      text: reply,
      dedupeKey: `wa-agent:${inboundId}`,
    });
    await markInboundHandled(db, inboundId, { partnerId, action: "agent", kind: "agent" });
    return {
      status: "handled",
      ...base,
      action: "agent",
      ...(result.run_id || result.source
        ? {
            agent: {
              ...(result.run_id ? { runId: result.run_id } : {}),
              ...(result.source ? { source: result.source } : {}),
            },
          }
        : {}),
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await markInboundFailed(db, inboundId, reason, "agent");
    await replyToPartner(db, partnerScopeId, inboundId, replyForAgentError(error), phone);
    return { status: "failed", ...base, reason };
  }
}
