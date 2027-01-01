import { closeDb, getDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { listTelegramAccounts, revokeTelegramAccount } from "../src/db/repo/telegram";
import { createRegistrationCode, type TelegramRole } from "../src/modules/telegram/registration";

/**
 * Kelola pendaftaran Telegram (dijalankan admin/LPI di server, bukan endpoint publik).
 *
 * Buat kode untuk pelelang:
 *   bun scripts/telegram-code.ts --role pelelang
 * Buat kode untuk mitra (partnerId dari tabel partners):
 *   bun scripts/telegram-code.ts --role mitra --partner partner-pasar-segar
 * Nomor pemetaan eksplisit (default nomor sintetis untuk aktor tanpa WhatsApp):
 *   bun scripts/telegram-code.ts --role mitra --partner partner-pasar-segar --phone 62812xxxx
 * Lihat pemetaan dan cabut akses:
 *   bun scripts/telegram-code.ts --list
 *   bun scripts/telegram-code.ts --revoke <accountId|telegramUserId>
 *
 * Kode hanya ditampilkan sekali di sini; di database tersimpan hash-nya.
 * Bagikan kode ke orangnya lewat jalur pribadi, jangan di grup.
 */

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function maskPhone(phone: string): string {
  return phone.startsWith("999") ? "sintetis (tanpa WhatsApp)" : `${phone.slice(0, 5)}***`;
}

await migrate();
const db = getDb();

if (process.argv.includes("--list")) {
  const accounts = await listTelegramAccounts(db);
  if (accounts.length === 0) console.log("Belum ada pemetaan Telegram.");
  for (const account of accounts) {
    console.log(
      [
        account.id,
        account.status,
        account.role,
        account.partnerId ?? "-",
        `user=${account.telegramUserId ?? "-"}`,
        `nama=${account.displayName ?? "-"}`,
        `nomor=${maskPhone(account.phone)}`,
        account.codeExpiresAt ? `kode s.d. ${account.codeExpiresAt.toISOString()}` : "",
      ]
        .filter(Boolean)
        .join("  "),
    );
  }
  await closeDb();
  process.exit(0);
}

const revokeTarget = argValue("--revoke");
if (revokeTarget) {
  const accounts = await listTelegramAccounts(db);
  const account = accounts.find(
    (row) => row.id === revokeTarget || row.telegramUserId === revokeTarget,
  );
  if (!account) {
    console.error(`Pemetaan Telegram ${revokeTarget} tidak ditemukan.`);
    await closeDb();
    process.exit(1);
  }
  await revokeTelegramAccount(db, account.id);
  console.log(`Akses Telegram ${account.id} (${account.role}) dicabut.`);
  await closeDb();
  process.exit(0);
}

const role = argValue("--role") as TelegramRole | undefined;
if (role !== "pelelang" && role !== "mitra") {
  console.error(
    "Pakai: bun scripts/telegram-code.ts --role pelelang|mitra [--partner <partnerId>] [--phone <nomor>] [--ttl-hours <jam>]",
  );
  await closeDb();
  process.exit(1);
}
const ttlHours = Number(argValue("--ttl-hours") ?? 24);
const created = await createRegistrationCode({
  role,
  partnerId: argValue("--partner") ?? null,
  phone: argValue("--phone") ?? null,
  ttlMinutes: Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours * 60 : undefined,
});
console.log(
  `Kode pendaftaran Telegram untuk ${created.role}${created.partnerId ? ` (${created.partnerId})` : ""}:`,
);
console.log(`  /daftar ${created.code}`);
console.log(`Berlaku sekali pakai sampai ${created.expiresAt.toISOString()}.`);
console.log(
  created.syntheticPhone
    ? "Nomor pemetaan sintetis: aktor ini dianggap tidak punya WhatsApp, notifikasi proaktif diarahkan ke Telegram."
    : "Nomor pemetaan eksplisit dipakai pipeline; notifikasi proaktif tetap ke WhatsApp selama nomor itu aktif.",
);
console.log(
  "Minta orangnya membuka bot Telegram Avisa, kirim /start, lalu perintah /daftar di atas.",
);
await closeDb();
