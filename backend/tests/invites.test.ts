import { beforeEach, describe, expect, test } from "bun:test";
import { eq, isNotNull } from "drizzle-orm";
import { createApp } from "../src/app";
import { getDb, pingDb } from "../src/db/client";
import { findOutboxByDedupeKey } from "../src/db/repo/outbox";
import { account, partnerInvites, partners, user } from "../src/db/schema";
import { getAuth } from "../src/lib/auth";
import { PELELANG_ID, envPelelangPhones } from "../src/infra/whatsapp/mode";
import { resolveWaActor } from "../src/modules/wa/identity";
import { enqueueNotification, flushOutbox } from "../src/modules/notifications/service";
import type { TextSender } from "../src/infra/whatsapp/transport";
import { newId } from "../src/shared/id";
import { TEST_AUTH_PASSWORD, loginCookie } from "./helpers/auth";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const app = createApp();

const TEST_EMAIL_DOMAIN = "invitetest.local";

async function createFreshAccount(email: string, name: string): Promise<string> {
  const db = getDb();
  const ctx = await getAuth().$context;
  const hashed = await ctx.password.hash(TEST_AUTH_PASSWORD);
  const id = newId();
  const now = new Date();
  await db.insert(user).values({
    id,
    name,
    email,
    emailVerified: true,
    role: "mitra",
    partnerId: null,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(account).values({
    id: newId(),
    accountId: id,
    providerId: "credential",
    userId: id,
    password: hashed,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

async function postJson(path: string, body: unknown, cookie?: string) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    origin: "http://localhost:5173",
  };
  if (cookie) headers.cookie = cookie;
  return app.handle(
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

async function getJson(path: string, cookie?: string) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  return app.handle(new Request(`http://localhost${path}`, { headers }));
}

const INVITE_BODY = {
  name: "Resto Undangan",
  phone: "081234567890",
  email: "pemilik@example.com",
  kind: "resto",
  capacity_kg: 60,
  grades: "A",
  base_price: 30000,
};

/** Varian tanpa email: siapa pun yang login lewat link boleh menerima undangan. */
const INVITE_BODY_NO_EMAIL = {
  name: "Resto Undangan",
  phone: "081234567890",
  kind: "resto",
  capacity_kg: 60,
  grades: "A",
  base_price: 30000,
};

async function resetInvites() {
  await resetTestDb({ resetRate: true });
  const db = getDb();
  await db.delete(partnerInvites);
  await db.delete(partners).where(isNotNull(partners.phone));
  for (const row of await db.select({ id: user.id, email: user.email }).from(user)) {
    if (row.email.endsWith(`@${TEST_EMAIL_DOMAIN}`)) {
      await db.delete(account).where(eq(account.userId, row.id));
      await db.delete(user).where(eq(user.id, row.id));
    }
  }
}

describe.skipIf(!dbUp)("undangan mitra sekali pakai", () => {
  beforeEach(resetInvites);

  test("POST /api/partners/invites membuat mitra + undangan + antrean WA", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const res = await postJson("/api/partners/invites", INVITE_BODY, cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        partner: { id: string; name: string; capacity_kg: number; grades: string[] };
        invite: { id: string; token: string; url: string; status: string };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.partner.name).toBe("Resto Undangan");
    expect(body.data.partner.capacity_kg).toBe(60);
    expect(body.data.partner.grades).toEqual(["A"]);
    expect(body.data.invite.url).toContain(`/invite/${body.data.invite.token}`);
    expect(body.data.invite.status).toBe("valid");

    const db = getDb();
    const [partnerRow] = await db
      .select()
      .from(partners)
      .where(eq(partners.id, body.data.partner.id));
    expect(partnerRow?.phone).toBe("6281234567890");

    const outboxRow = await findOutboxByDedupeKey(db, `invite:${body.data.invite.id}`);
    expect(outboxRow?.partnerId).toBe(body.data.partner.id);
    expect(outboxRow?.text).toContain(body.data.invite.url);
  });

  test("nomor WA yang sudah terdaftar memakai mitra lama, tidak menduplikasi partner", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const first = await postJson("/api/partners/invites", INVITE_BODY, cookie);
    const firstBody = (await first.json()) as { data: { partner: { id: string } } };
    const second = await postJson("/api/partners/invites", INVITE_BODY, cookie);
    const secondBody = (await second.json()) as { data: { partner: { id: string } } };
    expect(secondBody.data.partner.id).toBe(firstBody.data.partner.id);
    const db = getDb();
    const rows = await db.select().from(partners).where(eq(partners.phone, "6281234567890"));
    expect(rows).toHaveLength(1);
  });

  test("GET /api/invites/:token publik: status valid + email disamarkan + 404 untuk token asing", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const created = await postJson("/api/partners/invites", INVITE_BODY, cookie);
    const createdBody = (await created.json()) as { data: { invite: { token: string } } };

    const res = await getJson(`/api/invites/${createdBody.data.invite.token}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { status: string; partner_name: string; email_hint: string };
    };
    expect(body.data.status).toBe("valid");
    expect(body.data.partner_name).toBe("Resto Undangan");
    expect(body.data.email_hint).toBe("p***@example.com");

    const missing = await getJson("/api/invites/token-tidak-ada");
    expect(missing.status).toBe(404);
    const missingBody = (await missing.json()) as { code: string };
    expect(missingBody.code).toBe("INVITE_NOT_FOUND");
  });

  test("accept menautkan akun login ke mitra; pemakaian kedua 409 INVITE_ALREADY_USED", async () => {
    const email = `mitra-baru@${TEST_EMAIL_DOMAIN}`;
    await createFreshAccount(email, "Mitra Baru");
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const created = await postJson(
      "/api/partners/invites",
      { ...INVITE_BODY, email },
      pelelangCookie,
    );
    const createdBody = (await created.json()) as {
      data: { partner: { id: string }; invite: { token: string } };
    };
    const cookie = await loginCookie(app, email);

    const accept = await postJson(
      `/api/invites/${createdBody.data.invite.token}/accept`,
      {},
      cookie,
    );
    expect(accept.status).toBe(200);
    const acceptBody = (await accept.json()) as {
      success: boolean;
      data: { user: { role: string; partner_id: string }; partner: { id: string } };
    };
    expect(acceptBody.success).toBe(true);
    expect(acceptBody.data.user.role).toBe("mitra");
    expect(acceptBody.data.user.partner_id).toBe(createdBody.data.partner.id);

    const db = getDb();
    const [userRow] = await db.select().from(user).where(eq(user.email, email));
    expect(userRow?.partnerId).toBe(createdBody.data.partner.id);

    const again = await postJson(
      `/api/invites/${createdBody.data.invite.token}/accept`,
      {},
      cookie,
    );
    expect(again.status).toBe(409);
    const againBody = (await again.json()) as { code: string };
    expect(againBody.code).toBe("INVITE_ALREADY_USED");
  });

  test("undangan kedaluwarsa 409 INVITE_EXPIRED, email tidak cocok 403 INVITE_EMAIL_MISMATCH", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const created = await postJson("/api/partners/invites", INVITE_BODY, pelelangCookie);
    const createdBody = (await created.json()) as {
      data: { invite: { id: string; token: string } };
    };
    const email = `salah-email@${TEST_EMAIL_DOMAIN}`;
    await createFreshAccount(email, "Email Salah");
    const cookie = await loginCookie(app, email);

    const mismatch = await postJson(
      `/api/invites/${createdBody.data.invite.token}/accept`,
      {},
      cookie,
    );
    expect(mismatch.status).toBe(403);
    expect(((await mismatch.json()) as { code: string }).code).toBe("INVITE_EMAIL_MISMATCH");

    await getDb()
      .update(partnerInvites)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(partnerInvites.id, createdBody.data.invite.id));
    const expired = await postJson(
      `/api/invites/${createdBody.data.invite.token}/accept`,
      {},
      cookie,
    );
    expect(expired.status).toBe(409);
    expect(((await expired.json()) as { code: string }).code).toBe("INVITE_EXPIRED");
  });

  test("akun yang sudah tertaut ke mitra lain ditolak 409 USER_ALREADY_BOUND", async () => {
    const pelelangCookie = await loginCookie(app, "pelelang@avisa.demo");
    const created = await postJson("/api/partners/invites", INVITE_BODY_NO_EMAIL, pelelangCookie);
    const createdBody = (await created.json()) as { data: { invite: { token: string } } };
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    const res = await postJson(
      `/api/invites/${createdBody.data.invite.token}/accept`,
      {},
      mitraCookie,
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe("USER_ALREADY_BOUND");
  });

  test("mitra tidak boleh membuat undangan (403 FORBIDDEN_ROLE) dan tamu ditolak 401", async () => {
    const mitraCookie = await loginCookie(app, "bahari@avisa.demo");
    const forbidden = await postJson("/api/partners/invites", INVITE_BODY, mitraCookie);
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as { code: string }).code).toBe("FORBIDDEN_ROLE");

    const anon = await postJson("/api/partners/invites", INVITE_BODY);
    expect(anon.status).toBe(401);
  });

  test("GET /api/partners/invites mengembalikan daftar undangan dengan status", async () => {
    const cookie = await loginCookie(app, "pelelang@avisa.demo");
    const created = await postJson("/api/partners/invites", INVITE_BODY, cookie);
    const createdBody = (await created.json()) as { data: { invite: { token: string } } };
    const res = await getJson("/api/partners/invites", cookie);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { items: Array<{ partner_name: string; status: string; url: string }> };
    };
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0]?.partner_name).toBe("Resto Undangan");
    expect(body.data.items[0]?.status).toBe("valid");
    expect(body.data.items[0]?.url).toContain(createdBody.data.invite.token);
  });

  test("health memuat google_oauth boolean", async () => {
    const res = await getJson("/api/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { google_oauth: boolean } };
    expect(typeof body.data.google_oauth).toBe("boolean");
  });
});

describe("nomor WhatsApp pelelang ganda (WA_PELELANG_PHONE daftar dipisah koma)", () => {
  const originalPhone = process.env.WA_PELELANG_PHONE;

  test("envPelelangPhones memecah daftar koma, menormalisasi, dan membuang duplikat", () => {
    process.env.WA_PELELANG_PHONE = "081299998888, 628111112222, 6281299998888";
    expect(envPelelangPhones()).toEqual(["6281299998888", "628111112222"]);
    process.env.WA_PELELANG_PHONE = originalPhone ?? "";
    if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
  });
});

describe.skipIf(!dbUp)("multi-nomor pelelang end-to-end", () => {
  const originalPhone = process.env.WA_PELELANG_PHONE;
  const originalMode = process.env.WA_MODE;
  const NUMBERS = ["081299990001", "081299990002", "081299990003"];

  beforeEach(async () => {
    await resetTestDb({ resetRate: true });
    process.env.WA_PELELANG_PHONE = NUMBERS.join(",");
  });

  test("semua nomor pelelang dikenali sebagai aktor pelelang", async () => {
    await loginCookie(app, "pelelang@avisa.demo");
    for (const phone of NUMBERS) {
      const resolved = await resolveWaActor(phone);
      expect(resolved?.actor.role).toBe("pelelang");
      expect(resolved?.partnerScopeId).toBe(PELELANG_ID);
    }
  });

  test("notifikasi pelelang broadcast ke semua nomor; balasan ber-targetPhone ke satu nomor saja", async () => {
    process.env.WA_MODE = "baileys";
    const db = getDb();
    await enqueueNotification(db, {
      partnerId: PELELANG_ID,
      text: "Butuh keputusan: nego di luar batas izin.",
      dedupeKey: "test:multi:1",
    });
    await enqueueNotification(db, {
      partnerId: PELELANG_ID,
      targetPhone: "081299990002",
      text: "Balasan untuk nomor kedua saja.",
      dedupeKey: "test:multi:2",
    });

    const sent: Array<{ phone: string; text: string }> = [];
    const sender: TextSender = {
      sendText: async (phone, text) => {
        sent.push({ phone, text });
      },
    };
    const result = await flushOutbox(sender);
    expect(result.sent).toBe(2);
    expect(
      sent.filter((row) => row.text.startsWith("Butuh keputusan")).map((r) => r.phone),
    ).toEqual(["6281299990001", "6281299990002", "6281299990003"]);
    expect(
      sent.filter((row) => row.text.startsWith("Balasan untuk nomor kedua")).map((r) => r.phone),
    ).toEqual(["6281299990002"]);

    if (originalMode === undefined) delete process.env.WA_MODE;
    else process.env.WA_MODE = originalMode;
    if (originalPhone === undefined) delete process.env.WA_PELELANG_PHONE;
    else process.env.WA_PELELANG_PHONE = originalPhone;
  });
});
