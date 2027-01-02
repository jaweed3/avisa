import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import {
  addPelelangPhone,
  listPelelangPhones,
  removePelelangPhone,
} from "../src/modules/wa/pelelang-phones";

/**
 * Kelola nomor WhatsApp LPI di database (wa_accounts), tanpa edit env
 * dan tanpa restart backend. WA_PELELANG_PHONE hanya benih bootstrap.
 *
 *   bun scripts/pelelang-phones.ts --list
 *   bun scripts/pelelang-phones.ts --add 62812xxxx
 *   bun scripts/pelelang-phones.ts --remove 62812xxxx
 */

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

await migrate();

const add = argValue("--add");
const remove = argValue("--remove");
const phones = add
  ? await addPelelangPhone(add)
  : remove
    ? await removePelelangPhone(remove)
    : await listPelelangPhones();

console.log(
  phones.length > 0
    ? `Nomor WhatsApp LPI aktif (${phones.length}):\n${phones.map((p) => `- ${p}`).join("\n")}`
    : "Belum ada nomor WhatsApp LPI aktif di database.",
);
await closeDb();
