import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import {
  DEMO_MITRA_ACCOUNTS,
  seedDemoMitraUsers,
  seedPartners,
  seedTpiAccount,
} from "../src/db/seed";

await migrate();
const tpi = await seedTpiAccount();
if (tpi.status === "skipped") {
  console.error(
    "SEED_TPI_EMAIL dan SEED_TPI_PASSWORD wajib diisi di backend/.env sebelum menjalankan db:seed:demo.",
  );
  await closeDb();
  process.exit(1);
}
await seedPartners();
await seedDemoMitraUsers();

console.log("Seed demo selesai: akun TPI (dari env), 7 mitra, 8 demand, dan 7 akun mitra demo:");
console.log(`- [pelelang] ${tpi.email} (${tpi.status})`);
for (const mitra of DEMO_MITRA_ACCOUNTS) {
  console.log(`- [${mitra.role}] ${mitra.email} (${mitra.partnerId})`);
}
await closeDb();
