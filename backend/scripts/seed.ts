import { closeDb } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { seedTpiAccount } from "../src/db/seed";

await migrate();
const tpi = await seedTpiAccount();
if (tpi.status === "skipped") {
  console.error(
    "SEED_TPI_EMAIL dan SEED_TPI_PASSWORD belum diisi di backend/.env; tidak ada akun yang dibuat.",
  );
  process.exitCode = 1;
} else {
  console.log(`Seed kosongan selesai: akun TPI (${tpi.status}) ${tpi.email}`);
}
await closeDb();
