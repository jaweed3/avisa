import { Elysia } from "elysia";
import { z } from "zod";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import {
  addPelelangPhone,
  listPelelangPhones,
  removePelelangPhone,
} from "../modules/wa/pelelang-phones";
import { ValidationError } from "../shared/errors";

const phoneBodySchema = z.object({ phone: z.string().min(8).max(20) }).strict();

function parsePhone(body: unknown): string {
  const parsed = phoneBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError("Validasi gagal pada input yang dikirim.", "VALIDATION_ERROR");
  }
  return parsed.data.phone;
}

/**
 * Nomor WhatsApp LPI di database (wa_accounts), bukan env. Tambah/hapus
 * langsung aktif tanpa restart; hanya peran pelelang yang boleh mengubah.
 */
export const waRoutes = new Elysia()
  .get("/wa/pelelang-phones", async ({ request }) => {
    await requireRole(request.headers, ["pelelang"]);
    return ok("Daftar nomor WhatsApp LPI berhasil dimuat.", {
      phones: await listPelelangPhones(),
    });
  })
  .post("/wa/pelelang-phones", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const phones = await addPelelangPhone(parsePhone(body));
    return ok("Nomor WhatsApp LPI berhasil ditambahkan dan langsung aktif.", { phones });
  })
  .delete("/wa/pelelang-phones", async ({ request, body }) => {
    await requireRole(request.headers, ["pelelang"]);
    const phones = await removePelelangPhone(parsePhone(body));
    return ok("Nomor WhatsApp LPI berhasil dihapus.", { phones });
  });
