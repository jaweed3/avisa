import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getDb, pingDb } from "../src/db/client";
import { findWaAccount, findWaHistory } from "../src/db/repo/wa";
import { inboundMessages, outbox, waAccounts } from "../src/db/schema";
import { ACTOR_TOKEN_HEADER, signActorToken, verifyActorToken } from "../src/lib/actor-token";
import { requireRole, requireSession, type AuthActor } from "../src/lib/auth-guard";
import { runAgentForActor } from "../src/modules/agent/run";
import { replyForAgentError } from "../src/modules/wa/agent-channel";
import { setPartnerPhone } from "../src/db/repo/partners";
import { PELELANG_ID } from "../src/infra/whatsapp/mode";
import { handleWhatsAppMessage, type WaAgentRunner } from "../src/modules/wa/inbound";
import { resolveWaActor } from "../src/modules/wa/identity";
import { env } from "../src/config/env";
import { AppError } from "../src/shared/errors";
import {
  confirmBatches,
  planAllocation,
  approveAllocation,
} from "../src/modules/allocation/service";
import { listOffers } from "../src/modules/offers/service";
import { listDeals } from "../src/modules/deals/service";
import { enqueueNotification } from "../src/modules/notifications/service";
import { eq } from "drizzle-orm";
import { resetTestDb } from "./helpers/db";

const dbUp = await pingDb();
const PARTNER = "partner-pasar-segar";
const PARTNER_PHONE = "6285143396221";
const PELELANG_PHONE = "6281299998888";

const stubReplyParser = async (text: string) => {
  const lower = text.toLowerCase();
  const price = lower.match(/\b(\d{4,6})\b/);
  if (lower.includes("nego"))
    return { action: "negotiate" as const, pricePerKg: price ? Number(price[1]) : 20000 };
  if (lower.startsWith("ya")) return { action: "accept" as const };
  return null;
};

const originalPelelangPhone = process.env.WA_PELELANG_PHONE;
const originalAgentEnabled = env.AGENT_ENABLED;

async function reset() {
  await resetTestDb({ resetRate: true });
  const db = getDb();
  await setPartnerPhone(db, PARTNER, null);
  process.env.WA_PELELANG_PHONE = "";
  (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = true;
}

async function approvedOffer(partnerId: string, kg = 120) {
  const batches = await confirmBatches([{ species: "tongkol", kg, grade: "A", ice: "aman" }]);
  const plan = await planAllocation(batches.map((b) => b.id));
  await approveAllocation(plan.id);
  const offer = (await listOffers()).find(
    (o) => o.partnerId === partnerId && o.allocationId === plan.id,
  );
  if (!offer) throw new Error("offer tidak terbentuk");
  return offer;
}

function recordingRunner(text = "Jawaban agen untuk pesan Anda.") {
  const calls: Array<{
    actor: AuthActor;
    goal: string;
    history: Array<{ role: string; content: string }>;
  }> = [];
  const runner: WaAgentRunner = async (actor, input) => {
    calls.push({ actor, goal: input.goal, history: input.history });
    return { text, source: "llm", run_id: "run-test-1" };
  };
  return { calls, runner };
}

afterEach(() => {
  (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = originalAgentEnabled;
  if (originalPelelangPhone === undefined) delete process.env.WA_PELELANG_PHONE;
  else process.env.WA_PELELANG_PHONE = originalPelelangPhone;
});

describe.skipIf(!dbUp)("token aktor lintas kanal", () => {
  beforeEach(reset);

  test("token aktor membawa identitas dan lolos requireRole sesuai peran", async () => {
    const actor: AuthActor = {
      userId: "user-bahari",
      email: "",
      name: "Bahari",
      role: "mitra",
      partnerId: PARTNER,
    };
    const token = signActorToken(actor, { channel: "wa" });
    const payload = verifyActorToken(token);
    expect(payload?.role).toBe("mitra");
    expect(payload?.partnerId).toBe(PARTNER);
    expect(payload?.channel).toBe("wa");

    const headers = new Headers({ [ACTOR_TOKEN_HEADER]: token });
    const resolved = await requireSession(headers);
    expect(resolved.userId).toBe("user-bahari");
    expect(resolved.role).toBe("mitra");
    expect(resolved.partnerId).toBe(PARTNER);

    // Otorisasi tetap ditegakkan: mitra ditolak di endpoint pelelang.
    await expect(requireRole(headers, ["pelelang"])).rejects.toBeInstanceOf(AppError);
    const allowed = await requireRole(headers, ["mitra"]);
    expect(allowed.userId).toBe("user-bahari");
  });

  test("token rusak atau kedaluwarsa ditolak, bukan jatuh ke cookie kosong", async () => {
    expect(verifyActorToken("garbage")).toBeNull();
    const expired = signActorToken(
      { userId: "u1", role: "pelelang", partnerId: null },
      { ttlSeconds: -10 },
    );
    expect(verifyActorToken(expired)).toBeNull();
    const bad = `${expired.split(".").slice(0, 2).join(".")}.tampered`;
    const headers = new Headers({ [ACTOR_TOKEN_HEADER]: bad });
    await expect(requireSession(headers)).rejects.toThrow(/Token aktor/);
  });
});

describe.skipIf(!dbUp)("identitas WhatsApp -> aktor", () => {
  beforeEach(reset);

  test("nomor mitra terdaftar dipetakan ke aktor mitra dan tercatat di wa_accounts", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const resolved = await resolveWaActor(PARTNER_PHONE);
    expect(resolved?.actor.role).toBe("mitra");
    expect(resolved?.actor.partnerId).toBe(PARTNER);
    expect(resolved?.partnerScopeId).toBe(PARTNER);
    expect(resolved?.source).toBe("directory");

    const account = await findWaAccount(getDb(), PARTNER_PHONE);
    expect(account?.status).toBe("verified");
    expect(account?.role).toBe("mitra");
    expect(account?.partnerId).toBe(PARTNER);
  });

  test("nomor pelelang dari WA_PELELANG_PHONE dipetakan ke aktor pelelang", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const resolved = await resolveWaActor(`0${PELELANG_PHONE.slice(2)}`);
    expect(resolved?.actor.role).toBe("pelelang");
    expect(resolved?.partnerScopeId).toBe(PELELANG_ID);
  });

  test("nomor asing tidak dikenali", async () => {
    expect(await resolveWaActor("6281111111111")).toBeNull();
  });

  test("adapter verifikasi: nomor belum terverifikasi ditandai pending", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const rejectVerifier = {
      async verify() {
        return { verified: false, method: "otp" as const };
      },
    };
    expect(await resolveWaActor(PARTNER_PHONE, { verifier: rejectVerifier })).toBeNull();
    const account = await findWaAccount(getDb(), PARTNER_PHONE);
    expect(account?.status).toBe("pending");
    expect(account?.verificationMethod).toBe("otp");

    // Setelah lolos verifikasi, resolve berikutnya memakai wa_accounts.
    const acceptVerifier = {
      async verify() {
        return { verified: true, method: "otp" as const };
      },
    };
    const resolved = await resolveWaActor(PARTNER_PHONE, { verifier: acceptVerifier });
    expect(resolved?.verificationMethod).toBe("otp");
  });
});

describe.skipIf(!dbUp)("router pesan WhatsApp masuk", () => {
  beforeEach(reset);

  async function outboxRows() {
    return getDb().select().from(outbox);
  }

  test("balasan penawaran mitra tetap deterministik, agent tidak dipanggil", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    await approvedOffer(PARTNER);
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-1", fromPhone: PARTNER_PHONE, text: "ya saya ambil" },
      { replyParser: stubReplyParser, agentRunner: runner },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("accept");
    expect(calls).toHaveLength(0);
    expect(await listDeals()).toHaveLength(1);
  });

  test("mitra tanpa balasan penawaran dikenali diteruskan ke agent (scoped mitra)", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const { calls, runner } = recordingRunner("Piutang Anda aman, tidak ada tunggakan.");
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-2", fromPhone: PARTNER_PHONE, text: "cek piutang saya dong" },
      { replyParser: stubReplyParser, agentRunner: runner },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("agent");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.actor.role).toBe("mitra");
    expect(calls[0]?.actor.partnerId).toBe(PARTNER);
    expect(calls[0]?.goal).toContain("cek piutang");
    const rows = await outboxRows();
    const reply = rows.find((row) => row.dedupeKey === `wa-agent:${result.inboundId}`);
    expect(reply?.text).toContain("Piutang Anda aman");
    expect(reply?.partnerId).toBe(PARTNER);
  });

  test("pesan pelelang masuk ke agent dan balasannya dikirim atas nama PELELANG_ID", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner("Laporan hari ini: 2 batch, 55 kg.");
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-3", fromPhone: PELELANG_PHONE, text: "laporan hari ini" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("handled");
    expect(calls[0]?.actor.role).toBe("pelelang");
    const reply = (await outboxRows()).find(
      (row) => row.dedupeKey === `wa-agent:${result.inboundId}`,
    );
    expect(reply?.partnerId).toBe(PELELANG_ID);
  });

  test("nomor asing diabaikan tanpa memanggil agent", async () => {
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-4", fromPhone: "6281111111111", text: "halo" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("ignored");
    expect(calls).toHaveLength(0);
    expect(await outboxRows()).toHaveLength(0);
  });

  test("command bantuan dibalas tanpa LLM", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-5", fromPhone: PELELANG_PHONE, text: "bantuan" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("help");
    expect(calls).toHaveLength(0);
    const reply = (await outboxRows()).find((row) =>
      row.text.includes("Bapak/Ibu bisa menulis seperti biasa saja"),
    );
    expect(reply).toBeDefined();
  });

  test("pesan duplikat (waMessageId sama) tidak dijalankan dua kali", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner();
    const input = { waMessageId: "wa-dup", fromPhone: PELELANG_PHONE, text: "cek stok" };
    const first = await handleWhatsAppMessage(input, { agentRunner: runner });
    const second = await handleWhatsAppMessage(input, { agentRunner: runner });
    expect(first.status).toBe("handled");
    expect(second.status).toBe("duplicate");
    expect(calls).toHaveLength(1);
  });

  test("riwayat percakapan ikut dikirim ke agent (balasan pendek nyambung)", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const db = getDb();
    await enqueueNotification(db, {
      partnerId: PARTNER,
      text: "Halo, ada penawaran 30kg tongkol @ Rp30000. Balas YA kalau cocok.",
      dedupeKey: "test:history-out",
    });
    await handleWhatsAppMessage(
      { waMessageId: "wa-h1", fromPhone: PARTNER_PHONE, text: "berapa kg yang ditawarkan?" },
      { replyParser: stubReplyParser, agentRunner: recordingRunner("30 kg.").runner },
    );
    const { calls, runner } = recordingRunner("Baik, saya siapkan.");
    await handleWhatsAppMessage(
      { waMessageId: "wa-h2", fromPhone: PARTNER_PHONE, text: "ya lanjut" },
      { replyParser: stubReplyParser, agentRunner: runner },
    );
    expect(calls[0]?.history.length).toBeGreaterThan(0);
    const contents = calls[0]?.history.map((turn) => turn.content).join(" | ") ?? "";
    expect(contents).toContain("penawaran 30kg tongkol");
    expect(contents).not.toContain("ya lanjut");
  });

  test("agent mati (AGENT_ENABLED=0) dibalas jujur dan tidak memanggil agent", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = false;
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-6", fromPhone: PELELANG_PHONE, text: "cek stok" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("ignored");
    expect(result.reason).toBe("AGENT_DISABLED");
    expect(calls).toHaveLength(0);
    expect(
      (await outboxRows()).some((row) => row.text.includes("sedang dimatikan sementara")),
    ).toBe(true);
  });

  test("error domain dari agent dibalas ke pengirim dan pesan ditandai gagal", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const runner: WaAgentRunner = async () => {
      throw new AppError("Kuota harian run agent habis.", 429, "BUDGET_EXCEEDED");
    };
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-7", fromPhone: PELELANG_PHONE, text: "cek stok" },
      { agentRunner: runner },
    );
    expect(result.status).toBe("failed");
    const reply = (await outboxRows()).find((row) =>
      row.text.includes("Kuota harian run agent habis"),
    );
    expect(reply).toBeDefined();
  });
});

describe.skipIf(!dbUp)("runAgentForActor: token aktor dikirim ke ai-service", () => {
  let server: ReturnType<typeof Bun.serve>;
  const captured: {
    body: Record<string, unknown>;
    headers: Record<string, string>;
  } = { body: {}, headers: {} };
  const originalAiUrl = env.AI_SERVICE_URL;

  beforeEach(reset);
  afterAll(() => {
    (env as { AI_SERVICE_URL: string }).AI_SERVICE_URL = originalAiUrl;
  });

  test("payload membawa actor_token + history, run tersimpan dengan aktor benar", async () => {
    server = Bun.serve({
      port: 0,
      async fetch(request) {
        captured.body = (await request.json()) as Record<string, unknown>;
        captured.headers = { cookie: request.headers.get("cookie") ?? "" };
        return Response.json({
          success: true,
          message: "Orkestrasi agen selesai.",
          data: {
            run_id: (captured.body.run_id as string) ?? "run-x",
            steps: 1,
            text: "Siap, laporan sudah dicek.",
            source: "llm",
            tasks: [],
            trace: [
              {
                step: 1,
                tool: "report.daily",
                thinking: "cek laporan",
                input: {},
                output: "Total 0 kg",
              },
            ],
          },
        });
      },
    });
    (env as { AI_SERVICE_URL: string }).AI_SERVICE_URL = `http://localhost:${server.port}`;

    const actor: AuthActor = {
      userId: "user-pelelang",
      email: "",
      name: "Pelelang",
      role: "pelelang",
      partnerId: null,
    };
    const outcome = await runAgentForActor(actor, {
      goal: "laporan hari ini",
      channel: "wa",
      history: [{ role: "user", content: "cek stok" }],
    });
    expect(outcome.text).toBe("Siap, laporan sudah dicek.");
    expect(captured.body.role).toBe("pelelang");
    expect(captured.body.actor_id).toBe("user-pelelang");
    expect(captured.body.history).toEqual([{ role: "user", content: "cek stok" }]);

    // Token yang dikirim benar-benar bisa dipakai sebagai identitas di backend.
    const token = captured.body.actor_token as string;
    const payload = verifyActorToken(token);
    expect(payload?.role).toBe("pelelang");
    expect(payload?.channel).toBe("wa");
    const resolved = await requireSession(new Headers({ [ACTOR_TOKEN_HEADER]: token }));
    expect(resolved.userId).toBe("user-pelelang");

    server.stop(true);
    const runs = await getDb().execute(
      "SELECT actor_role, actor_id, status FROM agent_runs" as never,
    );
    const rows = runs as unknown as Array<Array<Record<string, unknown>>>;
    expect(JSON.stringify(rows)).toContain("pelelang");
  });

  test("AGENT_ENABLED=0 menolak dengan AGENT_DISABLED", async () => {
    (env as { AGENT_ENABLED: boolean }).AGENT_ENABLED = false;
    await expect(
      runAgentForActor(
        { userId: "u1", email: "", name: "P", role: "pelelang", partnerId: null },
        { goal: "cek stok", channel: "wa" },
      ),
    ).rejects.toThrow(/dimatikan/);
  });
});

describe.skipIf(!dbUp)("voice note WhatsApp", () => {
  beforeEach(reset);

  const audio = { base64: Buffer.from("audio-uji").toString("base64"), mimeType: "audio/ogg" };

  test("voice note pelelang ditranskripsi lalu diteruskan ke agent", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner("Siap, saya catat stoknya.");
    const heard: string[] = [];
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-voice-1", fromPhone: PELELANG_PHONE, text: "", audio },
      {
        agentRunner: runner,
        transcribe: async (input) => {
          heard.push(input.mimeType);
          return "cek stok hari ini";
        },
        replyParser: stubReplyParser,
      },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("agent");
    expect(heard).toEqual(["audio/ogg"]);
    expect(calls[0]?.goal).toBe("cek stok hari ini");
    const rows = await getDb()
      .select()
      .from(inboundMessages)
      .where(eq(inboundMessages.waMessageId, "wa-voice-1"));
    expect(rows[0]?.text).toBe("cek stok hari ini");
  });

  test("voice note mitra yang berisi jawaban penawaran tetap diproses deterministik", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    await approvedOffer(PARTNER);
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-voice-2", fromPhone: PARTNER_PHONE, text: "", audio },
      {
        agentRunner: runner,
        transcribe: async () => "ya saya ambil",
        replyParser: stubReplyParser,
      },
    );
    expect(result.status).toBe("handled");
    expect(result.action).toBe("accept");
    expect(calls).toHaveLength(0);
    expect(await listDeals()).toHaveLength(1);
  });

  test("transkripsi gagal dibalas jujur dan pesan ditandai gagal", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-voice-3", fromPhone: PELELANG_PHONE, text: "", audio },
      {
        agentRunner: runner,
        transcribe: async () => {
          throw new AppError("STT sedang gangguan.", 502, "STT_UPSTREAM_ERROR");
        },
      },
    );
    expect(result.status).toBe("failed");
    expect(calls).toHaveLength(0);
    const reply = (await getDb().select().from(outbox)).find((row) =>
      row.text.includes("belum bisa ditranskripsi"),
    );
    expect(reply).toBeDefined();
    const rows = await getDb()
      .select()
      .from(inboundMessages)
      .where(eq(inboundMessages.waMessageId, "wa-voice-3"));
    expect(rows[0]?.status).toBe("failed");
    expect(rows[0]?.kind).toBe("voice");
  });

  test("voice note kosong setelah transkripsi tidak memanggil agent", async () => {
    process.env.WA_PELELANG_PHONE = PELELANG_PHONE;
    const { calls, runner } = recordingRunner();
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-voice-4", fromPhone: PELELANG_PHONE, text: "", audio },
      { agentRunner: runner, transcribe: async () => "   " },
    );
    expect(result.status).toBe("ignored");
    expect(result.reason).toBe("VOICE_EMPTY");
    expect(calls).toHaveLength(0);
    expect(
      (await getDb().select().from(outbox)).some((row) =>
        row.text.includes("belum terdengar jelas"),
      ),
    ).toBe(true);
  });

  test("nomor asing yang mengirim voice note tidak ditranskripsi", async () => {
    let transcribed = false;
    const result = await handleWhatsAppMessage(
      { waMessageId: "wa-voice-5", fromPhone: "6281111111111", text: "", audio },
      {
        transcribe: async () => {
          transcribed = true;
          return "halo";
        },
      },
    );
    expect(result.status).toBe("ignored");
    expect(transcribed).toBe(false);
  });
});

describe.skipIf(!dbUp)("riwayat percakapan", () => {
  beforeEach(reset);

  test("findWaHistory menggabungkan pesan masuk dan keluar terurut waktu", async () => {
    await setPartnerPhone(getDb(), PARTNER, PARTNER_PHONE);
    const { runner } = recordingRunner("Balasan pertama.");
    const res = await handleWhatsAppMessage(
      { waMessageId: "wa-hist-1", fromPhone: PARTNER_PHONE, text: "halo" },
      { replyParser: stubReplyParser, agentRunner: runner },
    );
    expect(res.status).toBe("handled");
    const turns = await findWaHistory(getDb(), { phone: PARTNER_PHONE, partnerScopeId: PARTNER });
    expect(turns.some((t) => t.direction === "in" && t.text === "halo")).toBe(true);
    void eq;
    void waAccounts;
  });
});

describe("balasan gagal agent", () => {
  test("batas token (pesan tidak dipahami) minta ketik ulang, bukan mengaku gangguan", () => {
    const reply = replyForAgentError(new Error("Batas token per run (50000) terlampaui."));
    expect(reply).toContain("belum bisa saya proses");
    expect(reply).toContain("ketik ulang");
    expect(reply).not.toContain("gangguan");
  });

  test("kegagalan infrastruktur tetap disebut gangguan", () => {
    expect(replyForAgentError(new Error("fetch failed ECONNREFUSED"))).toContain("gangguan");
  });
});
