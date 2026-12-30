import { create } from "zustand";
import { api, extractApiError, unwrap } from "../lib/api";
import type {
  AgentLogData,
  AgentRunRecord,
  AllocationDetail,
  ApiEnvelope,
  DailyReport,
  DealRecord,
  DemandBoardRow,
  HealthData,
  OfferRecord,
  OfferStatus,
  Partner,
  SupplyItem,
} from "../types/api";

interface BoardState {
  health: HealthData | null;
  partners: Partner[];
  demands: DemandBoardRow[];
  supply: SupplyItem[];
  allocations: AllocationDetail[];
  offers: OfferRecord[];
  deals: DealRecord[];
  report: DailyReport | null;
  agentRuns: AgentRunRecord[];
  agentLog: AgentLogData | null;
  loading: boolean;
  error: string | null;
  loadHealth: () => Promise<void>;
  loadPelelangOverview: () => Promise<void>;
  loadAllocations: () => Promise<void>;
  loadOffers: (status?: OfferStatus | "") => Promise<void>;
  loadDeals: () => Promise<void>;
  loadReportsAndTrace: (runId?: string) => Promise<void>;
  loadMitraBoard: () => Promise<void>;
  clearError: () => void;
}

export const useBoardStore = create<BoardState>((set) => ({
  health: null,
  partners: [],
  demands: [],
  supply: [],
  allocations: [],
  offers: [],
  deals: [],
  report: null,
  agentRuns: [],
  agentLog: null,
  loading: false,
  error: null,

  loadHealth: async () => {
    try {
      const res = await api.get<ApiEnvelope<HealthData>>("/api/health");
      set({ health: unwrap(res) });
    } catch {
      set({ health: null });
    }
  },

  loadPelelangOverview: async () => {
    set({ loading: true, error: null });
    try {
      const [partnersRes, demandsRes, supplyRes, offersRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
        api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
        api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
      ]);
      set({
        partners: unwrap(partnersRes).items,
        demands: unwrap(demandsRes).items,
        supply: unwrap(supplyRes).items,
        offers: unwrap(offersRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadAllocations: async () => {
    set({ loading: true, error: null });
    try {
      const [allocRes, supplyRes, partnersRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
        api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
      ]);
      set({
        allocations: unwrap(allocRes).items,
        supply: unwrap(supplyRes).items,
        partners: unwrap(partnersRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadOffers: async (status) => {
    set({ loading: true, error: null });
    try {
      const query = status ? `?status=${encodeURIComponent(status)}` : "";
      const [offersRes, partnersRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: OfferRecord[] }>>(`/api/offers${query}`),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
      ]);
      set({
        offers: unwrap(offersRes).items,
        partners: unwrap(partnersRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadDeals: async () => {
    set({ loading: true, error: null });
    try {
      const [dealsRes, partnersRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals"),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
      ]);
      set({
        deals: unwrap(dealsRes).items,
        partners: unwrap(partnersRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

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

  loadMitraBoard: async () => {
    set({ loading: true, error: null });
    try {
      const [offersRes, demandsRes, partnersRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
        api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
      ]);
      set({
        offers: unwrap(offersRes).items,
        demands: unwrap(demandsRes).items,
        partners: unwrap(partnersRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  clearError: () => set({ error: null }),
}));
