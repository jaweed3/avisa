import { api, extractApiError, unwrap } from "../../lib/api";
import type { ApiEnvelope, DealRecord, DemandBoardRow, Partner, SupplyItem } from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createDealSlice(
  set: BoardSet,
  _get: BoardGet,
): Pick<BoardState, "loadDeals" | "settleDeal" | "cancelDeal" | "recordDealPayment"> {
  return {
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
  };
}
