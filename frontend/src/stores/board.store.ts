import { create } from "zustand";
import { createAllocationSlice } from "./board/allocation-slice";
import { createDealSlice } from "./board/deal-slice";
import { createOfferSlice } from "./board/offer-slice";
import { createPartnerSlice } from "./board/partner-slice";
import { createReportSlice } from "./board/report-slice";
import { createSupplySlice } from "./board/supply-slice";
import { type BoardState, INITIAL_BOARD_STATE } from "./board/types";

export type { ManualAllocationLineInput } from "./board/types";

export const useBoardStore = create<BoardState>((set, get) => ({
  ...INITIAL_BOARD_STATE,
  ...createSupplySlice(set, get),
  ...createAllocationSlice(set, get),
  ...createOfferSlice(set, get),
  ...createDealSlice(set, get),
  ...createReportSlice(set, get),
  ...createPartnerSlice(set, get),
  clearError: () => set({ error: null }),
  reset: () => set(INITIAL_BOARD_STATE),
}));
