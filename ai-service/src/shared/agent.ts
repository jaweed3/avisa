/** Satu langkah rencana agent, dicatat apa adanya di tabel agent_runs. */
export interface AgentTask {
  label: string;
  tool: string;
  status: "pending" | "running" | "done" | "failed";
}
