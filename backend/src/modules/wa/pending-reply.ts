import type { AuthActor } from "../../lib/auth-guard";
import { sortPendingForReply } from "./pending-decisions";
import { executePendingAction } from "./pending-execute";
import {
  claimPendingAction,
  finishPending,
  hasExpiredPendingAction,
  listPendingActions,
  listPendingActionsByRole,
  type PendingActionRecord,
} from "./pending-store";

export interface PendingReplyOutcome {
  /** True kalau pesan ini dianggap balasan konfirmasi dan sudah ditangani. */
  handled: boolean;
  action?: "confirm" | "cancel" | "ask";
  reply?: string;
}

const YES_WORDS = new Set([
  "ya",
  "iya",
  "y",
  "nggeh",
  "monggo",
  "siap",
  "ok",
  "oke",
  "okay",
  "lanjut",
  "lanjutkan",
  "setuju",
  "gas",
  "sip",
  "boleh",
  "silakan",
  "proses",
  "eksekusi",
  "kerjakan",
]);
const NO_WORDS = new Set([
  "batal",
  "batalkan",
  "batalin",
  "jangan",
  "tidak",
  "belum",
  "ndak",
  "mboten",
  "boten",
  "ora",
  "gak",
  "nggak",
  "enggak",
  "tolak",
  "skip",
]);
const ADDRESS_WORDS = new Set(["pak", "bu", "mas", "mbak"]);
const ORDINAL_WORDS: Record<string, number> = {
  pertama: 1,
  satu: 1,
  kedua: 2,
  dua: 2,
  ketiga: 3,
  tiga: 3,
  keempat: 4,
  empat: 4,
  kelima: 5,
  lima: 5,
};

interface ParsedPendingReply {
  decision: "yes" | "no";
  ordinal: number | null;
  all: boolean;
}

/**
 * Grammar balasan pending sengaja ketat: kata keputusan eksplisit, boleh
 * sapaan, "semua", dan nomor urut. Kata kunci ringkasan dan digit di kalimat
 * bebas tidak pernah mengeksekusi keputusan.
 */
function parsePendingReply(text: string): ParsedPendingReply | null {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (/^ya+$/.test(word) ? "ya" : /^iya+$/.test(word) ? "iya" : word));
  let index = 0;
  while (ADDRESS_WORDS.has(words[index] ?? "")) index += 1;
  let decision: "yes" | "no";
  const first = words[index] ?? "";
  const second = words[index + 1] ?? "";
  if (
    (first === "tidak" || first === "jangan" || first === "belum") &&
    (second === "jadi" || second === "bisa")
  ) {
    decision = "no";
    index += 2;
  } else if (YES_WORDS.has(first)) {
    decision = "yes";
    index += 1;
  } else if (NO_WORDS.has(first)) {
    decision = "no";
    index += 1;
  } else {
    return null;
  }
  let all = false;
  let ordinal: number | null = null;
  for (; index < words.length; index += 1) {
    const word = words[index] ?? "";
    if (ADDRESS_WORDS.has(word) || word === "saja" || word === "aja") continue;
    if (decision === "yes" && YES_WORDS.has(word)) continue;
    if (word === "semua" || word === "semuanya") {
      if (all) return null;
      all = true;
      continue;
    }
    if (word === "yang" && ordinal === null) continue;
    const parsedOrdinal = /^[1-9]$/.test(word) ? Number(word) : ORDINAL_WORDS[word];
    if (parsedOrdinal !== undefined && ordinal === null) {
      ordinal = parsedOrdinal;
      continue;
    }
    return null;
  }
  if (all && ordinal !== null) return null;
  return { decision, ordinal, all };
}

function numberedList(pending: PendingActionRecord[]): string {
  return pending.map((row, index) => `${index + 1}. ${row.summary}`).join("\n");
}

function pickPending(
  pending: PendingActionRecord[],
  parsed: ParsedPendingReply,
): PendingActionRecord | { error: string } {
  if (parsed.ordinal !== null) {
    return (
      pending[parsed.ordinal - 1] ?? {
        error:
          `Nomor ${parsed.ordinal} tidak ada di daftar keputusan. ` +
          `Ada ${pending.length} hal yang menunggu konfirmasi Bapak/Ibu:\n${numberedList(pending)}\n` +
          `Balas "ya <nomor>" untuk menyetujui atau "tidak <nomor>" untuk menolak (mis. "ya 1").`,
      }
    );
  }
  if (pending.length === 1 || parsed.all) return pending[0] as PendingActionRecord;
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
 * dengan nomornya; selain itu ditanya balik.
 */
export async function handlePendingReply(
  actor: AuthActor,
  text: string,
  now: Date = new Date(),
): Promise<PendingReplyOutcome> {
  const trimmed = text.trim();
  const parsed = parsePendingReply(trimmed);
  if (!parsed) return { handled: false };
  const wantsNo = parsed.decision === "no";

  const listed =
    actor.role === "pelelang"
      ? await listPendingActionsByRole("pelelang", now)
      : await listPendingActions(actor.userId, now);
  const pending =
    actor.role === "pelelang" ? await sortPendingForReply(actor.userId, listed, now) : listed;
  const staleRemoved = listed.length - pending.length;
  if (staleRemoved > 0 && parsed.ordinal === null && !parsed.all) {
    return {
      handled: true,
      action: "ask",
      reply:
        pending.length === 0
          ? "Pak/Bu, keputusan itu sudah tidak menunggu keputusan lagi, jadi tidak saya jalankan ya."
          : `Pak/Bu, ada keputusan yang sudah tidak menunggu keputusan lagi. Yang masih menunggu:\n${numberedList(pending)}\nBalas "ya <nomor>" atau "tidak <nomor>" ya.`,
    };
  }
  if (pending.length === 0) {
    if (await hasExpiredPendingAction(actor.userId, now)) {
      return {
        handled: true,
        action: "ask",
        reply:
          "Permintaan konfirmasi sebelumnya sudah kedaluwarsa, jadi tidak saya jalankan. Silakan minta lagi aksinya.",
      };
    }
    return { handled: false };
  }

  const chosen = pickPending(pending, parsed);
  if ("error" in chosen) {
    return { handled: true, action: "ask", reply: chosen.error };
  }

  if (wantsNo && parsed.all && pending.length > 1) {
    // Keputusan nego tidak pernah diputus borongan: satu usulan, satu jawaban.
    if (
      pending.some(
        (row) =>
          row.kind === "offer.decide" ||
          row.kind === "request.decide" ||
          row.kind === "batch.rescue" ||
          row.kind === "deal.weigh" ||
          row.kind === "deal.cancel.request",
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
      await finishPending(row.id, { status: "cancelled", result: "dibatalkan pengguna" }, now, [
        "pending",
      ]);
    }
    return { handled: true, action: "cancel", reply: "Baik, semua permintaan dibatalkan." };
  }

  if (
    wantsNo &&
    chosen.kind !== "offer.decide" &&
    chosen.kind !== "request.decide" &&
    chosen.kind !== "batch.rescue" &&
    chosen.kind !== "deal.weigh" &&
    chosen.kind !== "deal.cancel.request"
  ) {
    const cancelled = await finishPending(
      chosen.id,
      { status: "cancelled", result: "dibatalkan pengguna" },
      now,
      ["pending"],
    );
    return {
      handled: true,
      action: cancelled ? "cancel" : "ask",
      reply: cancelled
        ? `Baik, dibatalkan: ${chosen.summary}.`
        : "Permintaan itu sudah diproses atau dibatalkan sebelumnya.",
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
    chosen.kind === "batch.rescue" ||
    chosen.kind === "deal.weigh" ||
    chosen.kind === "deal.cancel.request" ||
    chosen.kind === "deal.pay"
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
