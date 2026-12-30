import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { seedPartners } from "../src/db/seed";
await migrate();
await seedPartners();
console.log("Seed mitra selesai.");
await closeDb();
