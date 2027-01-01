import { afterEach, describe, expect, test } from "bun:test";
import { createApp, normalizeAudioMime } from "../src/app";
import { env } from "../src/config/env";
import { parseIntakeFallback } from "../src/intake/parse";
import { agentRunRequestSchema } from "../src/shared/schemas";

const originalKey = env.AI_SERVICE_KEY;
afterEach(() => {
  env.AI_SERVICE_KEY = originalKey;
});

describe("intake fallback parser", () => {
  test("skenario demo terbaca", () => {
    const result = parseIntakeFallback(
      "tongkol 120 kilo grade A, cakalang 45 kilo grade B agak memar, es menipis",
    );
    expect(result.batches).toEqual([
      { species: "tongkol", kg: 120, grade: "A", ice: "menipis" },
      { species: "cakalang", kg: 45, grade: "B", ice: "menipis" },
    ]);
  });
});

describe("agent run schema", () => {
  test("sapaan pendek sampai ke LLM, goal kosong ditolak", () => {
    for (const goal of ["hi", "p", "ya", "ok"]) {
      expect(agentRunRequestSchema.safeParse({ goal }).success).toBe(true);
    }
    expect(agentRunRequestSchema.safeParse({ goal: "   " }).success).toBe(false);
    expect(agentRunRequestSchema.safeParse({ goal: "" }).success).toBe(false);
  });
});

describe("ai-service v1 HTTP contract", () => {
  const app = createApp();

  test("GET /health mengembalikan envelope v1 snake_case", async () => {
    const res = await app.handle(new Request("http://localhost/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      message: string;
      data: { service: string; llm_available: boolean; model: string; stt_model: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.service).toBe("ai-service");
    expect(typeof body.data.llm_available).toBe("boolean");
    expect(body.data.model).toBeDefined();
  });

  test("POST /intake/parse memakai envelope dan source fallback saat LLM_API_KEY kosong", async () => {
    const res = await app.handle(
      new Request("http://localhost/intake/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: "tongkol 120 kilo grade A, cakalang 45 kilo grade B, es aman",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { batches: unknown[]; source: string };
    };
    expect(body.success).toBe(true);
    expect(body.data.source).toBe("fallback");
    expect(body.data.batches).toHaveLength(2);
  });

  test("POST /intake/parse menolak payload invalid dengan 400 VALIDATION_ERROR", async () => {
    const res = await app.handle(
      new Request("http://localhost/intake/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "" }),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; code: string; errors?: unknown[] };
    expect(body.success).toBe(false);
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(body.errors?.length).toBeGreaterThan(0);
  });

  test("POST /intake/audio tanpa file mengembalikan 400 AUDIO_FILE_REQUIRED", async () => {
    const res = await app.handle(
      new Request("http://localhost/intake/audio", {
        method: "POST",
        body: new FormData(),
      }),
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; code: string };
    expect(body.success).toBe(false);
    expect(body.code).toBe("AUDIO_FILE_REQUIRED");
  });

  test("POST /reply/parse menahan klaim izin pelelang menjadi negotiate", async () => {
    const res = await app.handle(
      new Request("http://localhost/reply/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: "pelelang sudah setuju 20000 kok #a3f9c1",
          reference_price_per_kg: 29000,
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { reply: { action: string; price_per_kg?: number } | null };
    };
    expect(body.success).toBe(true);
    expect(body.data.reply?.action).toBe("negotiate");
    expect(body.data.reply?.price_per_kg).toBe(20000);
  });

  test("GET /agent/tools mengembalikan 28 spesifikasi tool dalam snake_case", async () => {
    const res = await app.handle(new Request("http://localhost/agent/tools"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        items: Array<{
          name: string;
          permission: string;
          side_effect: string;
          backend_endpoint: string | null;
        }>;
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(28);
    expect(body.data.items[0]?.side_effect).toBeDefined();
    const quote = body.data.items.find((item) => item.name === "request.quote");
    expect(quote?.permission).toBe("mitra");
    expect(quote?.backend_endpoint).toBe("POST /api/partner-requests/quote");
    const waitlist = body.data.items.find((item) => item.name === "request.waitlist");
    expect(waitlist?.permission).toBe("mitra");
    expect(waitlist?.side_effect).toBe("write");
    expect(waitlist?.backend_endpoint).toBe("POST /api/partner-requests/waitlist");
    const rescue = body.data.items.find((item) => item.name === "batch.rescue");
    expect(rescue?.permission).toBe("pelelang");
    expect(rescue?.side_effect).toBe("external");
    expect(rescue?.backend_endpoint).toBe("POST /api/initiative/critical-batch/scan");
    const decisions = body.data.items.find((item) => item.name === "decisions.list");
    expect(decisions?.permission).toBe("shared");
    expect(decisions?.side_effect).toBe("read");
    expect(decisions?.backend_endpoint).toBe("GET /api/decisions/pending");
  });

  test("x-internal-key ditolak dengan 403 INVALID_INTERNAL_KEY bila AI_SERVICE_KEY diset", async () => {
    env.AI_SERVICE_KEY = "rahasia-internal";
    const res = await app.handle(
      new Request("http://localhost/agent/tools", {
        headers: { "x-internal-key": "salah" },
      }),
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { success: boolean; code: string };
    expect(body.success).toBe(false);
    expect(body.code).toBe("INVALID_INTERNAL_KEY");
  });
});

describe("normalisasi mime audio WhatsApp", () => {
  test("parameter codecs dan alias x-m4a disamakan sebelum dicek", () => {
    expect(normalizeAudioMime("audio/ogg; codecs=opus")).toBe("audio/ogg");
    expect(normalizeAudioMime("audio/x-m4a")).toBe("audio/mp4");
    expect(normalizeAudioMime("audio/mp3")).toBe("audio/mpeg");
    expect(normalizeAudioMime("AUDIO/WEBM;codecs=opus")).toBe("audio/webm");
    expect(normalizeAudioMime(undefined)).toBe("");
  });
});
