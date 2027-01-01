import { env } from "../../config/env";
import { getDb } from "../../db/client";
import { markInboundFailed, markInboundHandled, markInboundIgnored } from "../../db/repo/inbound";
import { findWaHistory } from "../../db/repo/wa";
import type { AuthActor } from "../../lib/auth-guard";
import { AppError } from "../../shared/errors";
import { WA_HISTORY_LIMIT } from "../../shared/limits";
import { runAgentForActor } from "../agent/run";
import { enqueueNotification } from "../notifications/service";
import { replyToPartner, type InboundMessageResult } from "../offers/inbound";
import { AGENT_DISABLED_REPLY, EMPTY_AGENT_REPLY, toHistory, truncateReply } from "./messages";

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
    const result = await runner(actor, { goal: text, history: toHistory(turns) });
    const reply = truncateReply(result.text.trim() || EMPTY_AGENT_REPLY);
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
    await replyToPartner(
      db,
      partnerScopeId,
      inboundId,
      // Detail teknis (nama model, ECONNREFUSED, dsb) tidak untuk dibaca manusia;
      // alasannya tetap tercatat di inbound_messages untuk audit.
      error instanceof AppError &&
        !/LLM|ECONN|fetch|timeout|socket|internal|token per run/i.test(reason)
        ? `Maaf, pesan ini belum bisa saya proses: ${reason}`
        : "Maaf, saya sedang gangguan sehingga pesan ini belum bisa diproses. Coba lagi sebentar ya.",
      phone,
    );
    return { status: "failed", ...base, reason };
  }
}
