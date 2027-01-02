import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "../src/app";
import { pingDb } from "../src/db/client";
import { resetRateLimits } from "../src/lib/rate-limit";
import { loginCookie } from "./helpers/auth";

const dbUp = await pingDb();
const SPEC_PATH = join(import.meta.dir, "..", "..", "api-spec", "backend", "openapi.yaml");

interface OpenApiDoc {
  paths?: Record<string, Record<string, unknown>>;
}

const doc = Bun.YAML.parse(readFileSync(SPEC_PATH, "utf8")) as OpenApiDoc;
const DUMMY_ID = "00000000-0000-4000-8000-000000000001";

const operations: Array<{ method: string; path: string; url: string }> = [];
for (const [path, methods] of Object.entries(doc.paths ?? {})) {
  for (const method of Object.keys(methods)) {
    if (!["get", "post", "patch", "put", "delete"].includes(method)) continue;
    operations.push({
      method: method.toUpperCase(),
      path,
      url: path.replace(/\{[^}]+\}/g, DUMMY_ID),
    });
  }
}

/** Operasi yang sah untuk mitra (scoped ke partner_id miliknya di server). */
const MITRA_ALLOWED = new Set([
  "GET /api/partners",
  "GET /api/partners/me",
  "PATCH /api/partners/me",
  "GET /api/demands",
  "POST /api/demands",
  "GET /api/batches/photos/{date}/{filename}",
  "GET /api/offers",
  "POST /api/offers/{id}/respond",
  "GET /api/deals",
  "GET /api/deals/receivables",
  "POST /api/deals/adjustments",
  "POST /api/partner-requests/quote",
  "POST /api/partner-requests/waitlist",
  "GET /api/decisions/pending",
  "POST /api/invites/{token}/accept",
]);

/** Operasi khusus mitra (pelelang ditolak 403). */
const MITRA_ONLY = new Set([
  "GET /api/partners/me",
  "PATCH /api/partners/me",
  "POST /api/partner-requests/quote",
  "POST /api/partner-requests/waitlist",
]);

/** Operasi publik tanpa sesi: health, protokol auth, webhook WAHA (HMAC), panduan maskot, dan detail undangan mitra. */
const PUBLIC_PATHS = new Set([
  "/api/health",
  "/api/invites/{token}",
  "/api/guide/ask",
  "/api/wa/webhook",
]);

function isPublic(path: string): boolean {
  return PUBLIC_PATHS.has(path) || path.startsWith("/api/auth/");
}

describe("matriks RBAC dari api-spec (semua operasi non-publik)", () => {
  const app = createApp();

  test("tanpa cookie: semua operasi non-publik menolak 401", async () => {
    resetRateLimits();
    for (const op of operations) {
      if (isPublic(op.path)) continue;
      const res = await app.handle(new Request(`http://localhost${op.url}`, { method: op.method }));
      expect({ op: `${op.method} ${op.path}`, status: res.status }).toEqual({
        op: `${op.method} ${op.path}`,
        status: 401,
      });
    }
  });

  // Session login butuh DB; tanpa DB (CI tanpa MariaDB) test ini skip.
  test.skipIf(!dbUp)(
    "session mitra: hanya endpoint mitra yang lolos, sisanya 403 FORBIDDEN_ROLE",
    async () => {
      resetRateLimits();
      const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
      for (const op of operations) {
        if (isPublic(op.path)) continue;
        const key = `${op.method} ${op.path}`;
        const res = await app.handle(
          new Request(`http://localhost${op.url}`, {
            method: op.method,
            headers: {
              cookie: mitraCookie,
              ...(op.method === "GET" ? {} : { "content-type": "application/json" }),
            },
            ...(op.method === "GET" ? {} : { body: JSON.stringify({ action: "reject" }) }),
          }),
        );
        if (MITRA_ALLOWED.has(key)) {
          expect({ op: key, forbidden: res.status === 403 }).toEqual({ op: key, forbidden: false });
        } else {
          const body = (await res.json()) as { code?: string };
          expect({ op: key, status: res.status, code: body.code }).toEqual({
            op: key,
            status: 403,
            code: "FORBIDDEN_ROLE",
          });
        }
      }
    },
  );

  test.skipIf(!dbUp)(
    "session pelelang: endpoint khusus mitra (/api/partners/me) ditolak 403 FORBIDDEN_ROLE",
    async () => {
      resetRateLimits();
      const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
      for (const key of MITRA_ONLY) {
        const [method, path] = key.split(" ") as [string, string];
        const res = await app.handle(
          new Request(`http://localhost${path}`, {
            method,
            headers: {
              cookie: pelelangCookie,
              ...(method === "GET" ? {} : { "content-type": "application/json" }),
            },
            ...(method === "GET" ? {} : { body: JSON.stringify({ phone: null }) }),
          }),
        );
        const body = (await res.json()) as { code?: string };
        expect({ op: key, status: res.status, code: body.code }).toEqual({
          op: key,
          status: 403,
          code: "FORBIDDEN_ROLE",
        });
      }
    },
  );
});
