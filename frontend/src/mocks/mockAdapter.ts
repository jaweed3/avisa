import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { BATCH_DELETE_WINDOW_MS } from "../lib/batchDeleteWindow";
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
  if (!batch) return offer;
  return {
    ...offer,
    species: offer.species ?? batch.species,
    grade: offer.grade ?? batch.grade,
    ice: offer.ice ?? batch.ice,
    photos: offer.photos ?? batch.photos ?? [],
    origin_label: offer.origin_label ?? batch.origin_label ?? null,
    condition_note: offer.condition_note ?? batch.condition_note ?? null,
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
    const species = payload.species ? String(payload.species).trim().toLowerCase() : null;
    const existing = state.demands.find(
      (row) =>
        row.demand.partner_id === targetPartnerId &&
        row.demand.species === species &&
        row.demand.grade === payload.grade,
    );
    if (existing) {
      existing.demand.kg_per_day = Number(payload.kg_per_day);
      existing.demand.max_price_per_kg = Number(payload.max_price_per_kg);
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
        kg_per_day: Number(payload.kg_per_day),
        max_price_per_kg: Number(payload.max_price_per_kg),
        active: Boolean(payload.active),
      },
      partner_name: partner.name,
      capacity_free_kg: partner.capacity_kg,
      remaining_demand_kg: payload.active ? Number(payload.kg_per_day) : 0,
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
      okBody(`${created.length} batch dikonfirmasi (mock).`, { items: created }),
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
    const elapsedMs = Date.now() - new Date(item.batch.created_at).getTime();
    if (!Number.isFinite(elapsedMs) || elapsedMs >= BATCH_DELETE_WINDOW_MS) {
      throwMockError(
        config,
        409,
        "DELETE_WINDOW_EXPIRED",
        "Batas waktu hapus 1 menit pertama sudah lewat. Gunakan Edit atau Turun Grade jika perlu koreksi.",
      );
    }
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
    const batchIds = Array.isArray(body.batch_ids) ? (body.batch_ids as string[]) : [];
    const allocId = randomId("alloc");
    const items = batchIds.map((batchId, idx) => {
      const supplyItem = state.supply.find((s) => s.batch.id === batchId);
      const grade = supplyItem?.batch.grade ?? "A";
      const partner = state.partners.find((p) => p.grades.includes(grade)) ?? state.partners[0]!;
      const kg = Math.min(supplyItem?.remaining_kg ?? 20, partner.capacity_kg);
      return {
        id: randomId(`line-${idx}`),
        allocation_id: allocId,
        batch_id: batchId,
        partner_id: partner.id,
        partner_name: partner.name,
        species: supplyItem?.batch.species ?? null,
        grade,
        batch_kg: supplyItem?.batch.kg ?? null,
        kg,
        price_per_kg: supplyItem?.batch.ask_price_per_kg ?? partner.base_price,
        yesterday_price: partner.yesterday_price,
        tengkulak_price: partner.tengkulak_price,
        reason: "Rencana otomatis mode mock sesuai kecocokan grade & kapasitas.",
      };
    });
    const newAlloc: AllocationDetail = {
      id: allocId,
      status: "draft",
      created_at: new Date().toISOString(),
      approved_at: null,
      items,
    };
    state.allocations.unshift(newAlloc);
    return makeResponse(config, 200, okBody("Draft alokasi disusun (mock).", newAlloc));
  }

  const patchLinesMatch = path.match(/^\/api\/allocations\/([^/]+)\/lines$/);
  if (method === "PATCH" && patchLinesMatch) {
    const alloc = state.allocations.find((a) => a.id === patchLinesMatch[1]);
    if (!alloc) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
    const updates = Array.isArray(body.items)
      ? (body.items as Array<{ line_id: string; kg?: number; price_per_kg?: number }>)
      : [];
    for (const u of updates) {
      const line = alloc.items.find((l) => l.id === u.line_id);
      if (!line) continue;
      if (typeof u.kg === "number") line.kg = u.kg;
      if (typeof u.price_per_kg === "number") line.price_per_kg = u.price_per_kg;
    }
    return makeResponse(
      config,
      200,
      okBody("Draft alokasi diperbarui (mock).", { allocation: alloc }),
    );
  }

  const approveAllocMatch = path.match(/^\/api\/allocations\/([^/]+)\/approve$/);
  if (method === "POST" && approveAllocMatch) {
    const alloc = state.allocations.find((a) => a.id === approveAllocMatch[1]);
    if (!alloc) throwMockError(config, 404, "ALLOCATION_NOT_FOUND", "Alokasi tidak ditemukan.");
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
    const expired = state.offers.filter((o) => o.status === "sent").slice(0, 1);
    for (const o of expired) o.status = "expired";
    return makeResponse(
      config,
      200,
      okBody("Proses kedaluwarsa mock selesai.", {
        items: expired.map((o) => ({ expired_offer_id: o.id, redistributed: null })),
      }),
    );
  }

  const redistMatch = path.match(/^\/api\/offers\/([^/]+)\/redistribute$/);
  if (method === "POST" && redistMatch) {
    const source = state.offers.find((o) => o.id === redistMatch[1]);
    if (!source) throwMockError(config, 404, "OFFER_NOT_FOUND", "Penawaran tidak ditemukan.");
    const candidate = state.partners.find((p) => p.id !== source.partner_id) ?? state.partners[0]!;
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
      okBody("Stok dialihkan ke mitra alternatif (mock).", { redistributed }),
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
    const decision = String(body.decision ?? "");
    if (decision === "accept") {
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
      return makeResponse(
        config,
        200,
        okBody("Keputusan pelelang dicatat: nego ditolak (mock).", {
          offer: { id: offer.id, status: offer.status },
          deal: null,
          next: "Negosiasi ditolak pelelang; stok siap dialihkan (mode mock).",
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
      offer.status = "negotiating";
      offer.negotiated_price_per_kg = Number(body.price_per_kg ?? offer.price_per_kg);
      offer.negotiated_kg = Number(body.kg ?? offer.kg);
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
    const deal = state.deals.find((d) => d.id === settleMatch[1]);
    if (!deal) throwMockError(config, 404, "DEAL_NOT_FOUND", "Transaksi tidak ditemukan.");
    const actualKg = Number(body.actual_kg ?? deal.kg);
    const paidAmount = Number(body.paid_amount ?? 0);
    deal.actual_kg = actualKg;
    deal.receivable = Math.round(actualKg * deal.price_per_kg);
    deal.paid_amount = paidAmount;
    deal.status = "settled";
    return makeResponse(config, 200, okBody("Transaksi diselesaikan (mock).", { deal }));
  }

  // --- Reports & Agent Trace ---
  if (method === "GET" && path === "/api/reports/daily") {
    return makeResponse(config, 200, okBody("Laporan harian mock dimuat.", state.report));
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
