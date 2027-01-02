import { afterEach, describe, expect, test } from "bun:test";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { normalizeImageMime } from "../src/http/image";
import {
  createOcr,
  GlmOcr,
  glmOcrConfig,
  ocrProvider,
  ocrStatus,
  stripCodeFence,
} from "../src/llm/ocr";
import { UpstreamError } from "../src/shared/errors";

const ENV_KEYS = ["OCR_BASE_URL", "OCR_MODEL", "OCR_TIMEOUT_MS"] as const;
const saved = new Map<string, string | undefined>();
const originalFetch = globalThis.fetch;

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved.clear();
  globalThis.fetch = originalFetch;
});

function setEnv(patch: Partial<Record<(typeof ENV_KEYS)[number], string>>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function imageFile(name = "nota.jpg", type = "image/jpeg"): File {
  return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], name, { type });
}

function stubFetch(response: Response, capture?: (url: string, init?: RequestInit) => void): void {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    capture?.(String(input), init);
    return response;
  }) as typeof fetch;
}

function chatResponse(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("normalizeImageMime", () => {
  test("alias image/jpg dan parameter; charset disamakan ke image/jpeg", () => {
    expect(normalizeImageMime("image/jpg")).toBe("image/jpeg");
    expect(normalizeImageMime("IMAGE/PNG; q=1")).toBe("image/png");
    expect(normalizeImageMime("image/webp")).toBe("image/webp");
    expect(normalizeImageMime(undefined)).toBe("");
  });
});

describe("stripCodeFence", () => {
  test("membuang pagar markdown dari jawaban model", () => {
    expect(stripCodeFence("```\nNOTA TIMBANGAN\n```")).toBe("NOTA TIMBANGAN");
    expect(stripCodeFence("```text\nTongkol 120 kg\n```")).toBe("Tongkol 120 kg");
    expect(stripCodeFence("  Tongkol 120 kg  ")).toBe("Tongkol 120 kg");
  });
});

describe("provider OCR", () => {
  test("default GLM-OCR lewat llama.cpp lokal di 127.0.0.1:8090", () => {
    expect(ocrProvider()).toBe("glm-ocr");
    expect(createOcr()).toBeInstanceOf(GlmOcr);
    expect(ocrStatus()).toEqual({ provider: "glm-ocr", model: env.OCR_MODEL });
    expect(glmOcrConfig().baseUrl).toBe("http://127.0.0.1:8090");
  });

  test("OCR_MODEL dan OCR_BASE_URL env mengalahkan default", () => {
    setEnv({ OCR_MODEL: "glm-ocr-q8", OCR_BASE_URL: "http://10.0.0.9:9090/" });
    expect(ocrStatus().model).toBe("glm-ocr-q8");
    expect(glmOcrConfig()).toMatchObject({ baseUrl: "http://10.0.0.9:9090", model: "glm-ocr-q8" });
  });
});

describe("GlmOcr.extractText", () => {
  test("mengirim gambar sebagai data URL + prompt Text Recognition ke llama-server", async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    stubFetch(chatResponse("NOTA TIMBANGAN\nTongkol 120 kg"), (url, init) => {
      seen.url = url;
      seen.init = init;
    });

    const text = await new GlmOcr().extractText(imageFile(), "nota.jpg");

    expect(text).toBe("NOTA TIMBANGAN\nTongkol 120 kg");
    expect(seen.url).toBe("http://127.0.0.1:8090/v1/chat/completions");
    expect(seen.init?.method).toBe("POST");
    const body = JSON.parse(String(seen.init?.body)) as {
      temperature: number;
      messages: Array<{
        content: Array<{ type: string; text?: string; image_url?: { url: string } }>;
      }>;
    };
    expect(body.temperature).toBe(0);
    const parts = body.messages[0]?.content ?? [];
    expect(parts[0]).toEqual({ type: "text", text: "Text Recognition:" });
    expect(parts[1]?.image_url?.url.startsWith("data:image/jpeg;base64,")).toBe(true);
  });

  test("membuang pagar markdown dari jawaban OCR", async () => {
    stubFetch(chatResponse("```\nTongkol grade A 120 kg\n```"));
    const text = await new GlmOcr().extractText(imageFile(), "nota.png");
    expect(text).toBe("Tongkol grade A 120 kg");
  });

  test("HTTP error dari llama-server menjadi UpstreamError OCR_UPSTREAM_ERROR", async () => {
    stubFetch(new Response("boom", { status: 500 }));
    await expect(new GlmOcr().extractText(imageFile(), "nota.jpg")).rejects.toBeInstanceOf(
      UpstreamError,
    );

    stubFetch(new Response("boom", { status: 500 }));
    await expect(new GlmOcr().extractText(imageFile(), "nota.jpg")).rejects.toMatchObject({
      code: "OCR_UPSTREAM_ERROR",
      httpStatus: 502,
    });
  });

  test("jawaban tanpa content ditolak sebagai OCR_UPSTREAM_ERROR", async () => {
    stubFetch(new Response(JSON.stringify({ choices: [] }), { status: 200 }));
    await expect(new GlmOcr().extractText(imageFile(), "nota.jpg")).rejects.toMatchObject({
      code: "OCR_UPSTREAM_ERROR",
    });
  });
});

describe("route /intake/image", () => {
  test("gambar bukan jpeg/png/webp ditolak IMAGE_INVALID", async () => {
    const app = createApp();
    const form = new FormData();
    form.append("file", new File([new Uint8Array([1, 2, 3])], "nota.txt", { type: "text/plain" }));
    const res = await app.handle(
      new Request("http://localhost/intake/image", { method: "POST", body: form }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("IMAGE_INVALID");
  });

  test("tanpa field file ditolak IMAGE_FILE_REQUIRED", async () => {
    const app = createApp();
    const form = new FormData();
    const res = await app.handle(
      new Request("http://localhost/intake/image", { method: "POST", body: form }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe("IMAGE_FILE_REQUIRED");
  });
});
