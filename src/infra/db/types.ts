import type { Db } from "./client";

/** Transaksi Drizzle yang sedang berjalan. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Query jalan di db biasa atau di dalam transaksi. Semua fungsi repo menerima
 * ini sebagai argumen pertama, tidak ada yang memanggil getDb() sendiri, supaya
 * satu use case bisa dibungkus satu transaksi.
 */
export type Executor = Db | Tx;
