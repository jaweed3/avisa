import { and, desc, eq, gt } from "drizzle-orm";
import { closeDb, getDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { outbox } from "../src/db/schema";
import { handleWhatsAppMessage } from "../src/modules/wa/inbound";

/**
 * Simulasi pesan WhatsApp masuk tanpa nomor asli (pipeline yang sama dengan worker).
 * Gerbang dedupe/rate limit -> kenali aktor (mitra/pelelang) -> balasan penawaran
 * deterministik atau agent -> balasan masuk outbox dan dicetak di sini.
 *
 * Contoh:
 *   bun run wa:sim --from 6285143396221 --text "ya saya ambil"
 *   bun run wa:sim --from 6281299998888 --text "laporan hari ini"
 */
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

const from = arg("from") ?? process.argv[2];
const audioPath = arg("audio");
const textArg = arg("text") ?? (audioPath ? "" : process.argv.slice(3).join(" "));
if (!from || (!textArg && !audioPath)) {
  console.error(
    'Pakai: bun run wa:sim --from <nomor> --text "<pesan>" | --audio <file.ogg>  ' +
      "(atau: bun scripts/wa-simulate-inbound.ts <nomor> <teks...>)",
  );
  process.exit(1);
}

const AUDIO_MIME: Record<string, string> = {
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  webm: "audio/webm",
};

async function loadAudio(path: string): Promise<{ base64: string; mimeType: string }> {
  const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
  const ext = path.split(".").pop()?.toLowerCase() ?? "ogg";
  return {
    base64: Buffer.from(bytes).toString("base64"),
    mimeType: AUDIO_MIME[ext] ?? "audio/ogg",
  };
}

await migrate();
const startedAt = new Date();
const audio = audioPath ? await loadAudio(audioPath) : undefined;
const result = await handleWhatsAppMessage({
  waMessageId: arg("id") ?? `sim-${crypto.randomUUID()}`,
  fromPhone: from,
  text: textArg,
  ...(audio ? { audio } : {}),
});

const db = getDb();
const replies = await db
  .select()
  .from(outbox)
  .where(
    and(gt(outbox.createdAt, new Date(startedAt.getTime() - 1000)), eq(outbox.channel, "whatsapp")),
  )
  .orderBy(desc(outbox.createdAt))
  .limit(5);

console.log(`\n[wa:sim] ${from} -> ${audioPath ? `[voice note ${audioPath}]` : `"${textArg}"`}`);
console.log(
  `[status] ${result.status}${result.reason ? ` (${result.reason})` : ""}` +
    `${result.action ? ` aksi=${result.action}` : ""}` +
    `${result.partnerId ? ` mitra=${result.partnerId}` : ""}` +
    `${result.agent?.source ? ` sumber=${result.agent.source}` : ""}`,
);
if (replies.length === 0) {
  console.log("[balasan] (tidak ada pesan keluar)");
} else {
  for (const row of replies.reverse()) {
    console.log(`\n[balasan ke ${row.partnerId}] (${row.status})`);
    console.log(row.text);
  }
  // Bersihkan hanya baris milik pesan simulasi ini supaya outbox tidak menumpuk
  // dan pesan worker lain tidak ikut terhapus.
  const ownKeys = [`reply:${result.inboundId}`, `wa-agent:${result.inboundId}`];
  for (const row of replies) {
    if (row.status === "simulated" && ownKeys.includes(row.dedupeKey)) {
      await db.delete(outbox).where(eq(outbox.id, row.id));
    }
  }
}
await closeDb();
