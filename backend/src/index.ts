import { createApp } from "./app";
import { assertSafeRuntimeConfig, env } from "./config/env";
import { migrate } from "./db/migrate";
import { seedAuthUsers, seedPartners } from "./db/seed";
import { waMode } from "./infra/whatsapp/mode";
import { startScheduler } from "./workers/scheduler";
import { startWhatsAppWorker } from "./workers/whatsapp";

assertSafeRuntimeConfig();

if (env.AUTO_MIGRATE) {
  await migrate();
  await seedPartners();
  await seedAuthUsers();
}

const app = createApp().listen(env.PORT);
console.log(`Avisa API jalan di http://localhost:${app.server?.port}`);

if (env.SCHEDULER) {
  if (waMode() === "baileys") {
    await startWhatsAppWorker();
    console.log("Worker WhatsApp (Baileys) + scheduler jalan: outbox, pengingat, kedaluwarsa.");
  } else {
    startScheduler();
    console.log("Scheduler jalan tanpa WhatsApp (WA_MODE=simulated): kedaluwarsa dan pengingat.");
  }
}
