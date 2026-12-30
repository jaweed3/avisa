import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
await migrate();
console.log("Migrasi selesai.");
await closeDb();
