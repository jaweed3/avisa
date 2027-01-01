import type {
  AgentLogData,
  AgentRunRecord,
  AllocationDetail,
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
} from "../../types/api";

export interface ManualAllocationLineInput {
  batch_id: string;
  partner_id: string;
  kg: number;
  price_per_kg: number;
  reason?: string;
}

export interface BoardState {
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
  /** Jawaban akhir agen dari run terakhir (instruksi approval gate ada di sini). */
  agentAnswer: string | null;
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
  completeAllocation: (allocationId: string) => Promise<void>;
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

export const INITIAL_BOARD_STATE = {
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
  agentAnswer: null,
  loading: false,
  error: null,
};

/** Setter/getter Zustand yang dibagikan ke tiap slice aksi. */
export type BoardSet = (
  partial: Partial<BoardState> | ((state: BoardState) => Partial<BoardState>),
) => void;
export type BoardGet = () => BoardState;
