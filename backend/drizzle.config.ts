import { defineConfig } from "drizzle-kit";

const dbHost = process.env.DB_HOST ?? "127.0.0.1";
const dbPort = Number(process.env.DB_PORT ?? 3306);
const dbName = process.env.DB_NAME ?? "avisa";
const dbUser = process.env.DB_USER ?? "avisa";
const dbPassword = process.env.DB_PASSWORD ?? "";

export default defineConfig({
  dialect: "mysql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    host: dbHost,
    port: dbPort,
    user: dbUser,
    password: dbPassword,
    database: dbName,
  },
  verbose: true,
});
