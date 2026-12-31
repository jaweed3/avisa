import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { answerGuideFallback, answerGuideQuestion } from "../src/guide/knowledge";
import { FakeLlmClient } from "../src/llm/client";

describe("panduan read-only maskot Avisa", () => {
  test("fallback memilih ekspresi sesuai topik dan membatasi link per role", () => {
    const batasan = answerGuideFallback(
      "Apakah ada pembayaran online atau aplikasi nelayan?",
      "public",
    );
    expect(batasan.pose).toBe("batasan");
    expect(batasan.links.every((l) => l.path === "/" || l.path === "/login")).toBe(true);

    const warn = answerGuideFallback("Bagaimana cara kerja Approval Gate?", "pelelang");
    expect(warn.pose).toBe("warning");
    expect(warn.links.some((l) => l.path === "/tpi/allocations")).toBe(true);

    const late = answerGuideFallback(
      "Bagaimana kalau mitra diam sampai deadline expired?",
      "pelelang",
    );
    expect(late.pose).toBe("sulking-late");

    const fb = answerGuideFallback("Bagaimana kalau AI mati atau offline?", "pelelang");
    expect(fb.pose).toBe("fallback");

    const bug = answerGuideFallback("Mic saya tidak mau rekam dan foto S3 error", "pelelang");
    expect(bug.pose).toBe("bug");

    const unknown = answerGuideFallback("resep nasi goreng spesial pedas", "mitra");
    expect(unknown.pose).toBe("problem");
  });

  test("LLM JSON valid disaring terhadap allowlist pose & link role", async () => {
    const fake = new FakeLlmClient(() => ({
      text: JSON.stringify({
        reply: "Gunakan menu Rencana Alokasi untuk menyusun draft.",
        pose: "celebrate",
        link_paths: ["/tpi/allocations", "/hacker-route", "/mitra/settings"],
      }),
      toolCalls: [],
    }));
    const ans = await answerGuideQuestion(
      { question: "dimana atur alokasi?", role: "pelelang", currentPath: "/tpi/dashboard" },
      fake,
    );
    expect(ans.source).toBe("llm");
    expect(ans.pose).toBe("celebrate");
    expect(ans.links).toEqual([{ path: "/tpi/allocations", label: "Rencana Alokasi" }]);
  });

  test("LLM output tidak valid otomatis fallback deterministik", async () => {
    const fake = new FakeLlmClient(() => ({ text: "bukan json valid sama sekali", toolCalls: [] }));
    const ans = await answerGuideQuestion(
      { question: "Apa saja yang di luar scope?", role: "public", currentPath: "/" },
      fake,
    );
    expect(ans.source).toBe("fallback");
    expect(ans.pose).toBe("batasan");
  });

  test("POST /guide/ask mengembalikan envelope v1 snake_case", async () => {
    const app = createApp();
    const res = await app.handle(
      new Request("http://localhost/guide/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: "Apa itu Approval Gate?",
          role: "pelelang",
          current_path: "/tpi/allocations",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      success: boolean;
      data: {
        reply: string;
        pose: string;
        links: Array<{ path: string; label: string }>;
        source: string;
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.reply.length).toBeGreaterThan(10);
    expect(Array.isArray(json.data.links)).toBe(true);
    expect(["llm", "fallback"]).toContain(json.data.source);
  });
});
