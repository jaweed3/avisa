import { closeDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
await migrate();
console.log("Migrasi selesai.");
await closeDb();
