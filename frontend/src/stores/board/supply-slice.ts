import { api, extractApiError, unwrap } from "../../lib/api";
import type { ApiEnvelope, HealthData, OfferRecord, Partner, SupplyItem } from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createSupplySlice(
  set: BoardSet,
  _get: BoardGet,
): Pick<
  BoardState,
  | "loadHealth"
  | "loadSupply"
  | "loadPartners"
  | "createBatch"
  | "updateBatch"
  | "downgradeBatch"
  | "deleteBatch"
> {
  return {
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
  };
}
