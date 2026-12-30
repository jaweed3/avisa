import { datetime, index, int, json, mysqlTable, text, varchar } from "drizzle-orm/mysql-core";

const id = () => varchar("id", { length: 36 }).primaryKey();
const createdAt = () =>
  datetime("created_at")
    .notNull()
    .$defaultFn(() => new Date());

export const events = mysqlTable("events", {
  id: id(),
  type: varchar("type", { length: 60 }).notNull(),
  entityId: varchar("entity_id", { length: 36 }).notNull(),
  payload: json("payload"),
  /** Korelasi audit: siapa yang memicu aksi dan run agent mana. */
  actorRole: varchar("actor_role", { length: 20 }),
  actorId: varchar("actor_id", { length: 36 }),
  runId: varchar("run_id", { length: 36 }),
  createdAt: createdAt(),
});

export const agentRuns = mysqlTable("agent_runs", {
  id: id(),
  goal: text("goal").notNull(),
  tasks: json("tasks"),
  status: varchar("status", { length: 20 }).notNull().default("running"),
  actorRole: varchar("actor_role", { length: 20 }),
  actorId: varchar("actor_id", { length: 36 }),
  /** Pemakaian token per run: { input_tokens, output_tokens }. (kolom token_usage: `usage` reserved di MySQL) */
  usage: json("token_usage"),
  createdAt: createdAt(),
  finishedAt: datetime("finished_at"),
});

export const idempotencyKeys = mysqlTable("idempotency_keys", {
  key: varchar("idem_key", { length: 120 }).primaryKey(),
  route: varchar("route", { length: 160 }).notNull(),
  method: varchar("method", { length: 10 }).notNull(),
  status: int("status").notNull(),
  response: json("response"),
  createdAt: createdAt(),
});

export const agentTrace = mysqlTable(
  "agent_trace",
  {
    id: id(),
    runId: varchar("run_id", { length: 36 }).notNull(),
    /** Allocation yang dirujuk input tool, diisi saat trace dicatat. */
    allocationId: varchar("allocation_id", { length: 36 }),
    step: int("step").notNull().default(0),
    tool: varchar("tool", { length: 60 }).notNull(),
    /** Jenis log: tool | guardrail | final (log reasoning tetap di thinking). */
    kind: varchar("kind", { length: 20 }).notNull().default("tool"),
    errorCode: varchar("error_code", { length: 60 }),
    thinking: text("thinking"),
    input: json("input"),
    output: text("output").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("idx_trace_run").on(table.runId),
    index("idx_trace_alloc").on(table.allocationId),
  ],
);
