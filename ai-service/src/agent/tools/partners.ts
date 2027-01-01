import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type RegisteredTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

const partnerInviteResponseSchema = z
  .object({
    partner: z
      .object({
        name: z.string(),
        kind: z.string(),
        capacity_kg: z.number(),
        grades: z.array(z.string()),
        base_price: z.number(),
      })
      .passthrough(),
    invite: z.object({ url: z.string(), expires_at: z.string() }).passthrough(),
  })
  .passthrough();

export const partnersTools: RegisteredTool[] = [
  defineTool({
    name: "mitra.invite",
    description:
      "Tambah mitra (atau pakai mitra dengan nomor WA yang sama) lalu kirim link undangan sekali pakai ke WhatsApp mitra. Wajib: nama, nomor WA, jenis mitra (resto/pasar/pengolah/umkm), grade yang diterima (A/B/AB), kapasitas kg per hari, dan harga dasar per kg.",
    input: z.object({
      name: z.string().min(1).max(120),
      phone: z.string().min(8).max(20),
      email: z.string().email().optional(),
      kind: z.enum(["resto", "pasar", "pengolah", "umkm"]),
      capacity_kg: z.number().positive(),
      grades: z.enum(["A", "B", "AB"]),
      base_price: z.number().int().nonnegative(),
      yesterday_price: z.number().int().nonnegative().optional(),
      tengkulak_price: z.number().int().nonnegative().optional(),
    }),
    parameters: obj(
      {
        name: { type: "string", description: "Nama mitra." },
        phone: { type: "string", description: "Nomor WhatsApp mitra (boleh format 08xx)." },
        email: { type: "string", description: "Email mitra (opsional)." },
        kind: {
          type: "string",
          enum: ["resto", "pasar", "pengolah", "umkm"],
          description: "Jenis mitra.",
        },
        capacity_kg: { type: "number", description: "Kapasitas harian mitra dalam kg." },
        grades: {
          type: "string",
          enum: ["A", "B", "AB"],
          description: "Grade ikan yang diterima.",
        },
        base_price: { type: "number", description: "Harga dasar per kg (Rp)." },
        yesterday_price: { type: "number", description: "Opsional: harga kemarin per kg." },
        tengkulak_price: { type: "number", description: "Opsional: harga tengkulak per kg." },
      },
      ["name", "phone", "kind", "capacity_kg", "grades", "base_price"],
    ),
    summary:
      "Tambah mitra baru dan kirim link undangan sekali pakai ke WhatsApp mitra (onboarding mitra).",
    backendEndpoint: "POST /api/partners/invites",
    permission: "pelelang",
    authority: "agent",
    sideEffect: "external",
    handler: async (input, ctx) => {
      const data = await callBackend("/api/partners/invites", {
        schema: partnerInviteResponseSchema,
        ...toolRequestOptions(ctx),
        method: "POST",
        body: input,
      });
      return (
        `Mitra ${data.partner.name} tersimpan: ${data.partner.kind}, kapasitas ${data.partner.capacity_kg}kg, ` +
        `grade ${data.partner.grades.join("/")}, harga dasar Rp${data.partner.base_price}/kg. ` +
        `Link undangan sudah dikirim ke WhatsApp mitra: ${data.invite.url} ` +
        `(berlaku sampai ${data.invite.expires_at}, sekali pakai).`
      );
    },
  }),
];
