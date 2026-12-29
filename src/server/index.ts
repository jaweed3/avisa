import { Elysia } from "elysia";
import { startScheduler } from "../workers/scheduler";
import { migrate } from "../infra/db/migrate";
import { seedPartners } from "../infra/db/seed";
import { waMode } from "../infra/whatsapp/mode";
import { startWhatsAppWorker } from "../workers/whatsapp";
import { routes } from "./routes";

const port = Number(process.env.PORT ?? 3000);

if (process.env.AUTO_MIGRATE !== "0") {
  await migrate();
  await seedPartners();
}

const app = new Elysia().use(routes).listen(port);
console.log(`Avisa API jalan di http://localhost:${app.server?.port}`);

if (process.env.SCHEDULER !== "0") {
  if (waMode() === "baileys") {
    await startWhatsAppWorker();
    console.log("Worker WhatsApp (Baileys) + scheduler jalan: outbox, pengingat, kedaluwarsa.");
  } else {
    startScheduler();
    console.log("Scheduler jalan tanpa WhatsApp (WA_MODE=simulated): kedaluwarsa dan pengingat.");
  }
}
