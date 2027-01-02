import { createApp } from "./app";
import { assertSafeRuntimeConfig, env } from "./config/env";
import { migrate } from "./db/migrate";
import { seedDemoMitraUsers, seedPartners, seedTpiAccount } from "./db/seed";
import { waMode } from "./infra/whatsapp/mode";
import { ensurePelelangPhonesSeeded } from "./modules/wa/pelelang-phones";
import { getDb } from "./db/client";
import { startScheduler } from "./workers/scheduler";
import { startTelegramWorker } from "./workers/telegram";
import { startWhatsAppWorker } from "./workers/whatsapp";

assertSafeRuntimeConfig();

if (env.AUTO_MIGRATE) {
  await migrate();
  const tpiSeed = await seedTpiAccount();
  if (tpiSeed.status !== "skipped") {
    console.log(`Akun TPI (${tpiSeed.status}): ${tpiSeed.email}`);
  }
  if (env.DEMO_SEED_AUTH) {
    await seedPartners();
    await seedDemoMitraUsers();
  }
  // Benih bootstrap nomor LPI dari env ke database; sesudah ini database
  // yang jadi sumber kebenaran (tambah/hapus tanpa edit env/restart).
  await ensurePelelangPhonesSeeded(getDb());
}

const app = createApp().listen({ hostname: env.HOST, port: env.PORT });
console.log(`Avisa API jalan di http://${env.HOST}:${app.server?.port}`);

if (env.SCHEDULER) {
  if (waMode() === "baileys") {
    await startWhatsAppWorker();
    console.log("Worker WhatsApp (Baileys) + scheduler jalan: outbox, pengingat, kedaluwarsa.");
  } else {
    startScheduler();
    console.log("Scheduler jalan tanpa WhatsApp (WA_MODE=simulated): kedaluwarsa dan pengingat.");
  }
}

// Kanal Telegram adapter tipis di atas pipeline yang sama; hidup hanya bila
// TELEGRAM_BOT_TOKEN terisi, selain itu startTelegramWorker mengembalikan null.
if (startTelegramWorker()) {
  console.log("Worker Telegram jalan: long polling getUpdates + outbox telegram.");
}
