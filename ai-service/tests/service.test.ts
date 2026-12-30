import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { parseIntakeFallback } from "../src/intake/parse";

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

describe("ai-service HTTP contract", () => {
  const app = createApp();

  test("GET /health mengembalikan status service", async () => {
    const res = await app.handle(new Request("http://localhost/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("ai-service");
  });

  test("POST /intake/parse memakai fallback saat LLM_API_KEY kosong", async () => {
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
    const body = (await res.json()) as { batches: unknown[]; source: string };
    expect(body.source).toBe("fallback");
    expect(body.batches).toHaveLength(2);
  });

  test("GET /agent/tools mengembalikan 14 spesifikasi tool", async () => {
    const res = await app.handle(new Request("http://localhost/agent/tools"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: unknown[] };
    expect(body.items).toHaveLength(14);
  });
});
