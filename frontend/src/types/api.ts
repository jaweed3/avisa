export type UserRole = "pelelang" | "mitra";
export type Grade = "A" | "B";
export type Ice = "aman" | "menipis" | "habis";
export type FreshnessUrgency = "kritis" | "segera" | "aman";
export type PartnerKind = "resto" | "pasar" | "pengolah" | "umkm";
export type BatchStatus = "draft" | "confirmed" | "allocated" | "expired";
export type AllocationStatus = "draft" | "approved" | "done";
export type OfferStatus = "sent" | "accepted" | "rejected" | "negotiating" | "expired";
export type DealStatus = "locked" | "settled" | "cancelled";

export interface ApiEnvelope<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorBody {
  success: false;
  message: string;
  code: string;
  errors?: Array<{ field: string; message: string }>;
}

/** Better Auth native user payload (/api/auth/*). */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  partnerId?: string | null;
}

export interface HealthData {
  db: boolean;
  ai_service: boolean;
  llm: boolean;
  google_oauth?: boolean;
  storage?: boolean;
}

export type PartnerGrade = "A" | "B" | "AB";
export type InviteStatus = "valid" | "used" | "expired";

/** Undangan mitra yang baru dibuat (respons POST /api/partners/invites). */
export interface PartnerInvite {
  id: string;
  token: string;
  url: string;
  expires_at: string | null;
  status: InviteStatus;
}

/** Baris daftar undangan untuk halaman LPI (GET /api/partners/invites). */
export interface PartnerInviteRow {
  id: string;
  partner_id: string;
  partner_name: string;
  url: string;
  status: InviteStatus;
  expires_at: string | null;
  used_at: string | null;
}

/** Data undangan publik (GET /api/invites/:token). */
export interface PartnerInviteSummary {
  status: InviteStatus;
  partner_name: string;
  expires_at: string | null;
  email_hint: string | null;
}

/** Payload tambah mitra dari halaman LPI (snake_case sesuai backend). */
export interface CreatePartnerInviteInput {
  name: string;
  phone: string;
  email?: string;
  kind: PartnerKind;
  capacity_kg: number;
  grades: PartnerGrade;
  base_price: number;
  yesterday_price?: number;
  tengkulak_price?: number;
}

export interface AcceptInviteResult {
  user: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    partner_id: string;
  };
  partner: Partner;
}

export interface Partner {
  id: string;
  name: string;
  kind: PartnerKind;
  capacity_kg: number;
  grades: Grade[];
  base_price: number;
  yesterday_price: number;
  tengkulak_price: number;
}

export interface PartnerProfile extends Partner {
  phone: string | null;
}

export interface PartnerDemand {
  id: string;
  partner_id: string;
  species: string | null;
  grade: Grade;
  kg_per_day: number;
  max_price_per_kg: number;
  active: boolean;
}

export interface PartnerDemandInput {
  species: string | null;
  grade: Grade;
  kg_per_day: number;
  max_price_per_kg: number;
  active: boolean;
}

export interface DemandBoardRow {
  demand: PartnerDemand;
  partner_name: string;
  capacity_free_kg: number;
  remaining_demand_kg: number;
}

export type BoundReason = "utang" | "langganan";

export interface BatchInput {
  species: string;
  kg: number;
  grade: Grade;
  ice: Ice;
  ask_price_per_kg?: number;
  photos?: string[];
  origin_label?: string | null;
  condition_note?: string | null;
  bound_partner_id?: string;
  bound_reason?: BoundReason;
}

export interface BatchRecord {
  id: string;
  species: string;
  kg: number;
  grade: Grade;
  ice: Ice;
  status: BatchStatus;
  ask_price_per_kg: number | null;
  photos?: string[];
  origin_label?: string | null;
  condition_note?: string | null;
  bound_partner_id?: string | null;
  bound_reason?: BoundReason | null;
  landed_at: string;
  created_at: string;
}

export interface SupplyItem {
  batch: BatchRecord;
  allocated_kg: number;
  remaining_kg: number;
  freshness_minutes_left: number;
  urgency: FreshnessUrgency;
}

export interface IntakeData {
  text?: string;
  batches: BatchInput[];
  warnings: string[];
  source: "llm" | "fallback";
}

export interface AllocationLineDetail {
  id: string;
  allocation_id: string;
  batch_id: string;
  partner_id: string;
  partner_name: string;
  species: string | null;
  grade: Grade | null;
  batch_kg: number | null;
  kg: number;
  price_per_kg: number;
  yesterday_price: number;
  tengkulak_price: number;
  reason: string;
}

export interface AllocationDetail {
  id: string;
  status: AllocationStatus;
  created_at: string;
  approved_at: string | null;
  items: AllocationLineDetail[];
}

export interface OfferRecord {
  id: string;
  allocation_id: string;
  batch_id: string;
  partner_id: string;
  kg: number;
  price_per_kg: number;
  negotiated_price_per_kg: number | null;
  negotiated_kg: number | null;
  status: OfferStatus;
  deadline_at: string;
  created_at: string;
  species?: string | null;
  grade?: Grade | null;
  ice?: Ice | null;
  photos?: string[];
  origin_label?: string | null;
  condition_note?: string | null;
  redistributed_offer_id?: string | null;
}

export interface RedistributedOffer {
  id: string;
  allocation_id: string;
  batch_id: string;
  partner_id: string;
  partner_name: string;
  kg: number;
  price_per_kg: number;
  status: OfferStatus;
  deadline_at: string;
}

export interface DealRecord {
  id: string;
  offer_id: string;
  batch_id: string;
  partner_id: string;
  kg: number;
  actual_kg: number | null;
  price_per_kg: number;
  receivable: number;
  paid_amount: number;
  status: DealStatus;
  created_at: string;
  ticket_code?: string | null;
  pickup_deadline_at?: string | null;
  pickup_location?: string | null;
  species?: string | null;
  grade?: Grade | null;
  photo_url?: string | null;
  outstanding?: number;
  payment_status?: DealPaymentStatus;
  overdue_days?: number;
}

export type DealPaymentStatus = "paid" | "outstanding" | "overdue" | "cancelled";

export interface FailedBatch {
  batch_id: string;
  species: string;
  grade: Grade;
  kg: number;
  unallocated_kg: number;
  reason: string;
}

export interface ReceivableRow {
  partner_id: string;
  partner_name: string;
  open_deals: number;
  receivable: number;
  paid: number;
  outstanding: number;
  overdue_amount: number;
  overdue_deals: number;
  overdue_days: number;
  status: DealPaymentStatus;
}

export interface OfferRespondData {
  offer: { id: string; status: OfferStatus };
  deal: DealRecord | null;
  next: string;
  redistributed: RedistributedOffer | null;
}

export interface DailyReport {
  report_date: string;
  closed: boolean;
  closed_at: string | null;
  batches: number;
  total_kg: number;
  dealt_kg: number;
  unallocated_kg: number;
  total_value: number;
  outstanding_receivable: number;
  total_outstanding_receivable: number;
  deals: number;
  expired_offers: number;
  rejected_offers: number;
  allocation_speed_minutes: number;
  absorption_rate_pct: number;
  avg_diff_vs_yesterday: number;
  avg_diff_vs_tengkulak: number;
  unapproved_offers_sent: number;
  auto_approved_allocations: number;
  failed_batch_count: number;
  failed_batches: FailedBatch[];
  receivables: ReceivableRow[];
}

export interface AgentTask {
  label: string;
  tool: string;
  status: "pending" | "running" | "done" | "failed";
}

export interface AgentRunRecord {
  id: string;
  goal: string;
  tasks: AgentTask[];
  status: string;
  actor_role?: string | null;
  actor_id?: string | null;
  usage?: unknown;
  created_at: string;
  finished_at: string | null;
}

export interface AgentTraceRecord {
  id: string;
  run_id: string;
  allocation_id: string | null;
  step: number;
  tool: string;
  /** Jenis langkah: "tool" | "guardrail" | "final" (dikirim backend). */
  kind?: string | null;
  /** Kode error langkah bila pemanggilan tool gagal ditolak guardrail/backend. */
  error_code?: string | null;
  thinking: string | null;
  input: unknown;
  output: string;
  created_at: string;
}

export interface AgentLogData {
  run: AgentRunRecord | null;
  trace: AgentTraceRecord[];
}

/** Respons POST /api/agent/run (backend/src/modules/agent/run.ts AgentRunOutcome). */
export interface AgentRunResult {
  run_id: string;
  steps: number;
  /** Jawaban akhir agen; memuat instruksi approval gate (mis. "balas YA"). */
  text: string;
  source: "llm" | "fallback";
  tasks: AgentTask[];
  usage?: { input_tokens: number; output_tokens: number };
}
