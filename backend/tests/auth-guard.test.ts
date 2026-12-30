import { describe, expect, test } from "bun:test";
import { normalizeRole, sanitizeOfferRespondInput, type AuthActor } from "../src/lib/auth-guard";

describe("auth guard helpers", () => {
  const mitraActor: AuthActor = {
    userId: "user-mitra-1",
    email: "bahari@avisa.demo",
    name: "Resto Bahari",
    role: "mitra",
    partnerId: "partner-resto-bahari",
  };

  const pelelangActor: AuthActor = {
    userId: "user-pelelang-1",
    email: "pelelang@avisa.demo",
    name: "Pelelang TPI Demo",
    role: "pelelang",
    partnerId: null,
  };

  test("normalizeRole hanya mengizinkan pelelang atau fallback mitra", () => {
    expect(normalizeRole("pelelang")).toBe("pelelang");
    expect(normalizeRole("mitra")).toBe("mitra");
    expect(normalizeRole("admin")).toBe("mitra");
    expect(normalizeRole(undefined)).toBe("mitra");
  });

  test("mitra tidak pernah bisa menyetel approvedByPelelang lewat body", () => {
    const sanitized = sanitizeOfferRespondInput(mitraActor, {
      action: "accept",
      approvedByPelelang: true,
    });
    expect(sanitized.approvedByPelelang).toBe(false);
  });

  test("pelelang tetap bisa meneruskan approval eksplisit", () => {
    const sanitized = sanitizeOfferRespondInput(pelelangActor, {
      action: "accept",
      approvedByPelelang: true,
    });
    expect(sanitized.approvedByPelelang).toBe(true);
  });
});
