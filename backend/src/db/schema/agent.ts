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
  createdAt: createdAt(),
});

export const agentRuns = mysqlTable("agent_runs", {
  id: id(),
  goal: text("goal").notNull(),
  tasks: json("tasks"),
  status: varchar("status", { length: 20 }).notNull().default("running"),
  createdAt: createdAt(),
  finishedAt: datetime("finished_at"),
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
