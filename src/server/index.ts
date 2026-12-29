import { Elysia } from "elysia";
import { migrate } from "../infra/db/migrate";
import { seedPartners } from "../infra/db/seed";
import { routes } from "./routes";

const port = Number(process.env.PORT ?? 3000);

if (process.env.AUTO_MIGRATE !== "0") {
  await migrate();
  await seedPartners();
}

const app = new Elysia().use(routes).listen(port);
console.log(`Avisa API jalan di http://localhost:${app.server?.port}`);
