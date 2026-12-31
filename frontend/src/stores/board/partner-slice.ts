import { api, extractApiError, unwrap } from "../../lib/api";
import type {
  ApiEnvelope,
  DealRecord,
  DemandBoardRow,
  OfferRecord,
  Partner,
  PartnerDemand,
  PartnerProfile,
} from "../../types/api";
import type { BoardGet, BoardSet, BoardState } from "./types";

export function createPartnerSlice(
  set: BoardSet,
  _get: BoardGet,
): Pick<
  BoardState,
  "loadMitraBoard" | "loadPartnerProfile" | "updatePartnerPhone" | "saveMitraDemand"
> {
  return {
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
  };
}
