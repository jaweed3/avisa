import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { DEMO_ACCOUNTS, seedAuthUsers, seedPartners } from "../src/db/seed";

await migrate();
await seedPartners();
await seedAuthUsers();
console.log("Seed selesai: 7 mitra, 8 demand, dan akun demo Better Auth:");
for (const account of DEMO_ACCOUNTS) {
  console.log(
    `- [${account.role}] ${account.email}${account.partnerId ? ` (${account.partnerId})` : ""}`,
  );
}
await closeDb();
