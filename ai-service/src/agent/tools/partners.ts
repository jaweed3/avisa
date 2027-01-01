import { z } from "zod";
import { callBackend } from "../backend-client";
import { defineTool, type AnyTool } from "../registry";
import { toolRequestOptions } from "./request-context";
import { obj } from "./schema";

interface PartnerInviteResponse {
  partner: {
    id: string;
    name: string;
    kind: string;
    capacity_kg: number;
    grades: string[];
    base_price: number;
  };
  invite: {
    id: string;
    token: string;
    url: string;
    expires_at: string;
    status: string;
  };
}

export const partnersTools: AnyTool[] = [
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
    permission: "pelelang",
    authority: "agent",
    sideEffect: "external",
    handler: async (input, ctx) => {
      const data = await callBackend<PartnerInviteResponse>("/api/partners/invites", {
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
