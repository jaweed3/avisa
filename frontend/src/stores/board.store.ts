import { create } from "zustand";
import { api, extractApiError } from "../lib/api";
import type {
  AgentLogResponse,
  AllocationDetail,
  DailyReport,
  DealRecord,
  DemandBoardRow,
  HealthResponse,
  OfferRecord,
  Partner,
  SupplyItem,
} from "../types/api";

interface BoardState {
  health: HealthResponse | null;
  partners: Partner[];
  demands: DemandBoardRow[];
  supply: SupplyItem[];
  allocations: AllocationDetail[];
  offers: OfferRecord[];
  deals: DealRecord[];
  report: DailyReport | null;
  agentLog: AgentLogResponse | null;
  loading: boolean;
  error: string | null;
  loadHealth: () => Promise<void>;
  loadPelelangOverview: () => Promise<void>;
  loadAllocations: () => Promise<void>;
  loadOffers: () => Promise<void>;
  loadDeals: () => Promise<void>;
  loadReportsAndTrace: () => Promise<void>;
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
  agentLog: null,
  loading: false,
  error: null,

  loadHealth: async () => {
    try {
      const { data } = await api.get<HealthResponse>("/api/health");
      set({ health: data });
    } catch {
      set({ health: null });
    }
  },

  loadPelelangOverview: async () => {
    set({ loading: true, error: null });
    try {
      const [partnersRes, demandsRes, supplyRes, offersRes] = await Promise.all([
        api.get<Partner[]>("/api/partners"),
        api.get<{ items: DemandBoardRow[] }>("/api/demands"),
        api.get<{ items: SupplyItem[] }>("/api/supply"),
        api.get<OfferRecord[]>("/api/offers"),
      ]);
      set({
        partners: partnersRes.data,
        demands: demandsRes.data.items,
        supply: supplyRes.data.items,
        offers: offersRes.data,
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
        api.get<{ items: AllocationDetail[] }>("/api/allocations"),
        api.get<{ items: SupplyItem[] }>("/api/supply"),
        api.get<Partner[]>("/api/partners"),
      ]);
      set({
        allocations: allocRes.data.items,
        supply: supplyRes.data.items,
        partners: partnersRes.data,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadOffers: async () => {
    set({ loading: true, error: null });
    try {
      const [offersRes, partnersRes] = await Promise.all([
        api.get<OfferRecord[]>("/api/offers"),
        api.get<Partner[]>("/api/partners"),
      ]);
      set({ offers: offersRes.data, partners: partnersRes.data, loading: false });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadDeals: async () => {
    set({ loading: true, error: null });
    try {
      const [dealsRes, partnersRes] = await Promise.all([
        api.get<DealRecord[]>("/api/deals"),
        api.get<Partner[]>("/api/partners"),
      ]);
      set({ deals: dealsRes.data, partners: partnersRes.data, loading: false });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadReportsAndTrace: async () => {
    set({ loading: true, error: null });
    try {
      const [reportRes, traceRes] = await Promise.all([
        api.get<DailyReport>("/api/reports/daily"),
        api.get<AgentLogResponse>("/api/agent/trace"),
      ]);
      set({ report: reportRes.data, agentLog: traceRes.data, loading: false });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadMitraBoard: async () => {
    set({ loading: true, error: null });
    try {
      const [offersRes, demandsRes, partnersRes] = await Promise.all([
        api.get<OfferRecord[]>("/api/offers"),
        api.get<{ items: DemandBoardRow[] }>("/api/demands"),
        api.get<Partner[]>("/api/partners"),
      ]);
      set({
        offers: offersRes.data,
        demands: demandsRes.data.items,
        partners: partnersRes.data,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  clearError: () => set({ error: null }),
}));
