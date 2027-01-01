import type { AuthActor } from "../../lib/auth-guard";
import { sortPendingForReply } from "./pending-decisions";
import { executePendingAction } from "./pending-execute";
import {
  claimPendingAction,
  finishPending,
  hasExpiredPendingAction,
  listPendingActions,
  type PendingActionRecord,
} from "./pending-store";

export interface PendingReplyOutcome {
  /** True kalau pesan ini dianggap balasan konfirmasi dan sudah ditangani. */
  handled: boolean;
  action?: "confirm" | "cancel" | "ask";
  reply?: string;
}

const YES_RE =
  /^(ya+|iya+|y|nggeh|monggo|siap|ok(e|ay)?|lanjut(kan)?|setuju|betul|benar|gas|sip|boleh|silakan|proses|eksekusi|kerjakan)\b/i;
const NO_RE =
  /^(batal(kan|in)?|jangan|tidak|belum|ndak|mboten|boten|ora|gak|nggak|enggak|tolak|skip|jangan\s+jadi|tidak\s+jadi)\b/i;
const ALL_WORDS_RE = /\b(semua|semuanya)\b/i;

const STOP_WORDS = ["yang", "untuk", "sama", "terus", "lanjut", "silakan", "setuju"];

function matchesSummary(summary: string, text: string): boolean {
  const summaryLower = summary.toLowerCase();
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (word) =>
        (word.length >= 4 || (/^\d+$/.test(word) && word.length >= 2)) &&
        !STOP_WORDS.includes(word),
    );
  return words.some((word) => summaryLower.includes(word));
}

function parseOrdinal(text: string): number | null {
  const match = text.match(/\b([1-9])\b/);
  if (match?.[1]) return Number(match[1]);
  if (/\b(pertama|satu)\b/i.test(text)) return 1;
  if (/\b(kedua|dua)\b/i.test(text)) return 2;
  if (/\b(ketiga|tiga)\b/i.test(text)) return 3;
  return null;
}

function numberedList(pending: PendingActionRecord[]): string {
  return pending.map((row, index) => `${index + 1}. ${row.summary}`).join("\n");
}

function pickPending(
  pending: PendingActionRecord[],
  text: string,
): PendingActionRecord | { error: string } {
  if (pending.length === 1) return pending[0] as PendingActionRecord;
  const ordinal = parseOrdinal(text);
  if (ordinal !== null && pending[ordinal - 1]) return pending[ordinal - 1] as PendingActionRecord;
  const byKeyword = pending.filter((row) => matchesSummary(row.summary, text));
  if (byKeyword.length === 1) return byKeyword[0] as PendingActionRecord;
  return {
    error:
      `Ada ${pending.length} hal yang menunggu konfirmasi Bapak/Ibu:\n${numberedList(pending)}\n` +
      `Balas "ya <nomor>" untuk menyetujui atau "tidak <nomor>" untuk menolak (mis. "ya 1").`,
  };
}

/**
 * Tafsirkan balasan pendek pengguna atas permintaan konfirmasi yang menunggu.
 * Tanpa kode: "ya"/"lanjut"/"setuju" menjalankan, "batal"/"tidak" membatalkan.
 * Kalau ada lebih dari satu permintaan menunggu, pengguna cukup menyebut nomor
 * atau kata kuncinya ("ya yang alokasi"); selain itu ditanya balik.
 */
export async function handlePendingReply(
  actor: AuthActor,
  text: string,
  now: Date = new Date(),
): Promise<PendingReplyOutcome> {
  const trimmed = text.trim();
  const wantsYes = YES_RE.test(trimmed);
  const wantsNo = NO_RE.test(trimmed);
  if (!wantsYes && !wantsNo) return { handled: false };

  const listed = await listPendingActions(actor.userId, now);
  const pending =
    actor.role === "pelelang" ? await sortPendingForReply(actor.userId, listed, now) : listed;
  if (pending.length === 0) {
    if (await hasExpiredPendingAction(actor.userId)) {
      return {
        handled: true,
        action: "ask",
        reply:
          "Permintaan konfirmasi sebelumnya sudah kedaluwarsa, jadi tidak saya jalankan. Silakan minta lagi aksinya.",
      };
    }
    return { handled: false };
  }

  const chosen = pickPending(pending, trimmed);
  if ("error" in chosen) {
    return { handled: true, action: "ask", reply: chosen.error };
  }

  if (wantsNo && ALL_WORDS_RE.test(trimmed) && pending.length > 1) {
    // Keputusan nego tidak pernah diputus borongan: satu usulan, satu jawaban.
    if (
      pending.some(
        (row) =>
          row.kind === "offer.decide" ||
          row.kind === "request.decide" ||
          row.kind === "batch.rescue",
      )
    ) {
      return {
        handled: true,
        action: "ask",
        reply:
          `Ada ${pending.length} hal yang menunggu keputusan Bapak/Ibu:\n${numberedList(pending)}\n` +
          `Balas "ya <nomor>" untuk menyetujui atau "tidak <nomor>" untuk menolak (mis. "ya 1").`,
      };
    }
    for (const row of pending) {
      await finishPending(row.id, { status: "cancelled", result: "dibatalkan pengguna" }, now);
    }
    return { handled: true, action: "cancel", reply: "Baik, semua permintaan dibatalkan." };
  }

  if (
    wantsNo &&
    chosen.kind !== "offer.decide" &&
    chosen.kind !== "request.decide" &&
    chosen.kind !== "batch.rescue"
  ) {
    await finishPending(chosen.id, { status: "cancelled", result: "dibatalkan pengguna" }, now);
    return {
      handled: true,
      action: "cancel",
      reply: `Baik, dibatalkan: ${chosen.summary}.`,
    };
  }

  // Klaim atomik: dua balasan "YA" bersamaan hanya dieksekusi satu kali.
  if (!(await claimPendingAction(chosen.id, now))) {
    return {
      handled: true,
      action: "ask",
      reply: "Permintaan itu sudah diproses atau dibatalkan sebelumnya.",
    };
  }
  const outcome = await executePendingAction(chosen, actor, now, {
    decision: wantsNo ? "reject" : "accept",
  });
  if (
    chosen.kind === "offer.decide" ||
    chosen.kind === "request.decide" ||
    chosen.kind === "batch.rescue"
  ) {
    return { handled: true, action: "confirm", reply: outcome.message };
  }
  return {
    handled: true,
    action: "confirm",
    reply: outcome.ok
      ? `Sudah dijalankan: ${chosen.summary}.\n${outcome.message}`
      : `Maaf, gagal menjalankan: ${chosen.summary}.\n${outcome.message}`,
  };
}
