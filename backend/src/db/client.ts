import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { env } from "../config/env";
import { relations } from "./relations";

export type Db = MySql2Database<typeof relations>;

let pool: mysql.Pool | undefined;
let db: Db | undefined;

export function mysqlConnectionConfig(): mysql.PoolOptions {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ...(env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL ? { allowPublicKeyRetrieval: true } : {}),
  };
}

export function getDb(): Db {
  if (!db) {
    pool = mysql.createPool({ ...mysqlConnectionConfig(), connectionLimit: 10 });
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
    const conn = await mysql.createConnection(mysqlConnectionConfig());
    await conn.ping();
    await conn.end();
    return true;
  } catch {
    return false;
  }
}
