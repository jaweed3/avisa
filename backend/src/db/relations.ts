import { defineRelations } from "drizzle-orm";
import * as schema from "./schema";

/**
 * Relasi Drizzle v2 (drizzle-orm 1.0 RC), sekaligus dipakai oleh
 * @better-auth/drizzle-adapter/relations-v2 untuk relational queries/joins.
 */
export const relations = defineRelations(schema, (r) => ({
  user: {
    sessions: r.many.session({
      from: r.user.id,
      to: r.session.userId,
    }),
    accounts: r.many.account({
      from: r.user.id,
      to: r.account.userId,
    }),
  },
  session: {
    user: r.one.user({
      from: r.session.userId,
      to: r.user.id,
    }),
  },
  account: {
    user: r.one.user({
      from: r.account.userId,
      to: r.user.id,
    }),
  },
}));
