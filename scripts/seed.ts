import { closeDb } from "../src/infra/db/client";
import { migrate } from "../src/infra/db/migrate";
import { seedPartners } from "../src/infra/db/seed";
await migrate();
await seedPartners();
console.log("Seed mitra selesai.");
await closeDb();
