export type UserRole = "pelelang" | "mitra";
export type Grade = "A" | "B";
export type Ice = "aman" | "menipis" | "habis";
export type PartnerKind = "resto" | "pasar" | "pengolah" | "umkm";
export type BatchStatus = "draft" | "confirmed" | "allocated" | "expired";
export type AllocationStatus = "draft" | "approved" | "done";
export type OfferStatus = "sent" | "accepted" | "rejected" | "negotiating" | "expired";
export type DealStatus = "locked" | "settled" | "cancelled";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  partnerId?: string | null;
}

export interface HealthResponse {
  ok: boolean;
  db: boolean;
  aiService: boolean;
  llm: boolean;
}

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  capacityKg: number;
  grades: Grade[];
  basePrice: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
}

export interface PartnerDemand {
  id: string;
  partnerId: string;
  species: string | null;
  grade: Grade;
  kgPerDay: number;
  maxPricePerKg: number;
  active: boolean;
}

export interface DemandBoardRow {
  demand: PartnerDemand;
  partnerName: string;
  capacityFreeKg: number;
  remainingDemandKg: number;
}

export interface BatchInput {
  species: string;
  kg: number;
  grade: Grade;
  ice: Ice;
  askPricePerKg?: number;
}

export interface BatchRecord {
  id: string;
  species: string;
  kg: number;
  grade: Grade;
  ice: Ice;
  status: BatchStatus;
  askPricePerKg: number | null;
  landedAt: string;
  createdAt: string;
}

export interface SupplyItem {
  batch: BatchRecord;
  allocatedKg: number;
  remainingKg: number;
}

export interface IntakeResponse {
  text?: string;
  batches: BatchInput[];
  warnings: string[];
  source: "llm" | "fallback";
}

export interface AllocationLineDetail {
  id: string;
  allocationId: string;
  batchId: string;
  partnerId: string;
  partnerName: string;
  species: string | null;
  grade: Grade | null;
  batchKg: number | null;
  kg: number;
  pricePerKg: number;
  yesterdayPrice: number;
  tengkulakPrice: number;
  reason: string;
}

export interface AllocationDetail {
  id: string;
  status: AllocationStatus;
  createdAt: string;
  approvedAt: string | null;
  items: AllocationLineDetail[];
}

export interface OfferRecord {
  id: string;
  allocationId: string;
  batchId: string;
  partnerId: string;
  kg: number;
  pricePerKg: number;
  negotiatedPricePerKg: number | null;
  negotiatedKg: number | null;
  status: OfferStatus;
  deadlineAt: string;
  createdAt: string;
}

export interface DealRecord {
  id: string;
  offerId: string;
  batchId: string;
  partnerId: string;
  kg: number;
  actualKg: number | null;
  pricePerKg: number;
  receivable: number;
  paidAmount: number;
  status: DealStatus;
  createdAt: string;
}

export interface OfferRespondPayload {
  action: "accept" | "reject" | "negotiate";
  pricePerKg?: number;
  kg?: number;
  note?: string;
  approvedByPelelang?: boolean;
}

export interface OfferRespondResponse {
  offer: { id: string; status: OfferStatus };
  deal: DealRecord | null;
  next: string;
  redistributed: (OfferRecord & { partnerName: string }) | null;
}

export interface DailyReport {
  batches: number;
  totalKg: number;
  dealtKg: number;
  unallocatedKg: number;
  totalValue: number;
  outstandingReceivable: number;
  deals: number;
  expiredOffers: number;
  rejectedOffers: number;
}

export interface AgentTask {
  label: string;
  tool: string;
  status: "pending" | "running" | "done" | "failed";
}

export interface AgentRunRecord {
  id: string;
  goal: string;
  tasks: AgentTask[] | null;
  status: string;
  createdAt: string;
  finishedAt: string | null;
}

export interface AgentTraceRecord {
  id: string;
  runId: string;
  allocationId: string | null;
  step: number;
  tool: string;
  thinking: string | null;
  input: unknown;
  output: string;
  createdAt: string;
}

export interface AgentLogResponse {
  run: AgentRunRecord | null;
  trace: AgentTraceRecord[];
}
