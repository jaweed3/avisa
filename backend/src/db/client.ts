import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { env } from "../config/env";
import { relations } from "./relations";

export type Db = MySql2Database<typeof relations>;

let pool: mysql.Pool | undefined;
let db: Db | undefined;

export function databaseUrl(): string {
  return process.env.DATABASE_URL ?? env.DATABASE_URL;
}

export function getDb(): Db {
  if (!db) {
    pool = mysql.createPool({ uri: databaseUrl(), connectionLimit: 10 });
    db = drizzle({ client: pool, relations });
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
