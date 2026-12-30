import { afterEach, describe, expect, test } from "bun:test";
import { env } from "../src/config/env";
import { checkAiHealth, parseIntakeText } from "../src/infra/ai-client";
import { ServiceUnavailableError } from "../src/shared/errors";

const originalUrl = env.AI_SERVICE_URL;

afterEach(() => {
  env.AI_SERVICE_URL = originalUrl;
});

describe("ai-client boundary", () => {
  test("checkAiHealth mengembalikan ok=false tanpa throw saat ai-service mati", async () => {
    env.AI_SERVICE_URL = "http://127.0.0.1:59999";
    const status = await checkAiHealth();
    expect(status).toEqual({ ok: false, llm: false });
  });

  test("parseIntakeText melempar ServiceUnavailableError (503) saat ai-service mati", async () => {
    env.AI_SERVICE_URL = "http://127.0.0.1:59999";
    await expect(parseIntakeText("tongkol 10 kilo grade A")).rejects.toBeInstanceOf(
      ServiceUnavailableError,
    );
  });
});
