import { defineConfig } from "drizzle-kit";

const databaseUrl = process.env.DATABASE_URL ?? "mysql://avisa:avisa_dev@localhost:3306/avisa";

export default defineConfig({
  dialect: "mysql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databaseUrl,
  },
  verbose: true,
});
