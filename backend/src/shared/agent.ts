/** Satu langkah rencana agent, dicatat apa adanya di tabel agent_runs. */
export interface AgentTask {
  label: string;
  tool: string;
  status: "pending" | "running" | "done" | "failed";
}

/** Konteks audit untuk events: aktor & run agent yang memicu aksi. */
export interface AuditContext {
  actorRole?: string;
  actorId?: string;
  runId?: string;
}
