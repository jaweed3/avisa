import { create } from "zustand";
import { createAllocationSlice } from "./board/allocation-slice";
import { createDealSlice } from "./board/deal-slice";
import { createOfferSlice } from "./board/offer-slice";
import { createPartnerSlice } from "./board/partner-slice";
import { createReportSlice } from "./board/report-slice";
import { createSupplySlice } from "./board/supply-slice";
import { type BoardState, INITIAL_BOARD_STATE } from "./board/types";

export type { ManualAllocationLineInput } from "./board/types";

/**
 * Store papan operasional: komposisi slice aksi per domain.
 * - `board/supply-slice.ts`     : health, supply, mitra, CRUD & turun grade batch
 * - `board/allocation-slice.ts` : overview pelelang, rencana, alokasi manual, revisi, approve
 * - `board/offer-slice.ts`      : daftar, kedaluwarsa, redistribusi, keputusan nego
 * - `board/deal-slice.ts`       : daftar, settle, batal, pelunasan
 * - `board/report-slice.ts`     : laporan, trace, tutup hari, run agent
 * - `board/partner-slice.ts`    : papan mitra, profil, nomor WA, kebutuhan
 */
export const useBoardStore = create<BoardState>((set, get) => ({
  ...INITIAL_BOARD_STATE,
  ...createSupplySlice(set, get),
  ...createAllocationSlice(set, get),
  ...createOfferSlice(set, get),
  ...createDealSlice(set, get),
  ...createReportSlice(set, get),
  ...createPartnerSlice(set, get),
  clearError: () => set({ error: null }),
  reset: () => set({ ...INITIAL_BOARD_STATE }),
}));
