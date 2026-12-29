import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

export type Db = MySql2Database<typeof schema>;

let pool: mysql.Pool | undefined;
let db: Db | undefined;

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? "mysql://avisa:avisa_dev@localhost:3306/avisa";
}

export function getDb(): Db {
  if (!db) {
    pool = mysql.createPool({ uri: databaseUrl(), connectionLimit: 10 });
    db = drizzle(pool, { schema, mode: "default" });
  }
  return db;
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
  db = undefined;
}

export async function pingDb(): Promise<boolean> {
  try {
    const conn = await mysql.createConnection(databaseUrl());
    await conn.ping();
    await conn.end();
    return true;
  } catch {
    return false;
  }
}
