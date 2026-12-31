import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import agentRaw from "./data/agent.json";
import allocationsRaw from "./data/allocations.json";
import dealsRaw from "./data/deals.json";
import demandsRaw from "./data/demands.json";
import healthRaw from "./data/health.json";
import intakeRaw from "./data/intake.json";
import offersRaw from "./data/offers.json";
import partnersRaw from "./data/partners.json";
import reportsRaw from "./data/reports.json";
import supplyRaw from "./data/supply.json";
import usersRaw from "./data/users.json";
import type {
  AgentRunRecord,
  AgentTraceRecord,
  AllocationDetail,
  AuthUser,
  BatchInput,
  DailyReport,
  DealRecord,
  DemandBoardRow,
  Grade,
  HealthData,
  Ice,
  IntakeData,
  OfferRecord,
  OfferStatus,
  Partner,
  PartnerDemandInput,
  PartnerProfile,
  RedistributedOffer,
  SupplyItem,
} from "../types/api";

const SESSION_KEY = "avisa_mock_user";
const DEMO_PASS = ["demo", "1234"].join("");
const MOCK_DELAY_MS = 120;

const isoFromOffset = (offsetMinutes: number): string =>
  new Date(Date.now() + offsetMinutes * 60_000).toISOString();

const generateTicketCode = (): string => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)] ?? "X";
  }
  return `AVS-${code}`;
};

const DEFAULT_PICKUP_LOCATION = "Dermaga TPI · Loket Penimbangan 1";

const randomId = (prefix: string): string =>
  `${Math.random().toString(16).slice(2, 8)}${Math.random().toString(16).slice(2, 6)}-${prefix}`;

interface MockState {
  health: HealthData;
  partners: PartnerProfile[];
  demands: DemandBoardRow[];
  supply: SupplyItem[];
  allocations: AllocationDetail[];
  offers: OfferRecord[];
  deals: DealRecord[];
  report: DailyReport;
  agentRuns: AgentRunRecord[];
  agentTraces: Record<string, AgentTraceRecord[]>;
}

function createInitialState(): MockState {
  const partners = structuredClone(partnersRaw) as PartnerProfile[];
  const demands = structuredClone(demandsRaw) as DemandBoardRow[];

  const supply: SupplyItem[] = supplyRaw.map((row) => ({
    allocated_kg: row.allocated_kg,
    remaining_kg: row.remaining_kg,
    freshness_minutes_left: row.freshness_minutes_left,
    urgency: row.urgency as SupplyItem["urgency"],
    batch: {
      id: row.batch.id,
      species: row.batch.species,
      kg: row.batch.kg,
      grade: row.batch.grade as Grade,
      ice: row.batch.ice as Ice,
      status: row.batch.status as SupplyItem["batch"]["status"],
      ask_price_per_kg: row.batch.ask_price_per_kg,
      photos: row.batch.photos ?? [],
      origin_label: row.batch.origin_label ?? null,
      condition_note: row.batch.condition_note ?? null,
      landed_at: isoFromOffset(row.batch.landed_offset_minutes),
      created_at: isoFromOffset(row.batch.landed_offset_minutes),
    },
  }));

  const allocations: AllocationDetail[] = allocationsRaw.map((row) => ({
    id: row.id,
    status: row.status as AllocationDetail["status"],
    created_at: isoFromOffset(row.created_offset_minutes),
    approved_at:
      row.approved_offset_minutes !== null ? isoFromOffset(row.approved_offset_minutes) : null,
    items: structuredClone(row.items) as AllocationDetail["items"],
  }));

  const offers: OfferRecord[] = offersRaw.map((row) => ({
    id: row.id,
    allocation_id: row.allocation_id,
    batch_id: row.batch_id,
    partner_id: row.partner_id,
    kg: row.kg,
    price_per_kg: row.price_per_kg,
    negotiated_price_per_kg: row.negotiated_price_per_kg,
    negotiated_kg: row.negotiated_kg,
    status: row.status as OfferStatus,
    deadline_at: isoFromOffset(row.deadline_offset_minutes),
    created_at: isoFromOffset(row.created_offset_minutes),
  }));

  const deals: DealRecord[] = dealsRaw.map((row) => ({
    id: row.id,
    offer_id: row.offer_id,
    batch_id: row.batch_id,
    partner_id: row.partner_id,
    kg: row.kg,
    actual_kg: row.actual_kg,
    price_per_kg: row.price_per_kg,
    receivable: row.receivable,
    paid_amount: row.paid_amount,
    status: row.status as DealRecord["status"],
    ticket_code: row.ticket_code,
    pickup_location: row.pickup_location,
    pickup_deadline_at: isoFromOffset(row.pickup_deadline_offset_minutes),
    created_at: isoFromOffset(row.created_offset_minutes),
  }));

  const agentRuns: AgentRunRecord[] = agentRaw.runs.map((run) => ({
    id: run.id,
    goal: run.goal,
    tasks: structuredClone(run.tasks) as AgentRunRecord["tasks"],
    status: run.status,
    created_at: isoFromOffset(run.created_offset_minutes),
    finished_at:
      run.finished_offset_minutes !== null ? isoFromOffset(run.finished_offset_minutes) : null,
  }));

  const agentTraces: Record<string, AgentTraceRecord[]> = {};
  for (const [runId, entries] of Object.entries(agentRaw.traces)) {
    agentTraces[runId] = entries.map((e) => ({
      id: e.id,
      run_id: e.run_id,
      allocation_id: e.allocation_id,
      step: e.step,
      tool: e.tool,
      thinking: e.thinking,
      input: e.input,
      output: e.output,
      created_at: isoFromOffset(e.created_offset_minutes),
    }));
  }

  return {
    health: structuredClone(healthRaw) as HealthData,
    partners,
    demands,
    supply,
    allocations,
    offers,
    deals,
    report: structuredClone(reportsRaw) as DailyReport,
    agentRuns,
    agentTraces,
  };
}

// State mutasi disimpan in-memory saja: refresh browser otomatis kembali ke JSON awal.
const state: MockState = createInitialState();
// Draft baru hasil /plan atau /manual langsung mereservasi stok & kapasitas mitra.
// Seed draft (a1d4f2-draft) belum dipotong dari supply.json, sehingga dipotong sekali saat revisi/approve.
const reservedDraftIds = new Set<string>();
const redistributedOfferMap = new Map<string, string>();

function getPartnerFreeKg(partnerId: string): number {
  const row = state.demands.find((d) => d.demand.partner_id === partnerId);
  if (row) return Math.max(0, Number(row.capacity_free_kg.toFixed(2)));
  const partner = state.partners.find((p) => p.id === partnerId);
  return partner ? partner.capacity_kg : 0;
}

function adjustPartnerFreeKg(partnerId: string, deltaKg: number): void {
  const partner = state.partners.find((p) => p.id === partnerId);
  const maxCap = partner?.capacity_kg ?? Number.MAX_SAFE_INTEGER;
  for (const row of state.demands) {
    if (row.demand.partner_id !== partnerId) continue;
    const nextFree = Math.max(
      0,
      Math.min(maxCap, Number((row.capacity_free_kg + deltaKg).toFixed(2))),
    );
    row.capacity_free_kg = nextFree;
    row.remaining_demand_kg = row.demand.active
      ? Math.max(0, Math.min(nextFree, row.demand.kg_per_day))
      : 0;
  }
}

function adjustSupplyAllocated(batchId: string, deltaAllocatedKg: number): void {
  const item = state.supply.find((s) => s.batch.id === batchId);
  if (!item) return;
  item.allocated_kg = Math.max(
    0,
    Math.min(item.batch.kg, Number((item.allocated_kg + deltaAllocatedKg).toFixed(2))),
  );
  item.remaining_kg = Math.max(0, Number((item.batch.kg - item.allocated_kg).toFixed(2)));
  if (item.batch.status !== "expired") {
    item.batch.status = item.remaining_kg === 0 ? "allocated" : "confirmed";
  }
}

function reserveAllocationLines(lines: AllocationDetail["items"]): void {
  for (const line of lines) {
    adjustSupplyAllocated(line.batch_id, line.kg);
    adjustPartnerFreeKg(line.partner_id, -line.kg);
  }
}

function releaseAllocationLines(lines: AllocationDetail["items"]): void {
  for (const line of lines) {
    adjustSupplyAllocated(line.batch_id, -line.kg);
    adjustPartnerFreeKg(line.partner_id, line.kg);
  }
}

function readMockUser(): AuthUser | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

function writeMockUser(user: AuthUser | null): void {
  try {
    if (user) {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    } else {
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Abaikan error storage pada mode privasi ketat.
  }
}

function parseBody(data: unknown): Record<string, unknown> {
  if (!data) return {};
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof data === "object" && !(data instanceof FormData)) {
    return data as Record<string, unknown>;
  }
  return {};
}

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: status >= 200 && status < 300 ? "OK" : "Error",
    headers: {},
    config,
  };
}

function okBody<T>(message: string, data: T) {
  return { success: true as const, message, data };
}

function throwMockError(
  config: InternalAxiosRequestConfig,
  status: number,
  code: string,
  message: string,
): never {
  throw new AxiosError(
    message,
    code,
    config,
    undefined,
    makeResponse(config, status, { success: false, code, message }),
  );
}

function requireUser(config: InternalAxiosRequestConfig): AuthUser {
  const user = readMockUser();
  if (!user) {
    throwMockError(config, 401, "UNAUTHENTICATED", "Silakan login terlebih dahulu.");
  }
  return user;
}

function publicPartner(p: PartnerProfile): Partner {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    capacity_kg: p.capacity_kg,
    grades: p.grades,
    base_price: p.base_price,
    yesterday_price: p.yesterday_price,
    tengkulak_price: p.tengkulak_price,
  };
}

function enrichOffer(offer: OfferRecord): OfferRecord {
  const batch = state.supply.find((s) => s.batch.id === offer.batch_id)?.batch;
  const redistributedOfferId = redistributedOfferMap.get(offer.id) ?? null;
  if (!batch) {
    return {
      ...offer,
      redistributed_offer_id: offer.redistributed_offer_id ?? redistributedOfferId,
    };
  }
  return {
    ...offer,
    species: offer.species ?? batch.species,
    grade: offer.grade ?? batch.grade,
    ice: offer.ice ?? batch.ice,
    photos: offer.photos ?? batch.photos ?? [],
    origin_label: offer.origin_label ?? batch.origin_label ?? null,
    condition_note: offer.condition_note ?? batch.condition_note ?? null,
    redistributed_offer_id: offer.redistributed_offer_id ?? redistributedOfferId,
  };
}

function enrichDeal(deal: DealRecord): DealRecord {
  const batch = state.supply.find((s) => s.batch.id === deal.batch_id)?.batch;
  if (!batch) return deal;
  return {
    ...deal,
    species: deal.species ?? batch.species,
    grade: deal.grade ?? batch.grade,
    photo_url: deal.photo_url ?? batch.photos?.[0] ?? null,
  };
}

const KNOWN_SPECIES = [
  "tongkol",
  "cakalang",
  "kakap",
  "kembung",
  "layang",
  "tuna",
  "tenggiri",
  "kerapu",
  "cumi",
  "udang",
  "bandeng",
  "baronang",
  "selar",
];

function parseMockIntakeText(rawText: string): { batches: BatchInput[]; warnings: string[] } {
  const segments = rawText
    .split(/,|;|\bdan\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const batches: BatchInput[] = [];
  const warnings: string[] = [];

  for (const seg of segments) {
    const lower = seg.toLowerCase();
    const kgMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|kilogram)?\b/);
    if (!kgMatch) continue;
    const kg = Number(kgMatch[1]!.replace(",", "."));
    if (!Number.isFinite(kg) || kg <= 0) continue;

    const species =
      KNOWN_SPECIES.find((name) => lower.includes(name)) ?? lower.match(/^([a-z]+)/)?.[1] ?? "ikan";
    const grade: Grade = /\bgrade\s*b\b|\bkelas\s*b\b/.test(lower) ? "B" : "A";
    const ice: Ice = /habis/.test(lower)
      ? "habis"
      : /menipis|kurang/.test(lower)
        ? "menipis"
        : "aman";

    const rbMatch = lower.match(/(?:harga|rp)?\s*(\d{2,3})\s*(?:rb|ribu)/);
    const fullPriceMatch = lower.match(/(?:harga|rp)\s*(\d{1,3}(?:[.\s]\d{3})+|\d{4,6})/);
    const askPrice = rbMatch
      ? Number(rbMatch[1]) * 1000
      : fullPriceMatch
        ? Number(fullPriceMatch[1]!.replace(/[.\s]/g, ""))
        : undefined;

    batches.push({
      species,
      kg,
      grade,
      ice,
      ...(askPrice && askPrice > 0 ? { ask_price_per_kg: askPrice } : {}),
    });

    if (kg === 15 || kg === 50 || kg === 45) {
      warnings.push(
        `Pastikan berat ${species} (${kg} kg) sesuai timbangan — angka rawan salah dengar.`,
      );
    }
  }

  return { batches, warnings };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export const mockAdapter: AxiosAdapter = async (config) => {
  await delay(MOCK_DELAY_MS);

  const method = (config.method ?? "get").toUpperCase();
  const parsedUrl = new URL(config.url ?? "/", "http://localhost");
  const path = parsedUrl.pathname;
  const body = parseBody(config.data);

  // --- Auth (Better Auth native shape) ---
  if (method === "GET" && path === "/api/auth/get-session") {
    const user = readMockUser();
    return makeResponse(config, 200, user ? { user } : null);
  }

  if (method === "POST" && path === "/api/auth/sign-in/email") {
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();
    const password = String(body.password ?? "");
    const match = (usersRaw as AuthUser[]).find((u) => u.email.toLowerCase() === email);
    if (!match || password !== DEMO_PASS) {
      throwMockError(
        config,
        401,
        "INVALID_CREDENTIALS",
        "Email atau kata sandi salah. Mode mock memakai kata sandi demo1234.",
      );
    }
    writeMockUser(match);
    return makeResponse(config, 200, { user: match });
  }

  if (method === "POST" && path === "/api/auth/sign-out") {
    writeMockUser(null);
    return makeResponse(config, 200, { success: true });
  }

  // --- Health ---
  if (method === "GET" && path === "/api/health") {
    return makeResponse(config, 200, okBody("Server mock berjalan normal.", state.health));
  }

  // Semua route bisnis membutuhkan session.
  const user = requireUser(config);

  // --- Partners & Demands ---
  if (method === "GET" && path === "/api/partners") {
    return makeResponse(
      config,
      200,
      okBody("Daftar mitra berhasil dimuat.", { items: state.partners.map(publicPartner) }),
    );
  }

  if (method === "GET" && path === "/api/partners/me") {
    if (user.role !== "mitra" || !user.partnerId) {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role mitra.");
    }
    const partner = state.partners.find((p) => p.id === user.partnerId);
    if (!partner) {
      throwMockError(config, 404, "PARTNER_NOT_FOUND", "Mitra tidak ditemukan.");
    }
    return makeResponse(config, 200, okBody("Profil mitra berhasil dimuat.", { partner }));
  }

  if (method === "PATCH" && path === "/api/partners/me") {
    if (user.role !== "mitra" || !user.partnerId) {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role mitra.");
    }
    const rawPhone = body.phone;
    const phone = rawPhone === null || rawPhone === "" ? null : String(rawPhone);
    if (phone !== null && !/^62\d{8,15}$/.test(phone)) {
      throwMockError(
        config,
        400,
        "VALIDATION_ERROR",
        "Nomor WhatsApp harus format 628... (10-17 digit tanpa + atau spasi).",
      );
    }
    if (phone !== null) {
      const takenByOther = state.partners.find((p) => p.phone === phone && p.id !== user.partnerId);
      if (takenByOther) {
        throwMockError(
          config,
          409,
          "PHONE_ALREADY_USED",
          "Nomor WhatsApp sudah digunakan mitra lain.",
        );
      }
    }
    const partner = state.partners.find((p) => p.id === user.partnerId);
    if (!partner) {
      throwMockError(config, 404, "PARTNER_NOT_FOUND", "Mitra tidak ditemukan.");
    }
    partner.phone = phone;
    return makeResponse(
      config,
      200,
      okBody(
        phone
          ? "Nomor WhatsApp notifikasi berhasil disimpan (mock)."
          : "Nomor WhatsApp notifikasi berhasil dihapus (mock).",
        { partner },
      ),
    );
  }

  if (method === "GET" && path === "/api/demands") {
    const items = (
      user.role === "mitra"
        ? state.demands.filter((d) => d.demand.partner_id === user.partnerId)
        : state.demands
    ).map((row) => ({ ...row, demand: { ...row.demand } }));
    return makeResponse(config, 200, okBody("Papan kebutuhan mitra berhasil dimuat.", { items }));
  }

  if (method === "POST" && path === "/api/demands") {
    const payload = body as unknown as PartnerDemandInput & { partner_id?: string };
    const targetPartnerId =
      user.role === "mitra" ? user.partnerId : (payload.partner_id ?? user.partnerId);
    if (!targetPartnerId) {
      throwMockError(config, 400, "VALIDATION_ERROR", "partner_id wajib diisi.");
    }
    if (user.role === "mitra" && payload.partner_id && payload.partner_id !== user.partnerId) {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Mitra hanya boleh ubah kebutuhannya sendiri.");
    }
    const partner = state.partners.find((p) => p.id === targetPartnerId);
    if (!partner) {
      throwMockError(config, 404, "PARTNER_NOT_FOUND", "Mitra tidak ditemukan.");
    }
    if (!partner.grades.includes(payload.grade)) {
      throwMockError(
        config,
        400,
        "VALIDATION_ERROR",
        `${partner.name} tidak terdaftar untuk Grade ${payload.grade}.`,
      );
    }
    const kgPerDay = Number(payload.kg_per_day);
    const maxPrice = Math.round(Number(payload.max_price_per_kg));
    if (!Number.isFinite(kgPerDay) || kgPerDay <= 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Target harian harus > 0 kg.");
    }
    if (!Number.isFinite(maxPrice) || maxPrice <= 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Plafon harga harus > Rp 0.");
    }
    const species = payload.species ? String(payload.species).trim().toLowerCase() : null;
    const existing = state.demands.find(
      (row) =>
        row.demand.partner_id === targetPartnerId &&
        row.demand.species === species &&
        row.demand.grade === payload.grade,
    );
    if (existing) {
      existing.demand.kg_per_day = kgPerDay;
      existing.demand.max_price_per_kg = maxPrice;
      existing.demand.active = Boolean(payload.active);
      existing.remaining_demand_kg = existing.demand.active
        ? Math.min(existing.capacity_free_kg, existing.demand.kg_per_day)
        : 0;
      return makeResponse(
        config,
        200,
        okBody("Kebutuhan mitra berhasil diperbarui (mock).", { demand: existing.demand }),
      );
    }
    const newRow: DemandBoardRow = {
      demand: {
        id: randomId("demand"),
        partner_id: targetPartnerId,
        species,
        grade: payload.grade,
        kg_per_day: kgPerDay,
        max_price_per_kg: maxPrice,
        active: Boolean(payload.active),
      },
      partner_name: partner.name,
      capacity_free_kg: getPartnerFreeKg(partner.id),
      remaining_demand_kg: payload.active ? Math.min(getPartnerFreeKg(partner.id), kgPerDay) : 0,
    };
    state.demands.unshift(newRow);
    return makeResponse(
      config,
      200,
      okBody("Kebutuhan mitra berhasil disimpan (mock).", { demand: newRow.demand }),
    );
  }

  // --- Intake & Supply ---
  if (method === "GET" && path === "/api/supply") {
    const items = state.supply.map((s) => ({
      ...s,
      batch: { ...s.batch, photos: s.batch.photos ? [...s.batch.photos] : undefined },
    }));
    return makeResponse(config, 200, okBody("Daftar stok berhasil dimuat.", { items }));
  }

  if (
    method === "POST" &&
    (path === "/api/batches/intake" || path === "/api/batches/intake-audio")
  ) {
    const rawText = typeof body.text === "string" ? body.text.trim() : "";
    if (path === "/api/batches/intake" && rawText) {
      const parsed = parseMockIntakeText(rawText);
      if (parsed.batches.length > 0) {
        const result: IntakeData = {
          text: rawText,
          batches: parsed.batches,
          warnings: parsed.warnings,
          source: "fallback",
        };
        return makeResponse(config, 200, okBody("Ekstraksi intake mock selesai.", result));
      }
    }
    const result: IntakeData = {
      text: rawText || "tongkol 120 kilo grade A, cakalang 45 kilo grade B, es menipis",
      batches: structuredClone(intakeRaw.batches) as BatchInput[],
      warnings: [...intakeRaw.warnings],
      source: intakeRaw.source as IntakeData["source"],
    };
    return makeResponse(config, 200, okBody("Ekstraksi intake mock selesai.", result));
  }

  if (method === "POST" && path === "/api/batches") {
    const rows = Array.isArray(body.batches) ? (body.batches as BatchInput[]) : [];
    const nowIso = new Date().toISOString();
    const created = rows.map((row) => {
      const item: SupplyItem = {
        batch: {
          id: randomId("batch"),
          species: row.species,
          kg: Number(row.kg),
          grade: row.grade,
          ice: row.ice,
          status: "confirmed",
          ask_price_per_kg: row.ask_price_per_kg ?? null,
          photos: row.photos ?? [],
          origin_label: row.origin_label ?? null,
          condition_note: row.condition_note ?? null,
          landed_at: nowIso,
          created_at: nowIso,
        },
        allocated_kg: 0,
        remaining_kg: Number(row.kg),
        freshness_minutes_left: row.ice === "habis" ? 30 : row.ice === "menipis" ? 90 : 240,
        urgency: row.ice === "habis" ? "kritis" : row.ice === "menipis" ? "segera" : "aman",
      };
      state.supply.unshift(item);
      return item.batch;
    });
    return makeResponse(
      config,
      200,
      okBody(`${created.length} batch dikonfirmasi (mock).`, { batches: created }),
    );
  }

  const patchBatchMatch = path.match(/^\/api\/batches\/([^/]+)$/);
  if (method === "PATCH" && patchBatchMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const item = state.supply.find((s) => s.batch.id === patchBatchMatch[1]);
    if (!item) throwMockError(config, 404, "BATCH_NOT_FOUND", "Batch tidak ditemukan.");
    if (typeof body.kg === "number") {
      if (body.kg <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Berat batch harus lebih dari 0 kg.");
      }
      if (body.kg < item.allocated_kg) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Berat tidak boleh kurang dari jumlah yang sudah dialokasikan (${item.allocated_kg} kg).`,
        );
      }
      item.batch.kg = body.kg;
      item.remaining_kg = Math.max(0, Number((item.batch.kg - item.allocated_kg).toFixed(2)));
    }
    if (typeof body.species === "string" && body.species.trim()) {
      item.batch.species = body.species.trim().toLowerCase();
    }
    if (body.ice === "aman" || body.ice === "menipis" || body.ice === "habis") {
      item.batch.ice = body.ice;
      if (item.batch.status !== "expired") {
        item.freshness_minutes_left = body.ice === "habis" ? 20 : body.ice === "menipis" ? 65 : 210;
        item.urgency = body.ice === "habis" ? "kritis" : body.ice === "menipis" ? "segera" : "aman";
      }
    }
    if ("ask_price_per_kg" in body) {
      item.batch.ask_price_per_kg =
        body.ask_price_per_kg === null || body.ask_price_per_kg === ""
          ? null
          : Number(body.ask_price_per_kg);
    }
    if ("origin_label" in body) {
      item.batch.origin_label =
        typeof body.origin_label === "string" && body.origin_label.trim()
          ? body.origin_label.trim()
          : null;
    }
    if ("condition_note" in body) {
      item.batch.condition_note =
        typeof body.condition_note === "string" && body.condition_note.trim()
          ? body.condition_note.trim()
          : null;
    }
    if (Array.isArray(body.photos)) {
      item.batch.photos = body.photos.filter((p): p is string => typeof p === "string");
    }
    if (item.batch.status !== "expired") {
      item.batch.status = item.remaining_kg === 0 ? "allocated" : "confirmed";
    }
    return makeResponse(
      config,
      200,
      okBody("Detail batch berhasil diperbarui (mock).", { batch: item.batch }),
    );
  }

  const downgradeMatch = path.match(/^\/api\/batches\/([^/]+)\/downgrade$/);
  if (method === "POST" && downgradeMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const item = state.supply.find((s) => s.batch.id === downgradeMatch[1]);
    if (!item) throwMockError(config, 404, "BATCH_NOT_FOUND", "Batch tidak ditemukan.");
    if (item.batch.grade === "B") {
      throwMockError(config, 409, "INVALID_STATE_TRANSITION", "Batch sudah berada di Grade B.");
    }
    item.batch.grade = "B";
    let expiredCount = 0;
    for (const offer of state.offers) {
      if (
        offer.batch_id === item.batch.id &&
        (offer.status === "sent" || offer.status === "negotiating")
      ) {
        offer.status = "expired";
        expiredCount += 1;
      }
    }
    const lockedDealKg = state.deals
      .filter((d) => d.batch_id === item.batch.id && d.status !== "cancelled")
      .reduce((sum, d) => sum + d.kg, 0);
    item.allocated_kg = Math.min(item.batch.kg, lockedDealKg);
    item.remaining_kg = Math.max(0, Number((item.batch.kg - item.allocated_kg).toFixed(2)));
    if (item.batch.status !== "expired") {
      item.batch.status = item.remaining_kg === 0 ? "allocated" : "confirmed";
    }
    return makeResponse(
      config,
      200,
      okBody(
        expiredCount > 0
          ? `Grade batch diturunkan ke B; ${expiredCount} penawaran aktif dikedaluwarsakan & stok siap dialihkan ke pengolah (mock).`
          : "Grade batch diturunkan ke B dan siap dialihkan ke pengolah (mock).",
        { batch: item.batch, expired_offers: expiredCount, redistributed: [] },
      ),
    );
  }

  const deleteBatchMatch = path.match(/^\/api\/batches\/([^/]+)$/);
  if (method === "DELETE" && deleteBatchMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const idx = state.supply.findIndex((s) => s.batch.id === deleteBatchMatch[1]);
    if (idx === -1) throwMockError(config, 404, "BATCH_NOT_FOUND", "Batch tidak ditemukan.");
    const item = state.supply[idx]!;
    const hasActiveOffer = state.offers.some(
      (o) => o.batch_id === item.batch.id && (o.status === "sent" || o.status === "negotiating"),
    );
    if (item.allocated_kg > 0 || hasActiveOffer) {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Batch tidak bisa dihapus karena sudah dialokasikan (${item.allocated_kg} kg) atau memiliki penawaran aktif.`,
      );
    }
    state.supply.splice(idx, 1);
    return makeResponse(
      config,
      200,
      okBody("Batch berhasil dihapus (mock).", { id: item.batch.id }),
    );
  }

  // --- Allocations ---
  if (method === "GET" && path === "/api/allocations") {
    const items = state.allocations.map((a) => ({
      ...a,
      items: a.items.map((line) => ({ ...line })),
    }));
    return makeResponse(config, 200, okBody("Rencana alokasi berhasil dimuat.", { items }));
  }

  if (method === "POST" && path === "/api/allocations/plan") {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const batchIds = Array.isArray(body.batch_ids) ? (body.batch_ids as string[]) : [];
    if (batchIds.length === 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Pilih minimal 1 batch untuk dialokasikan.");
    }
    const uniqueBatchIds = [...new Set(batchIds)];
    const selectedSupply = uniqueBatchIds
      .map((id) => state.supply.find((s) => s.batch.id === id))
      .filter((item): item is SupplyItem => Boolean(item));
    if (selectedSupply.length !== uniqueBatchIds.length) {
      throwMockError(config, 404, "BATCH_NOT_FOUND", "Ada batch_id yang tidak ditemukan.");
    }
    const expiredBatch = selectedSupply.find((s) => s.batch.status === "expired");
    if (expiredBatch) {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Batch ${expiredBatch.batch.species} sudah kedaluwarsa dan tidak boleh dialokasikan.`,
      );
    }

    const allocId = randomId("alloc");
    const items: AllocationDetail["items"] = [];
    const tempPartnerFree = new Map<string, number>();
    for (const p of state.partners) {
      tempPartnerFree.set(p.id, getPartnerFreeKg(p.id));
    }

    const ordered = [...selectedSupply].sort(
      (a, b) => a.freshness_minutes_left - b.freshness_minutes_left,
    );
    let lineIndex = 0;
    for (const supplyItem of ordered) {
      let needKg = supplyItem.remaining_kg;
      if (needKg <= 0) continue;

      const compatible = state.partners
        .filter((p) => p.grades.includes(supplyItem.batch.grade))
        .map((partner) => {
          const speciesMatch = state.demands.some(
            (d) =>
              d.demand.active &&
              d.demand.partner_id === partner.id &&
              d.demand.grade === supplyItem.batch.grade &&
              d.demand.species?.toLowerCase() === supplyItem.batch.species.toLowerCase(),
          );
          const freeKg = tempPartnerFree.get(partner.id) ?? 0;
          return { partner, speciesMatch, freeKg };
        })
        .filter((c) => c.freeKg > 0)
        .sort((a, b) => {
          if (a.speciesMatch !== b.speciesMatch) return a.speciesMatch ? -1 : 1;
          return b.partner.base_price - a.partner.base_price;
        });

      for (const candidate of compatible) {
        if (needKg <= 0) break;
        const takeKg = Math.min(needKg, candidate.freeKg);
        if (takeKg <= 0) continue;
        tempPartnerFree.set(candidate.partner.id, Number((candidate.freeKg - takeKg).toFixed(2)));
        needKg = Number((needKg - takeKg).toFixed(2));
        const price = supplyItem.batch.ask_price_per_kg ?? candidate.partner.base_price;
        const reasonParts = [
          candidate.speciesMatch
            ? `Cocok demand ${supplyItem.batch.species} Grade ${supplyItem.batch.grade}.`
            : `Cocok Grade ${supplyItem.batch.grade} (sisa kapasitas ${candidate.freeKg} kg).`,
          `Kesegaran: ${supplyItem.urgency} (sisa ${supplyItem.freshness_minutes_left} menit).`,
        ];
        items.push({
          id: randomId(`line-${lineIndex++}`),
          allocation_id: allocId,
          batch_id: supplyItem.batch.id,
          partner_id: candidate.partner.id,
          partner_name: candidate.partner.name,
          species: supplyItem.batch.species,
          grade: supplyItem.batch.grade,
          batch_kg: supplyItem.batch.kg,
          kg: Number(takeKg.toFixed(2)),
          price_per_kg: price,
          yesterday_price: candidate.partner.yesterday_price,
          tengkulak_price: candidate.partner.tengkulak_price,
          reason: reasonParts.join(" "),
        });
      }
    }

    const newAlloc: AllocationDetail = {
      id: allocId,
      status: "draft",
      created_at: new Date().toISOString(),
      approved_at: null,
      items,
    };
    state.allocations.unshift(newAlloc);
    reserveAllocationLines(items);
    reservedDraftIds.add(allocId);
    return makeResponse(
      config,
      201,
      okBody(
        items.length > 0
          ? "Draft alokasi berhasil disusun (mock)."
          : "Tidak ada mitra dengan sisa kapasitas cocok. Gunakan Susun Manual bila perlu.",
        { allocation: newAlloc },
      ),
    );
  }

  if (method === "POST" && path === "/api/allocations/manual") {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const rawItems = Array.isArray(body.items)
      ? (body.items as Array<{
          batch_id?: string;
          partner_id?: string;
          kg?: number;
          price_per_kg?: number;
          reason?: string;
        }>)
      : [];
    if (rawItems.length === 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Tambahkan minimal 1 baris alokasi manual.");
    }

    const allocId = randomId("alloc");
    const batchUsed = new Map<string, number>();
    const partnerUsed = new Map<string, number>();
    const items: AllocationDetail["items"] = [];

    for (let idx = 0; idx < rawItems.length; idx++) {
      const entry = rawItems[idx]!;
      const supplyItem = state.supply.find((s) => s.batch.id === entry.batch_id);
      if (!supplyItem) {
        throwMockError(config, 404, "BATCH_NOT_FOUND", `Baris ${idx + 1}: batch tidak ditemukan.`);
      }
      if (supplyItem.batch.status === "expired") {
        throwMockError(
          config,
          409,
          "INVALID_STATE_TRANSITION",
          `Baris ${idx + 1}: batch ${supplyItem.batch.species} sudah kedaluwarsa.`,
        );
      }
      const partner = state.partners.find((p) => p.id === entry.partner_id);
      if (!partner) {
        throwMockError(
          config,
          404,
          "PARTNER_NOT_FOUND",
          `Baris ${idx + 1}: mitra tidak ditemukan.`,
        );
      }
      if (!partner.grades.includes(supplyItem.batch.grade)) {
        throwMockError(
          config,
          400,
          "VALIDATION_ERROR",
          `Baris ${idx + 1}: ${partner.name} tidak menerima Grade ${supplyItem.batch.grade}.`,
        );
      }
      const kg = Number(entry.kg);
      const pricePerKg = Math.round(Number(entry.price_per_kg));
      if (!Number.isFinite(kg) || kg <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", `Baris ${idx + 1}: berat harus > 0 kg.`);
      }
      if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
        throwMockError(
          config,
          400,
          "VALIDATION_ERROR",
          `Baris ${idx + 1}: harga tawaran harus > 0.`,
        );
      }

      const nextBatchKg = Number(((batchUsed.get(supplyItem.batch.id) ?? 0) + kg).toFixed(2));
      if (nextBatchKg > supplyItem.remaining_kg) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Baris ${idx + 1}: total ${supplyItem.batch.species} (${nextBatchKg} kg) melebihi sisa stok (${supplyItem.remaining_kg} kg).`,
        );
      }
      const nextPartnerKg = Number(((partnerUsed.get(partner.id) ?? 0) + kg).toFixed(2));
      const freeKg = getPartnerFreeKg(partner.id);
      if (nextPartnerKg > freeKg) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Baris ${idx + 1}: total alokasi ${partner.name} (${nextPartnerKg} kg) melebihi sisa kapasitas (${freeKg} kg).`,
        );
      }

      batchUsed.set(supplyItem.batch.id, nextBatchKg);
      partnerUsed.set(partner.id, nextPartnerKg);

      items.push({
        id: randomId(`line-${idx}`),
        allocation_id: allocId,
        batch_id: supplyItem.batch.id,
        partner_id: partner.id,
        partner_name: partner.name,
        species: supplyItem.batch.species,
        grade: supplyItem.batch.grade,
        batch_kg: supplyItem.batch.kg,
        kg,
        price_per_kg: pricePerKg,
        yesterday_price: partner.yesterday_price,
        tengkulak_price: partner.tengkulak_price,
        reason: entry.reason?.trim() || "Disusun manual oleh pelelang (tanpa LLM).",
      });
    }

    const newAlloc: AllocationDetail = {
      id: allocId,
      status: "draft",
      created_at: new Date().toISOString(),
      approved_at: null,
      items,
    };
    state.allocations.unshift(newAlloc);
    reserveAllocationLines(items);
    reservedDraftIds.add(allocId);
    return makeResponse(
      config,
      201,
      okBody("Draft alokasi manual berhasil disimpan (mock).", { allocation: newAlloc }),
    );
  }

  const patchLinesMatch = path.match(/^\/api\/allocations\/([^/]+)\/lines$/);
  if (method === "PATCH" && patchLinesMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const alloc = state.allocations.find((a) => a.id === patchLinesMatch[1]);
    if (!alloc) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
    if (alloc.status !== "draft") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Alokasi berstatus ${alloc.status}, tidak bisa direvisi.`,
      );
    }
    const updates = Array.isArray(body.items)
      ? (body.items as Array<{ line_id: string; kg?: number; price_per_kg?: number }>)
      : [];
    const updateMap = new Map(updates.map((u) => [u.line_id, u]));
    const wasReserved = reservedDraftIds.has(alloc.id);

    const proposedLines = alloc.items.map((line) => {
      const u = updateMap.get(line.id);
      const nextKg = u && typeof u.kg === "number" ? u.kg : line.kg;
      const nextPrice =
        u && typeof u.price_per_kg === "number" ? Math.round(u.price_per_kg) : line.price_per_kg;
      if (!Number.isFinite(nextKg) || nextKg <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Berat baris alokasi harus > 0 kg.");
      }
      if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Harga tawaran harus > 0.");
      }
      return { line, nextKg, nextPrice };
    });

    // Cek batas sisa batch dan kapasitas mitra dengan mengembalikan reservasi lama dulu jika sudah direservasi.
    const batchAvailable = new Map<string, number>();
    const partnerAvailable = new Map<string, number>();
    for (const s of state.supply) batchAvailable.set(s.batch.id, s.remaining_kg);
    for (const p of state.partners) partnerAvailable.set(p.id, getPartnerFreeKg(p.id));
    if (wasReserved) {
      for (const old of alloc.items) {
        batchAvailable.set(old.batch_id, (batchAvailable.get(old.batch_id) ?? 0) + old.kg);
        partnerAvailable.set(old.partner_id, (partnerAvailable.get(old.partner_id) ?? 0) + old.kg);
      }
    }
    const batchReq = new Map<string, number>();
    const partnerReq = new Map<string, number>();
    for (const { line, nextKg } of proposedLines) {
      const nextBatch = Number(((batchReq.get(line.batch_id) ?? 0) + nextKg).toFixed(2));
      const maxBatch = batchAvailable.get(line.batch_id) ?? 0;
      if (nextBatch > maxBatch) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Total ${line.species ?? line.batch_id} (${nextBatch} kg) melebihi sisa stok (${maxBatch} kg).`,
        );
      }
      const nextPartner = Number(((partnerReq.get(line.partner_id) ?? 0) + nextKg).toFixed(2));
      const maxPartner = partnerAvailable.get(line.partner_id) ?? 0;
      if (nextPartner > maxPartner) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Total alokasi ${line.partner_name} (${nextPartner} kg) melebihi sisa kapasitas (${maxPartner} kg).`,
        );
      }
      batchReq.set(line.batch_id, nextBatch);
      partnerReq.set(line.partner_id, nextPartner);
    }

    if (wasReserved) releaseAllocationLines(alloc.items);
    for (const { line, nextKg, nextPrice } of proposedLines) {
      line.kg = nextKg;
      line.price_per_kg = nextPrice;
    }
    reserveAllocationLines(alloc.items);
    reservedDraftIds.add(alloc.id);

    return makeResponse(
      config,
      200,
      okBody("Draft alokasi diperbarui (mock).", { allocation: alloc }),
    );
  }

  const deleteAllocMatch = path.match(/^\/api\/allocations\/([^/]+)$/);
  if (method === "DELETE" && deleteAllocMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const idx = state.allocations.findIndex((a) => a.id === deleteAllocMatch[1]);
    if (idx === -1) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
    const alloc = state.allocations[idx]!;
    if (alloc.status !== "draft") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Alokasi berstatus ${alloc.status} tidak bisa dihapus.`,
      );
    }
    if (reservedDraftIds.has(alloc.id)) {
      releaseAllocationLines(alloc.items);
      reservedDraftIds.delete(alloc.id);
    }
    state.allocations.splice(idx, 1);
    return makeResponse(
      config,
      200,
      okBody("Draft alokasi dihapus dan stok dikembalikan (mock).", { id: alloc.id }),
    );
  }

  const approveAllocMatch = path.match(/^\/api\/allocations\/([^/]+)\/approve$/);
  if (method === "POST" && approveAllocMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const alloc = state.allocations.find((a) => a.id === approveAllocMatch[1]);
    if (!alloc) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
    if (alloc.status !== "draft") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Alokasi berstatus ${alloc.status}, tidak bisa disetujui ulang.`,
      );
    }
    if (alloc.items.length === 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Draft alokasi kosong tidak bisa disetujui.");
    }
    if (!reservedDraftIds.has(alloc.id)) {
      reserveAllocationLines(alloc.items);
    } else {
      reservedDraftIds.delete(alloc.id);
    }
    alloc.status = "approved";
    alloc.approved_at = new Date().toISOString();
    const createdOffers: OfferRecord[] = alloc.items.map((line) => {
      const offer: OfferRecord = {
        id: randomId("offer"),
        allocation_id: alloc.id,
        batch_id: line.batch_id,
        partner_id: line.partner_id,
        kg: line.kg,
        price_per_kg: line.price_per_kg,
        negotiated_price_per_kg: null,
        negotiated_kg: null,
        status: "sent",
        deadline_at: isoFromOffset(30),
        created_at: new Date().toISOString(),
      };
      state.offers.unshift(offer);
      return offer;
    });
    return makeResponse(
      config,
      200,
      okBody("Approval gate dibuka (mock).", { allocation: alloc, offers: createdOffers }),
    );
  }

  const completeAllocMatch = path.match(/^\/api\/allocations\/([^/]+)\/complete$/);
  if (method === "POST" && completeAllocMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const alloc = state.allocations.find((a) => a.id === completeAllocMatch[1]);
    if (!alloc) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
    if (alloc.status !== "approved") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Alokasi berstatus ${alloc.status}, hanya alokasi approved yang bisa ditandai selesai.`,
      );
    }
    alloc.status = "done";
    return makeResponse(
      config,
      200,
      okBody("Rencana alokasi ditandai selesai (mock).", { allocation: alloc }),
    );
  }

  // --- Offers ---
  if (method === "GET" && path === "/api/offers") {
    const statusParam = parsedUrl.searchParams.get("status") as OfferStatus | null;
    let items =
      user.role === "mitra"
        ? state.offers.filter((o) => o.partner_id === user.partnerId)
        : state.offers;
    if (statusParam) {
      items = items.filter((o) => o.status === statusParam);
    }
    return makeResponse(
      config,
      200,
      okBody("Daftar penawaran berhasil dimuat.", {
        items: items.map((o) => ({ ...enrichOffer(o) })),
      }),
    );
  }

  if (method === "POST" && path === "/api/offers/expire") {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const now = Date.now();
    const expiredTargets = state.offers.filter(
      (o) =>
        (o.status === "sent" || o.status === "negotiating") &&
        new Date(o.deadline_at).getTime() <= now,
    );
    const items: Array<{ expired_offer_id: string; redistributed: RedistributedOffer | null }> = [];
    for (const source of expiredTargets) {
      source.status = "expired";
      adjustPartnerFreeKg(source.partner_id, source.kg);
      const batch = state.supply.find((s) => s.batch.id === source.batch_id)?.batch;
      const grade: Grade = batch?.grade ?? source.grade ?? "A";
      const candidate = state.partners
        .filter(
          (p) =>
            p.id !== source.partner_id &&
            p.grades.includes(grade) &&
            getPartnerFreeKg(p.id) >= source.kg,
        )
        .sort((a, b) => b.base_price - a.base_price)[0];
      let redistributed: RedistributedOffer | null = null;
      if (candidate) {
        const newOffer: OfferRecord = {
          id: randomId("offer"),
          allocation_id: source.allocation_id,
          batch_id: source.batch_id,
          partner_id: candidate.id,
          kg: source.kg,
          price_per_kg: candidate.base_price,
          negotiated_price_per_kg: null,
          negotiated_kg: null,
          status: "sent",
          deadline_at: isoFromOffset(25),
          created_at: new Date().toISOString(),
        };
        state.offers.unshift(newOffer);
        adjustPartnerFreeKg(candidate.id, -source.kg);
        redistributedOfferMap.set(source.id, newOffer.id);
        redistributed = {
          id: newOffer.id,
          allocation_id: newOffer.allocation_id,
          batch_id: newOffer.batch_id,
          partner_id: candidate.id,
          partner_name: candidate.name,
          kg: newOffer.kg,
          price_per_kg: newOffer.price_per_kg,
          status: newOffer.status,
          deadline_at: newOffer.deadline_at,
        };
      }
      items.push({ expired_offer_id: source.id, redistributed });
    }
    return makeResponse(
      config,
      200,
      okBody(
        items.length > 0
          ? `${items.length} penawaran kedaluwarsa diproses (mock).`
          : "Belum ada penawaran yang melewati batas waktu.",
        { items },
      ),
    );
  }

  const redistMatch = path.match(/^\/api\/offers\/([^/]+)\/redistribute$/);
  if (method === "POST" && redistMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const source = state.offers.find((o) => o.id === redistMatch[1]);
    if (!source) throwMockError(config, 404, "OFFER_NOT_FOUND", "Penawaran tidak ditemukan.");
    if (source.status !== "rejected" && source.status !== "expired") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Penawaran berstatus ${source.status} tidak bisa dialihkan ulang.`,
      );
    }
    if (redistributedOfferMap.has(source.id)) {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        "Penawaran ini sudah pernah dialihkan ulang ke mitra lain.",
      );
    }

    const batch = state.supply.find((s) => s.batch.id === source.batch_id)?.batch;
    const grade: Grade = batch?.grade ?? source.grade ?? "A";
    const manualPartnerId =
      typeof body.partner_id === "string" && body.partner_id.trim() ? body.partner_id.trim() : null;

    let candidate: PartnerProfile | undefined;
    let targetKg = source.kg;
    let targetPrice = source.price_per_kg;

    if (manualPartnerId) {
      candidate = state.partners.find((p) => p.id === manualPartnerId);
      if (!candidate) {
        throwMockError(config, 404, "PARTNER_NOT_FOUND", "Mitra tujuan tidak ditemukan.");
      }
      if (!candidate.grades.includes(grade)) {
        throwMockError(
          config,
          400,
          "VALIDATION_ERROR",
          `${candidate.name} tidak menerima Grade ${grade}.`,
        );
      }
      targetKg = body.kg !== undefined ? Number(body.kg) : source.kg;
      targetPrice =
        body.price_per_kg !== undefined
          ? Math.round(Number(body.price_per_kg))
          : candidate.base_price;
      if (!Number.isFinite(targetKg) || targetKg <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Berat pengalihan harus > 0 kg.");
      }
      const freeKg = getPartnerFreeKg(candidate.id);
      if (targetKg > freeKg) {
        throwMockError(
          config,
          409,
          "CAPACITY_EXCEEDED",
          `Kapasitas bebas ${candidate.name} tersisa ${freeKg} kg.`,
        );
      }
      if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Harga tawaran harus > 0.");
      }
    } else {
      candidate = state.partners
        .filter((p) => {
          if (p.id === source.partner_id || !p.grades.includes(grade)) return false;
          return getPartnerFreeKg(p.id) >= source.kg;
        })
        .sort((a, b) => {
          const aMatch = state.demands.some(
            (d) =>
              d.demand.active &&
              d.demand.partner_id === a.id &&
              d.demand.grade === grade &&
              d.demand.species?.toLowerCase() === (batch?.species ?? "").toLowerCase(),
          );
          const bMatch = state.demands.some(
            (d) =>
              d.demand.active &&
              d.demand.partner_id === b.id &&
              d.demand.grade === grade &&
              d.demand.species?.toLowerCase() === (batch?.species ?? "").toLowerCase(),
          );
          if (aMatch !== bMatch) return aMatch ? -1 : 1;
          return b.base_price - a.base_price;
        })[0];
      if (!candidate) {
        return makeResponse(
          config,
          200,
          okBody(
            `Belum ada mitra Grade ${grade} dengan kapasitas bebas >= ${source.kg} kg. Gunakan Pilih Mitra Manual.`,
            { redistributed: null },
          ),
        );
      }
      targetPrice = candidate.base_price;
    }

    const newOffer: OfferRecord = {
      id: randomId("offer"),
      allocation_id: source.allocation_id,
      batch_id: source.batch_id,
      partner_id: candidate.id,
      kg: targetKg,
      price_per_kg: targetPrice,
      negotiated_price_per_kg: null,
      negotiated_kg: null,
      status: "sent",
      deadline_at: isoFromOffset(25),
      created_at: new Date().toISOString(),
    };
    state.offers.unshift(newOffer);
    adjustPartnerFreeKg(candidate.id, -targetKg);
    redistributedOfferMap.set(source.id, newOffer.id);
    const redistributed: RedistributedOffer = {
      id: newOffer.id,
      allocation_id: newOffer.allocation_id,
      batch_id: newOffer.batch_id,
      partner_id: candidate.id,
      partner_name: candidate.name,
      kg: newOffer.kg,
      price_per_kg: newOffer.price_per_kg,
      status: newOffer.status,
      deadline_at: newOffer.deadline_at,
    };
    return makeResponse(
      config,
      200,
      okBody(
        manualPartnerId
          ? `Stok dialihkan manual ke ${candidate.name} (mock).`
          : `Stok dialihkan otomatis ke ${candidate.name} (mock).`,
        { redistributed },
      ),
    );
  }

  const approveNegoMatch = path.match(/^\/api\/offers\/([^/]+)\/approve-negotiation$/);
  if (method === "POST" && approveNegoMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Akses ditolak: endpoint ini khusus pelelang.");
    }
    if (body.confirm !== true) {
      throwMockError(
        config,
        400,
        "VALIDATION_ERROR",
        "Field confirm wajib true untuk keputusan nego yang dieskalasi.",
      );
    }
    const offer = state.offers.find((o) => o.id === approveNegoMatch[1]);
    if (!offer) throwMockError(config, 404, "OFFER_NOT_FOUND", "Penawaran tidak ditemukan.");
    if (offer.status !== "negotiating") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Penawaran berstatus ${offer.status}, bukan eskalasi negosiasi.`,
      );
    }
    const decision = String(body.decision ?? "");
    if (decision === "accept") {
      const dealKg = offer.negotiated_kg ?? offer.kg;
      const dealPrice = offer.negotiated_price_per_kg ?? offer.price_per_kg;
      if (dealKg !== offer.kg) {
        adjustPartnerFreeKg(offer.partner_id, offer.kg - dealKg);
        adjustSupplyAllocated(offer.batch_id, dealKg - offer.kg);
      }
      offer.status = "accepted";
      const deal: DealRecord = {
        id: randomId("deal"),
        offer_id: offer.id,
        batch_id: offer.batch_id,
        partner_id: offer.partner_id,
        kg: dealKg,
        actual_kg: null,
        price_per_kg: dealPrice,
        receivable: Math.round(dealKg * dealPrice),
        paid_amount: 0,
        status: "locked",
        ticket_code: generateTicketCode(),
        pickup_location: DEFAULT_PICKUP_LOCATION,
        pickup_deadline_at: isoFromOffset(120),
        created_at: new Date().toISOString(),
      };
      state.deals.unshift(deal);
      return makeResponse(
        config,
        200,
        okBody("Keputusan pelelang dicatat: nego disetujui (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: enrichDeal(deal),
          next: `Negosiasi disetujui pelelang. Tiket ambil ${deal.ticket_code} diterbitkan (mock).`,
          redistributed: null,
        }),
      );
    }
    if (decision === "reject") {
      offer.status = "rejected";
      adjustPartnerFreeKg(offer.partner_id, offer.kg);
      return makeResponse(
        config,
        200,
        okBody("Keputusan pelelang dicatat: nego ditolak (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: null,
          next: "Negosiasi ditolak pelelang & kapasitas dilepas. Klik Alihkan untuk memilih mitra pengganti.",
          redistributed: null,
        }),
      );
    }
    throwMockError(config, 400, "VALIDATION_ERROR", "Decision negosiasi tidak valid.");
  }

  const respondMatch = path.match(/^\/api\/offers\/([^/]+)\/respond$/);
  if (method === "POST" && respondMatch) {
    const offer = state.offers.find((o) => o.id === respondMatch[1]);
    if (!offer) throwMockError(config, 404, "OFFER_NOT_FOUND", "Penawaran tidak ditemukan.");
    if (user.role === "mitra" && offer.partner_id !== user.partnerId) {
      throwMockError(
        config,
        403,
        "FORBIDDEN_ROLE",
        "Anda hanya dapat merespon penawaran milik mitra Anda.",
      );
    }
    if (offer.status !== "sent") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Penawaran berstatus ${offer.status}, tidak dapat direspon ulang.`,
      );
    }
    const action = String(body.action ?? "");
    if (action === "accept") {
      const dealKg = offer.negotiated_kg ?? offer.kg;
      const dealPrice = offer.negotiated_price_per_kg ?? offer.price_per_kg;
      offer.status = "accepted";
      const deal: DealRecord = {
        id: randomId("deal"),
        offer_id: offer.id,
        batch_id: offer.batch_id,
        partner_id: offer.partner_id,
        kg: dealKg,
        actual_kg: null,
        price_per_kg: dealPrice,
        receivable: Math.round(dealKg * dealPrice),
        paid_amount: 0,
        status: "locked",
        ticket_code: generateTicketCode(),
        pickup_location: DEFAULT_PICKUP_LOCATION,
        pickup_deadline_at: isoFromOffset(120),
        created_at: new Date().toISOString(),
      };
      state.deals.unshift(deal);
      return makeResponse(
        config,
        200,
        okBody("Penawaran diterima (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: enrichDeal(deal),
          next: `Transaksi dikunci! Kode tiket ambil: ${deal.ticket_code} (lihat di Transaksi & Tagihan).`,
          redistributed: null,
        }),
      );
    }
    if (action === "negotiate") {
      const negoPrice = Math.round(Number(body.price_per_kg ?? offer.price_per_kg));
      const negoKg = Number(body.kg ?? offer.kg);
      if (!Number.isFinite(negoPrice) || negoPrice <= 0) {
        throwMockError(config, 400, "VALIDATION_ERROR", "Harga nego harus > Rp 0.");
      }
      if (!Number.isFinite(negoKg) || negoKg <= 0 || negoKg > offer.kg) {
        throwMockError(
          config,
          400,
          "VALIDATION_ERROR",
          `Berat nego harus di antara 0,5 kg hingga ${offer.kg} kg.`,
        );
      }
      offer.status = "negotiating";
      offer.negotiated_price_per_kg = negoPrice;
      offer.negotiated_kg = negoKg;
      return makeResponse(
        config,
        200,
        okBody("Negosiasi dikirim (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: null,
          next: "Usulan nego disimpan (mode mock) dan menunggu keputusan pelelang.",
          redistributed: null,
        }),
      );
    }
    if (action === "reject") {
      offer.status = "rejected";
      adjustPartnerFreeKg(offer.partner_id, offer.kg);
      return makeResponse(
        config,
        200,
        okBody("Penawaran ditolak (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: null,
          next: "Penawaran ditolak (mode mock). Stok siap dialihkan ulang.",
          redistributed: null,
        }),
      );
    }
    throwMockError(config, 400, "VALIDATION_ERROR", "Action penawaran tidak valid.");
  }

  // --- Deals ---
  if (method === "GET" && path === "/api/deals") {
    const items =
      user.role === "mitra"
        ? state.deals.filter((d) => d.partner_id === user.partnerId)
        : state.deals;
    return makeResponse(
      config,
      200,
      okBody("Daftar transaksi berhasil dimuat.", {
        items: items.map((d) => ({ ...enrichDeal(d) })),
      }),
    );
  }

  const settleMatch = path.match(/^\/api\/deals\/([^/]+)\/settle$/);
  if (method === "POST" && settleMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const deal = state.deals.find((d) => d.id === settleMatch[1]);
    if (!deal) throwMockError(config, 404, "DEAL_NOT_FOUND", "Transaksi tidak ditemukan.");
    if (deal.status !== "locked") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Transaksi berstatus ${deal.status}, tidak bisa diselesaikan ulang.`,
      );
    }
    const actualKg = Number(body.actual_kg ?? deal.kg);
    const paidAmount = Math.round(Number(body.paid_amount ?? 0));
    if (!Number.isFinite(actualKg) || actualKg < 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Berat timbang aktual harus >= 0 kg.");
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Nominal dibayar harus >= Rp 0.");
    }
    const receivable = actualKg === 0 ? 0 : Math.round(actualKg * deal.price_per_kg);
    if (paidAmount > receivable) {
      throwMockError(
        config,
        400,
        "VALIDATION_ERROR",
        `Nominal dibayar tidak boleh melebihi tagihan (${receivable}).`,
      );
    }
    if (actualKg !== deal.kg) {
      adjustPartnerFreeKg(deal.partner_id, deal.kg - actualKg);
      adjustSupplyAllocated(deal.batch_id, actualKg - deal.kg);
    }
    deal.actual_kg = actualKg;
    deal.receivable = receivable;
    deal.paid_amount = actualKg === 0 ? 0 : paidAmount;
    deal.status = "settled";
    return makeResponse(
      config,
      200,
      okBody(
        actualKg === 0
          ? "Transaksi ditutup sebagai batal ambil; stok & piutang dikoreksi (mock)."
          : deal.paid_amount >= deal.receivable
            ? "Transaksi diselesaikan & lunas (mock)."
            : "Transaksi diselesaikan dengan sisa piutang (mock).",
        { deal: enrichDeal(deal) },
      ),
    );
  }

  const cancelDealMatch = path.match(/^\/api\/deals\/([^/]+)\/cancel$/);
  if (method === "POST" && cancelDealMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const deal = state.deals.find((d) => d.id === cancelDealMatch[1]);
    if (!deal) throwMockError(config, 404, "DEAL_NOT_FOUND", "Transaksi tidak ditemukan.");
    if (deal.status !== "locked") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        `Transaksi berstatus ${deal.status}, hanya transaksi locked yang bisa dibatalkan.`,
      );
    }
    deal.status = "cancelled";
    deal.receivable = 0;
    deal.paid_amount = 0;
    adjustPartnerFreeKg(deal.partner_id, deal.kg);
    adjustSupplyAllocated(deal.batch_id, -deal.kg);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    return makeResponse(
      config,
      200,
      okBody(
        reason
          ? `Transaksi dibatalkan (${reason}); stok & piutang dikoreksi (mock).`
          : "Transaksi dibatalkan; stok & piutang dikoreksi (mock).",
        { deal: enrichDeal(deal) },
      ),
    );
  }

  const payDealMatch = path.match(/^\/api\/deals\/([^/]+)\/pay$/);
  if (method === "POST" && payDealMatch) {
    if (user.role !== "pelelang") {
      throwMockError(config, 403, "FORBIDDEN_ROLE", "Endpoint ini khusus role pelelang.");
    }
    const deal = state.deals.find((d) => d.id === payDealMatch[1]);
    if (!deal) throwMockError(config, 404, "DEAL_NOT_FOUND", "Transaksi tidak ditemukan.");
    if (deal.status !== "settled") {
      throwMockError(
        config,
        409,
        "INVALID_STATE_TRANSITION",
        "Pelunasan lanjutan hanya untuk transaksi berstatus settled.",
      );
    }
    const outstanding = Math.max(0, deal.receivable - deal.paid_amount);
    if (outstanding <= 0) {
      throwMockError(config, 409, "INVALID_STATE_TRANSITION", "Transaksi ini sudah lunas.");
    }
    const amount = Math.round(Number(body.amount ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      throwMockError(config, 400, "VALIDATION_ERROR", "Nominal pelunasan harus > Rp 0.");
    }
    if (amount > outstanding) {
      throwMockError(
        config,
        400,
        "VALIDATION_ERROR",
        `Nominal pelunasan melebihi sisa piutang (${outstanding}).`,
      );
    }
    deal.paid_amount += amount;
    const sisa = Math.max(0, deal.receivable - deal.paid_amount);
    return makeResponse(
      config,
      200,
      okBody(
        sisa === 0
          ? "Pelunasan dicatat; transaksi kini Lunas (mock)."
          : `Pembayaran dicatat; sisa piutang ${sisa} (mock).`,
        { deal: enrichDeal(deal) },
      ),
    );
  }

  // --- Reports & Agent Trace ---
  if (method === "GET" && path === "/api/reports/daily") {
    const activeSupply = state.supply.filter((s) => s.batch.status !== "expired");
    const totalKg = state.supply.reduce((sum, s) => sum + s.batch.kg, 0);
    const activeTotalKg = activeSupply.reduce((sum, s) => sum + s.batch.kg, 0);
    const unallocatedKg = activeSupply.reduce((sum, s) => sum + s.remaining_kg, 0);
    const activeDeals = state.deals.filter((d) => d.status !== "cancelled");
    const dealtKg = activeDeals.reduce((sum, d) => sum + (d.actual_kg ?? d.kg), 0);
    const totalValue = activeDeals.reduce((sum, d) => sum + d.receivable, 0);
    const outstandingReceivable = activeDeals.reduce(
      (sum, d) => sum + Math.max(0, d.receivable - d.paid_amount),
      0,
    );
    const expiredOffers = state.offers.filter((o) => o.status === "expired").length;
    const rejectedOffers = state.offers.filter((o) => o.status === "rejected").length;
    const absorptionRatePct =
      activeTotalKg > 0 ? Math.min(100, Math.round((dealtKg / activeTotalKg) * 100)) : 0;

    let sumDiffYesterday = 0;
    let sumDiffTengkulak = 0;
    let comparedDeals = 0;
    for (const d of activeDeals) {
      const partner = state.partners.find((p) => p.id === d.partner_id);
      if (!partner) continue;
      sumDiffYesterday += d.price_per_kg - partner.yesterday_price;
      sumDiffTengkulak += d.price_per_kg - partner.tengkulak_price;
      comparedDeals += 1;
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const receivables = state.partners
      .map((partner) => {
        const partnerDeals = activeDeals.filter(
          (d) => d.partner_id === partner.id && d.status === "settled",
        );
        const openDeals = partnerDeals.filter((d) => Math.max(0, d.receivable - d.paid_amount) > 0);
        if (openDeals.length === 0) return null;
        const receivable = partnerDeals.reduce((sum, d) => sum + d.receivable, 0);
        const paid = partnerDeals.reduce((sum, d) => sum + d.paid_amount, 0);
        const outstanding = openDeals.reduce(
          (sum, d) => sum + Math.max(0, d.receivable - d.paid_amount),
          0,
        );
        return {
          partner_id: partner.id,
          partner_name: partner.name,
          open_deals: openDeals.length,
          receivable,
          paid,
          outstanding,
          overdue_amount: 0,
          overdue_deals: 0,
          overdue_days: 0,
          status: "outstanding" as const,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const liveReport: DailyReport = {
      report_date: todayKey,
      closed: false,
      closed_at: null,
      total_outstanding_receivable: Math.round(outstandingReceivable),
      auto_approved_allocations: 0,
      failed_batch_count: 0,
      failed_batches: [],
      receivables,
      batches: state.supply.length,
      total_kg: Number(totalKg.toFixed(1)),
      dealt_kg: Number(dealtKg.toFixed(1)),
      unallocated_kg: Number(unallocatedKg.toFixed(1)),
      total_value: Math.round(totalValue),
      outstanding_receivable: Math.round(outstandingReceivable),
      deals: activeDeals.length,
      expired_offers: expiredOffers,
      rejected_offers: rejectedOffers,
      allocation_speed_minutes: state.report.allocation_speed_minutes,
      absorption_rate_pct: absorptionRatePct,
      avg_diff_vs_yesterday: comparedDeals > 0 ? Math.round(sumDiffYesterday / comparedDeals) : 0,
      avg_diff_vs_tengkulak: comparedDeals > 0 ? Math.round(sumDiffTengkulak / comparedDeals) : 0,
      unapproved_offers_sent: 0,
    };
    return makeResponse(config, 200, okBody("Laporan harian live mock dimuat.", liveReport));
  }

  if (method === "POST" && path === "/api/reports/daily/close") {
    return makeResponse(
      config,
      200,
      okBody("Hari operasional ditutup; laporan tersimpan (mock).", {
        report_date: new Date().toISOString().slice(0, 10),
        closed: true,
        closed_at: new Date().toISOString(),
        batches: state.supply.length,
        total_kg: 0,
        dealt_kg: 0,
        unallocated_kg: 0,
        total_value: 0,
        outstanding_receivable: 0,
        total_outstanding_receivable: 0,
        deals: state.deals.filter((d) => d.status !== "cancelled").length,
        expired_offers: 0,
        rejected_offers: 0,
        allocation_speed_minutes: 0,
        absorption_rate_pct: 0,
        avg_diff_vs_yesterday: 0,
        avg_diff_vs_tengkulak: 0,
        unapproved_offers_sent: 0,
        auto_approved_allocations: 0,
        failed_batch_count: 0,
        failed_batches: [],
        receivables: [],
      }),
    );
  }

  if (method === "POST" && path === "/api/agent/run") {
    return makeResponse(
      config,
      200,
      okBody("Orkestrasi agen selesai (mock).", {
        run_id: state.agentRuns[0]?.id ?? "mock-run",
        steps: 0,
        text: "Mode mock: agen tidak benar-benar memanggil backend.",
        source: "fallback",
        tasks: [],
        usage: null,
        trace: [],
      }),
    );
  }

  if (method === "GET" && path === "/api/agent/runs") {
    return makeResponse(
      config,
      200,
      okBody("Riwayat run agen mock dimuat.", { items: state.agentRuns }),
    );
  }

  if (method === "GET" && path === "/api/agent/trace") {
    const runId = parsedUrl.searchParams.get("run_id") ?? state.agentRuns[0]?.id ?? "";
    const run = state.agentRuns.find((r) => r.id === runId) ?? null;
    const trace = run ? (state.agentTraces[run.id] ?? []) : [];
    return makeResponse(config, 200, okBody("Jejak agen mock dimuat.", { run, trace }));
  }

  throwMockError(config, 404, "NOT_FOUND", `Mock endpoint tidak ditemukan: ${method} ${path}`);
};
