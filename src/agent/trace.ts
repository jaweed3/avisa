import { listTrace, recordTrace } from "../infra/db/repo";

export const trace = {
  async record(runId: string, tool: string, input: unknown, output: string): Promise<void> {
    try {
      await recordTrace(runId, tool, input, output);
    } catch {
      // Trace tidak boleh menjatuhkan loop agent; DB mati tercatat di health check.
    }
  },
  list: listTrace,
};
