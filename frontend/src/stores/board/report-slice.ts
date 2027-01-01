import { api, extractApiError, unwrap } from "../../lib/api";
import type {
  AgentLogData,
  AgentRunRecord,
  AgentRunResult,
  ApiEnvelope,
  DailyReport,
} from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createReportSlice(
  set: BoardSet,
  get: BoardGet,
): Pick<BoardState, "loadReportsAndTrace" | "closeDay" | "runAgent"> {
  return {
    loadReportsAndTrace: async (runId) => {
      set({ loading: true, error: null });
      try {
        const traceUrl = runId
          ? `/api/agent/trace?run_id=${encodeURIComponent(runId)}`
          : "/api/agent/trace";
        const [reportRes, runsRes, traceRes] = await Promise.all([
          api.get<ApiEnvelope<DailyReport>>("/api/reports/daily"),
          api.get<ApiEnvelope<{ items: AgentRunRecord[] }>>("/api/agent/runs"),
          api.get<ApiEnvelope<AgentLogData>>(traceUrl),
        ]);
        set({
          report: unwrap(reportRes),
          agentRuns: unwrap(runsRes).items,
          agentLog: unwrap(traceRes),
          loading: false,
        });
      } catch (error) {
        set({ error: extractApiError(error), loading: false });
      }
    },

    closeDay: async () => {
      const res = await api.post<ApiEnvelope<DailyReport>>("/api/reports/daily/close", {});
      const closed = unwrap(res);
      const traceUrl = "/api/agent/trace";
      const [runsRes, traceRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: AgentRunRecord[] }>>("/api/agent/runs"),
        api.get<ApiEnvelope<AgentLogData>>(traceUrl),
      ]);
      set({
        report: closed,
        agentRuns: unwrap(runsRes).items,
        agentLog: unwrap(traceRes),
        loading: false,
        error: null,
      });
      return res.data.message;
    },

    runAgent: async (goal) => {
      set({ loading: true, error: null });
      try {
        const res = await api.post<ApiEnvelope<AgentRunResult>>("/api/agent/run", { goal });
        const result = unwrap(res);
        set({ agentAnswer: result.text });
        await get().loadReportsAndTrace(result.run_id);
        return result.run_id;
      } catch (error) {
        set({ error: extractApiError(error), loading: false });
        throw error;
      }
    },
  };
}
