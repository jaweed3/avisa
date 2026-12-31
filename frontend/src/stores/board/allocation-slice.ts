import { api, extractApiError, unwrap } from "../../lib/api";
import type {
  AllocationDetail,
  ApiEnvelope,
  DemandBoardRow,
  HealthData,
  OfferRecord,
  Partner,
  SupplyItem,
} from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createAllocationSlice(
  set: BoardSet,
  _get: BoardGet,
): Pick<
  BoardState,
  | "loadPelelangOverview"
  | "loadAllocations"
  | "planAllocation"
  | "createManualAllocation"
  | "reviseAllocationLines"
  | "approveAllocation"
  | "completeAllocation"
  | "deleteDraftAllocation"
> {
  return {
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

    completeAllocation: async (allocationId) => {
      await api.post(`/api/allocations/${allocationId}/complete`, {});
      const allocRes =
        await api.get<ApiEnvelope<{ items: AllocationDetail[] }>>("/api/allocations");
      set({ allocations: unwrap(allocRes).items });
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
  };
}
