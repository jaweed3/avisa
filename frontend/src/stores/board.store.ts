import { create } from "zustand";
import { api, extractApiError, unwrap } from "../lib/api";
import type {
  AgentLogData,
  AgentRunRecord,
  AllocationDetail,
  ApiEnvelope,
  BatchInput,
  DailyReport,
  DealRecord,
  DemandBoardRow,
  HealthData,
  OfferRecord,
  OfferRespondData,
  OfferStatus,
  Partner,
  PartnerDemand,
  PartnerDemandInput,
  PartnerProfile,
  RedistributedOffer,
  SupplyItem,
} from "../types/api";

export interface ManualAllocationLineInput {
  batch_id: string;
  partner_id: string;
  kg: number;
  price_per_kg: number;
  reason?: string;
}

interface BoardState {
  health: HealthData | null;
  partners: Partner[];
  partnerProfile: PartnerProfile | null;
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
  loadSupply: () => Promise<void>;
  loadPartners: () => Promise<void>;
  createBatch: (input: BatchInput) => Promise<void>;
  updateBatch: (
    id: string,
    patch: Omit<Partial<BatchInput>, "ask_price_per_kg"> & { ask_price_per_kg?: number | null },
  ) => Promise<void>;
  downgradeBatch: (id: string) => Promise<string>;
  deleteBatch: (id: string) => Promise<void>;
  loadPelelangOverview: () => Promise<void>;
  loadAllocations: () => Promise<void>;
  planAllocation: (batchIds: string[]) => Promise<AllocationDetail | null>;
  createManualAllocation: (items: ManualAllocationLineInput[]) => Promise<AllocationDetail | null>;
  reviseAllocationLines: (
    allocationId: string,
    items: Array<{ line_id: string; kg: number; price_per_kg: number }>,
  ) => Promise<void>;
  approveAllocation: (allocationId: string) => Promise<void>;
  deleteDraftAllocation: (allocationId: string) => Promise<void>;
  loadOffers: (status?: OfferStatus | "") => Promise<void>;
  expireOffers: () => Promise<number>;
  redistributeOffer: (
    offerId: string,
    manual?: { partner_id: string; kg: number; price_per_kg: number },
  ) => Promise<{ message: string; redistributed: RedistributedOffer | null }>;
  decideNegotiation: (offerId: string, decision: "accept" | "reject") => Promise<OfferRespondData>;
  loadDeals: () => Promise<void>;
  settleDeal: (dealId: string, actualKg: number, paidAmount: number) => Promise<string>;
  cancelDeal: (dealId: string, reason?: string) => Promise<string>;
  recordDealPayment: (dealId: string, amount: number) => Promise<string>;
  loadReportsAndTrace: (runId?: string) => Promise<void>;
  closeDay: () => Promise<string>;
  runAgent: (goal: string) => Promise<string>;
  loadMitraBoard: () => Promise<void>;
  loadPartnerProfile: () => Promise<void>;
  updatePartnerPhone: (phone: string | null) => Promise<string>;
  saveMitraDemand: (payload: PartnerDemandInput) => Promise<PartnerDemand>;
  clearError: () => void;
  reset: () => void;
}

const INITIAL_BOARD_STATE = {
  health: null,
  partners: [],
  partnerProfile: null,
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
};

export const useBoardStore = create<BoardState>((set, get) => ({
  ...INITIAL_BOARD_STATE,

  loadHealth: async () => {
    try {
      const res = await api.get<ApiEnvelope<HealthData>>("/api/health");
      set({ health: unwrap(res) });
    } catch {
      set({ health: null });
    }
  },

  loadSupply: async () => {
    set({ loading: true, error: null });
    try {
      const supplyRes = await api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply");
      set({ supply: unwrap(supplyRes).items, loading: false });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadPartners: async () => {
    try {
      const partnersRes = await api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners");
      set({ partners: unwrap(partnersRes).items });
    } catch (error) {
      set({ error: extractApiError(error) });
    }
  },

  createBatch: async (input) => {
    await api.post("/api/batches", { batches: [input] });
    const supplyRes = await api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply");
    set({ supply: unwrap(supplyRes).items });
  },

  updateBatch: async (id, patch) => {
    await api.patch(`/api/batches/${id}`, patch);
    const supplyRes = await api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply");
    set({ supply: unwrap(supplyRes).items });
  },

  downgradeBatch: async (id) => {
    const res = await api.post<ApiEnvelope<{ expired_offers: number }>>(
      `/api/batches/${id}/downgrade`,
      {},
    );
    const [supplyRes, offersRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
    ]);
    set({ supply: unwrap(supplyRes).items, offers: unwrap(offersRes).items });
    return res.data.message;
  },

  deleteBatch: async (id) => {
    await api.delete(`/api/batches/${id}`);
    const supplyRes = await api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply");
    set({ supply: unwrap(supplyRes).items });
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
      const [allocRes, supplyRes, partnersRes, demandsRes, healthRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
        api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
        api.get<ApiEnvelope<HealthData>>("/api/health").catch(() => null),
      ]);
      set({
        allocations: unwrap(allocRes).items,
        supply: unwrap(supplyRes).items,
        partners: unwrap(partnersRes).items,
        demands: unwrap(demandsRes).items,
        ...(healthRes ? { health: unwrap(healthRes) } : {}),
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  planAllocation: async (batchIds) => {
    const res = await api.post<ApiEnvelope<{ allocation?: AllocationDetail } | AllocationDetail>>(
      "/api/allocations/plan",
      { batch_ids: batchIds },
    );
    const payload = unwrap(res);
    const allocation =
      payload && typeof payload === "object" && "allocation" in payload
        ? (payload.allocation ?? null)
        : (payload as AllocationDetail | null);
    const [allocRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      allocations: unwrap(allocRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
    return allocation;
  },

  createManualAllocation: async (items) => {
    const res = await api.post<ApiEnvelope<{ allocation: AllocationDetail }>>(
      "/api/allocations/manual",
      { items },
    );
    const allocation = unwrap(res).allocation ?? null;
    const [allocRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      allocations: unwrap(allocRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
    return allocation;
  },

  reviseAllocationLines: async (allocationId, items) => {
    await api.patch(`/api/allocations/${allocationId}/lines`, { items });
    const [allocRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      allocations: unwrap(allocRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
  },

  approveAllocation: async (allocationId) => {
    await api.post(`/api/allocations/${allocationId}/approve`, {});
    const [allocRes, supplyRes, demandsRes, offersRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
      api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
    ]);
    set({
      allocations: unwrap(allocRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
      offers: unwrap(offersRes).items,
    });
  },

  deleteDraftAllocation: async (allocationId) => {
    await api.delete(`/api/allocations/${allocationId}`);
    const [allocRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      allocations: unwrap(allocRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
  },

  loadOffers: async (status) => {
    set({ loading: true, error: null });
    try {
      const query = status ? `?status=${encodeURIComponent(status)}` : "";
      const [offersRes, partnersRes, demandsRes, supplyRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: OfferRecord[] }>>(`/api/offers${query}`),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
        api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      ]);
      set({
        offers: unwrap(offersRes).items,
        partners: unwrap(partnersRes).items,
        demands: unwrap(demandsRes).items,
        supply: unwrap(supplyRes).items,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  expireOffers: async () => {
    const res = await api.post<ApiEnvelope<{ items: Array<{ expired_offer_id: string }> }>>(
      "/api/offers/expire",
      {},
    );
    const count = unwrap(res).items.length;
    const [offersRes, demandsRes, supplyRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
    ]);
    set({
      offers: unwrap(offersRes).items,
      demands: unwrap(demandsRes).items,
      supply: unwrap(supplyRes).items,
    });
    return count;
  },

  redistributeOffer: async (offerId, manual) => {
    const res = await api.post<ApiEnvelope<{ redistributed: RedistributedOffer | null }>>(
      `/api/offers/${offerId}/redistribute`,
      manual ?? {},
    );
    const [offersRes, demandsRes, supplyRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
    ]);
    set({
      offers: unwrap(offersRes).items,
      demands: unwrap(demandsRes).items,
      supply: unwrap(supplyRes).items,
    });
    return { message: res.data.message, redistributed: unwrap(res).redistributed };
  },

  decideNegotiation: async (offerId, decision) => {
    const res = await api.post<ApiEnvelope<OfferRespondData>>(
      `/api/offers/${offerId}/approve-negotiation`,
      { decision, confirm: true },
    );
    const [offersRes, dealsRes, demandsRes, supplyRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
      api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
    ]);
    set({
      offers: unwrap(offersRes).items,
      deals: unwrap(dealsRes).items,
      demands: unwrap(demandsRes).items,
      supply: unwrap(supplyRes).items,
    });
    return unwrap(res);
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

  settleDeal: async (dealId, actualKg, paidAmount) => {
    const res = await api.post<ApiEnvelope<{ deal: DealRecord }>>(`/api/deals/${dealId}/settle`, {
      actual_kg: actualKg,
      paid_amount: paidAmount,
    });
    const [dealsRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      deals: unwrap(dealsRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
    return res.data.message;
  },

  cancelDeal: async (dealId, reason) => {
    const res = await api.post<ApiEnvelope<{ deal: DealRecord }>>(
      `/api/deals/${dealId}/cancel`,
      reason?.trim() ? { reason: reason.trim() } : {},
    );
    const [dealsRes, supplyRes, demandsRes] = await Promise.all([
      api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals"),
      api.get<ApiEnvelope<{ items: SupplyItem[] }>>("/api/supply"),
      api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
    ]);
    set({
      deals: unwrap(dealsRes).items,
      supply: unwrap(supplyRes).items,
      demands: unwrap(demandsRes).items,
    });
    return res.data.message;
  },

  recordDealPayment: async (dealId, amount) => {
    const res = await api.post<ApiEnvelope<{ deal: DealRecord }>>(`/api/deals/${dealId}/pay`, {
      amount,
    });
    const dealsRes = await api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals");
    set({ deals: unwrap(dealsRes).items });
    return res.data.message;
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
      const res = await api.post<ApiEnvelope<{ run_id: string }>>("/api/agent/run", { goal });
      const runId = unwrap(res).run_id;
      await get().loadReportsAndTrace(runId);
      return runId;
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
      throw error;
    }
  },

  loadMitraBoard: async () => {
    set({ loading: true, error: null });
    try {
      const [offersRes, demandsRes, partnersRes, dealsRes, profileRes] = await Promise.all([
        api.get<ApiEnvelope<{ items: OfferRecord[] }>>("/api/offers"),
        api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands"),
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        api.get<ApiEnvelope<{ items: DealRecord[] }>>("/api/deals"),
        api.get<ApiEnvelope<{ partner: PartnerProfile }>>("/api/partners/me"),
      ]);
      set({
        offers: unwrap(offersRes).items,
        demands: unwrap(demandsRes).items,
        partners: unwrap(partnersRes).items,
        deals: unwrap(dealsRes).items,
        partnerProfile: unwrap(profileRes).partner,
        loading: false,
      });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  loadPartnerProfile: async () => {
    set({ loading: true, error: null });
    try {
      const profileRes =
        await api.get<ApiEnvelope<{ partner: PartnerProfile }>>("/api/partners/me");
      set({ partnerProfile: unwrap(profileRes).partner, loading: false });
    } catch (error) {
      set({ error: extractApiError(error), loading: false });
    }
  },

  updatePartnerPhone: async (phone) => {
    const res = await api.patch<ApiEnvelope<{ partner: PartnerProfile }>>("/api/partners/me", {
      phone,
    });
    set({ partnerProfile: unwrap(res).partner });
    return res.data.message;
  },

  saveMitraDemand: async (payload) => {
    const res = await api.post<ApiEnvelope<{ demand: PartnerDemand }>>("/api/demands", payload);
    const demandsRes = await api.get<ApiEnvelope<{ items: DemandBoardRow[] }>>("/api/demands");
    set({ demands: unwrap(demandsRes).items });
    return unwrap(res).demand;
  },

  clearError: () => set({ error: null }),
  reset: () => set({ ...INITIAL_BOARD_STATE }),
}));
