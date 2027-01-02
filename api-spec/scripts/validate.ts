import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const API_SPEC_ROOT = join(import.meta.dir, "..");
const SNAKE_CASE_RE = /^[a-z][a-z0-9_]*$/;
const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]*$/;

const errors: string[] = [];

function fail(msg: string) {
  errors.push(msg);
}

function collectYmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...collectYmlFiles(full));
    else if (entry.endsWith(".yml") || entry.endsWith(".yaml")) out.push(full);
  }
  return out.sort();
}

function normalizeBrunoPath(url: string): string {
  const withoutBase = url.replace(/^\{\{baseUrl\}\}/, "").split("?")[0] ?? "";
  return withoutBase
    .replace(/\{\{batchId\}\}/g, "{id}")
    .replace(/\{\{partnerId\}\}/g, "{id}")
    .replace(/\{\{allocationId\}\}/g, "{id}")
    .replace(/\{\{offerId\}\}/g, "{id}")
    .replace(/\{\{dealId\}\}/g, "{id}")
    .replace(/\{\{photoDate\}\}/g, "{date}")
    .replace(/\{\{photoFilename\}\}/g, "{filename}")
    .replace(/\{\{([^}]+)\}\}/g, "{$1}");
}

function checkSnakeCaseKeys(value: unknown, context: string): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      checkSnakeCaseKeys(value[i], `${context}[${i}]`);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      if (!SNAKE_CASE_RE.test(key)) {
        fail(`Non-snake_case key "${key}" at ${context}`);
      }
      checkSnakeCaseKeys(nested, `${context}.${key}`);
    }
  }
}

interface ParsedBruno {
  info?: { name?: string; type?: string };
  http?: {
    method?: string;
    url?: string;
    body?: { type?: string; data?: string };
  };
  examples?: Array<{
    name?: string;
    response?: {
      status?: number;
      body?: { type?: string; data?: string };
    };
  }>;
  runtime?: { assertions?: unknown[] };
  docs?: string;
}

function validateService(serviceName: "backend" | "ai-service", expectedCount: number): void {
  const serviceDir = join(API_SPEC_ROOT, serviceName);
  const openApiPath = join(serviceDir, "openapi.yaml");
  const openApi = Bun.YAML.parse(readFileSync(openApiPath, "utf8")) as {
    openapi?: string;
    paths?: Record<string, Record<string, unknown>>;
  };

  if (openApi.openapi !== "3.1.0") {
    fail(`${serviceName}/openapi.yaml: openapi version must be 3.1.0`);
  }

  const openApiOps = new Set<string>();
  for (const [path, methods] of Object.entries(openApi.paths ?? {})) {
    for (const method of Object.keys(methods)) {
      openApiOps.add(`${method.toUpperCase()} ${path}`);
    }
  }

  const brunoDir = join(serviceDir, "bruno");
  const brunoOps = new Set<string>();
  let requestCount = 0;

  for (const file of collectYmlFiles(brunoDir)) {
    const rel = file.slice(API_SPEC_ROOT.length + 1);
    const parsed = Bun.YAML.parse(readFileSync(file, "utf8")) as ParsedBruno;
    if (parsed.info?.type !== "http") continue;
    requestCount += 1;

    const method = parsed.http?.method?.toUpperCase() ?? "";
    const url = parsed.http?.url ?? "";
    const normPath = normalizeBrunoPath(url);
    const opKey = `${method} ${normPath}`;
    brunoOps.add(opKey);

    const isNativeAuth = normPath.startsWith("/api/auth/");
    const isExternalWebhook = normPath === "/api/wa/webhook";
    const isBinaryProxy = normPath === "/api/batches/photos/{date}/{filename}";
    const isDisabledSignup = normPath === "/api/auth/sign-up/email";

    if (!parsed.docs || parsed.docs.trim().length < 20) {
      fail(`${rel}: missing or too short docs`);
    }
    if (!parsed.runtime?.assertions || parsed.runtime.assertions.length === 0) {
      fail(`${rel}: missing runtime.assertions`);
    }
    const examples = parsed.examples ?? [];
    if (examples.length === 0) {
      fail(`${rel}: missing examples[]`);
      continue;
    }

    const hasSuccess = examples.some((ex) => {
      const s = ex.response?.status ?? 0;
      return s >= 200 && s < 300;
    });
    const hasError = examples.some((ex) => (ex.response?.status ?? 0) >= 400);
    if (!isDisabledSignup && !hasSuccess) {
      fail(`${rel}: must include at least one 2xx example`);
    }
    if (!hasError) {
      fail(`${rel}: must include at least one 4xx/5xx error example`);
    }

    if (parsed.http?.body?.type === "json" && parsed.http.body.data) {
      try {
        const reqJson = JSON.parse(parsed.http.body.data) as unknown;
        if (!isNativeAuth && !isExternalWebhook) checkSnakeCaseKeys(reqJson, `${rel}:request`);
      } catch (e) {
        fail(`${rel}: invalid request JSON (${String(e)})`);
      }
    }

    for (const ex of examples) {
      const status = ex.response?.status ?? 0;
      const bodyStr = ex.response?.body?.data;
      if (!bodyStr) {
        fail(`${rel} [${ex.name}]: missing response body`);
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(bodyStr);
      } catch (e) {
        fail(`${rel} [${ex.name}]: invalid response JSON (${String(e)})`);
        continue;
      }
      if (isBinaryProxy && status >= 200 && status < 300) {
        continue;
      }
      if (!isNativeAuth) {
        checkSnakeCaseKeys(json, `${rel}:${ex.name}`);
        if (!json || typeof json !== "object" || Array.isArray(json)) {
          fail(`${rel} [${ex.name}]: response must be envelope object`);
          continue;
        }
        const obj = json as Record<string, unknown>;
        if (status >= 200 && status < 300) {
          if (obj.success !== true || typeof obj.message !== "string" || !("data" in obj)) {
            fail(`${rel} [${ex.name}]: 2xx must match { success: true, message, data }`);
          }
        } else if (status >= 400) {
          if (
            obj.success !== false ||
            typeof obj.message !== "string" ||
            typeof obj.code !== "string" ||
            !ERROR_CODE_RE.test(obj.code)
          ) {
            fail(`${rel} [${ex.name}]: error must match { success: false, message, code }`);
          }
        }
      }
    }
  }

  for (const op of openApiOps) {
    if (!brunoOps.has(op)) fail(`${serviceName}: in OpenAPI but missing in Bruno -> ${op}`);
  }
  for (const op of brunoOps) {
    if (!openApiOps.has(op)) fail(`${serviceName}: in Bruno but missing in OpenAPI -> ${op}`);
  }
  if (openApiOps.size !== expectedCount || brunoOps.size !== expectedCount) {
    fail(
      `${serviceName}: expected ${expectedCount} unique ops, found OpenAPI=${openApiOps.size}, Bruno=${brunoOps.size}`,
    );
  }

  console.log(
    `Validated ${serviceName}: ${requestCount} Bruno requests (${brunoOps.size} unique ops), ${openApiOps.size} OpenAPI ops`,
  );
}

validateService("backend", 58);
validateService("ai-service", 8);

if (errors.length > 0) {
  console.error(`\nValidation FAILED (${errors.length} errors):`);
  for (const err of errors) console.error(`- ${err}`);
  process.exit(1);
}
console.log("\nValidation PASSED: 0 errors.");
