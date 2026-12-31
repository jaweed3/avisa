import { api, extractApiError, unwrap } from "../../lib/api";
import type {
  ApiEnvelope,
  DealRecord,
  DemandBoardRow,
  OfferRecord,
  OfferRespondData,
  Partner,
  RedistributedOffer,
  SupplyItem,
} from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createOfferSlice(
  set: BoardSet,
  _get: BoardGet,
): Pick<BoardState, "loadOffers" | "expireOffers" | "redistributeOffer" | "decideNegotiation"> {
  return {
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
  };
}
