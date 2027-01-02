import { Elysia } from "elysia";
import { z } from "zod";
import { waMode } from "../infra/whatsapp/mode";
import { verifyWahaHmac, wahaWebhookSecret } from "../infra/whatsapp/waha/config";
import { downloadWahaMedia } from "../infra/whatsapp/waha/media";
import { parseWahaWebhookPayload } from "../infra/whatsapp/waha/message";
import { requireRole } from "../lib/auth-guard";
import { ok } from "../lib/response";
import { isKnownWaNumber } from "../modules/wa/identity";
import { handleWhatsAppMessage } from "../modules/wa/inbound";
import {
  addPelelangPhone,
  listPelelangPhones,
  removePelelangPhone,
} from "../modules/wa/pelelang-phones";
import { UnauthorizedError, ValidationError } from "../shared/errors";
import { MAX_WA_IMAGE_BYTES } from "../shared/limits";

const phoneBodySchema = z.object({ phone: z.string().min(8).max(20) }).strict();

function parsePhone(body: unknown): string {
  const parsed = phoneBodySchema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError("Validasi gagal pada input yang dikirim.", "VALIDATION_ERROR");
  }
  return parsed.data.phone;
}

/**
 * Route WhatsApp:
 * - `/wa/pelelang-phones`: manajemen nomor LPI di database (khusus pelelang).
 * - `/wa/webhook`: penerima webhook WAHA (engine GOWS), diamankan HMAC-SHA512.
 */
export const waRoutes = new Elysia()
  .post(
    "/wa/webhook",
    async ({ request, body }) => {
      const rawBody = typeof body === "string" ? body : JSON.stringify(body ?? {});
      const secret = wahaWebhookSecret();
      if (secret) {
        const signature = request.headers.get("x-webhook-hmac") ?? "";
        if (!verifyWahaHmac(rawBody, signature, secret)) {
          throw new UnauthorizedError(
            "Signature webhook WAHA tidak valid.",
            "INVALID_WEBHOOK_SIGNATURE",
          );
        }
      }
      if (waMode() !== "waha") {
        return ok("Webhook WAHA diabaikan karena WA_MODE bukan waha.", { ignored: true });
      }

      let payload: unknown;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        throw new ValidationError("Payload webhook WAHA bukan JSON valid.", "VALIDATION_ERROR");
      }

      const parsed = await parseWahaWebhookPayload(payload);
      if (parsed.kind === "ignored") {
        return ok("Event webhook WAHA diabaikan.", { ignored: true, reason: parsed.reason });
      }

      let audio: { base64: string; mimeType: string } | undefined;
      let image: { base64: string; mimeType: string } | undefined;
      if (parsed.media && (await isKnownWaNumber(parsed.fromPhone))) {
        const isImage = parsed.media.mimeType.toLowerCase().startsWith("image/");
        try {
          if (isImage) {
            // Batas gambar lebih kecil dari audio; mime non jpeg/png/webp sudah
            // disaring parser sehingga tidak pernah sampai ke sini.
            image = await downloadWahaMedia(parsed.media.url, parsed.media.mimeType, fetch, {
              maxBytes: MAX_WA_IMAGE_BYTES,
              label: "gambar",
            });
          } else {
            audio = await downloadWahaMedia(parsed.media.url, parsed.media.mimeType);
          }
        } catch (err) {
          console.error(
            `WAHA media gagal diunduh untuk ${parsed.waMessageId}:`,
            err instanceof Error ? err.message : String(err),
          );
        }
      }

      const result = await handleWhatsAppMessage({
        waMessageId: parsed.waMessageId,
        fromPhone: parsed.fromPhone,
        text: parsed.text,
        ...(audio ? { audio } : {}),
        ...(image ? { image } : {}),
      });
      console.log(
        `WAHA masuk dari ${parsed.fromPhone} (${parsed.waMessageId}): ${result.status}` +
          (result.reason ? ` - ${result.reason}` : ""),
      );
      return ok("Webhook WAHA diproses.", { status: result.status });
    },
    { parse: "text" },
  )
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
