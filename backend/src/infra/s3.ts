import { createHash, createHmac } from "node:crypto";
import { S3Client, type S3FilePresignOptions } from "bun";
import { env, type AppEnv } from "../config/env";

export interface S3ConnectionConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  virtualHostedStyle: boolean;
  publicUrl?: string;
}

export interface UploadedObjectResult {
  key: string;
  bucket: string;
  size: number;
  url?: string;
}

let client: S3Client | undefined;
let ensuredBucketKey: string | undefined;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmacSha256(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function formatAmzDate(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

async function signedBucketRequest(
  method: "HEAD" | "PUT",
  cfg: S3ConnectionConfig,
  now = new Date(),
): Promise<Response> {
  const parsed = new URL(cfg.endpoint);
  const host = cfg.virtualHostedStyle ? `${cfg.bucket}.${parsed.host}` : parsed.host;
  const canonicalUri = cfg.virtualHostedStyle ? "/" : `/${encodeURIComponent(cfg.bucket)}`;
  const targetUrl = `${parsed.protocol}//${host}${canonicalUri}`;
  const { amzDate, dateStamp } = formatAmzDate(now);
  const payloadHash = sha256Hex("");

  const canonicalHeaders =
    `host:${host}\n` + `x-amz-content-sha256:${payloadHash}\n` + `x-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(targetUrl, {
    method,
    headers: {
      Host: host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: authorization,
    },
    signal: AbortSignal.timeout(4000),
  });
}

/**
 * Pastikan bucket privat S3/RustFS sudah ada (idempoten, tanpa policy publik).
 * Jika belum ada (404), buat otomatis agar dev/QA tidak mentok error bucket hilang.
 */
export async function ensureBucketExists(loaded: AppEnv = env): Promise<void> {
  if (!isS3Configured(loaded)) {
    throw new Error("Kredensial S3 belum lengkap di backend/.env.");
  }
  const cfg = s3Config(loaded);
  const cacheKey = `${cfg.endpoint}|${cfg.bucket}`;
  if (loaded === env && ensuredBucketKey === cacheKey) return;

  const headRes = await signedBucketRequest("HEAD", cfg);
  if (headRes.status === 200) {
    if (loaded === env) ensuredBucketKey = cacheKey;
    return;
  }
  if (headRes.status === 404) {
    const putRes = await signedBucketRequest("PUT", cfg);
    if (putRes.status === 200 || putRes.status === 204 || putRes.status === 409) {
      if (loaded === env) ensuredBucketKey = cacheKey;
      return;
    }
    throw new Error(`HTTP_${putRes.status}_CREATE_BUCKET`);
  }
  if (headRes.status === 403) {
    throw new Error("S3_AUTH_FAILED");
  }
  throw new Error(`HTTP_${headRes.status}_HEAD_BUCKET`);
}

export function describeS3Error(err: unknown, loaded: AppEnv = env): string {
  const cfg = s3Config(loaded);
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("S3_AUTH_FAILED") || msg.includes("403") || msg.includes("AccessDenied")) {
    return `Kredensial S3/RustFS ditolak untuk bucket "${cfg.bucket}". Periksa S3_ACCESS_KEY_ID & S3_SECRET_ACCESS_KEY.`;
  }
  if (
    msg.includes("ECONNREFUSED") ||
    msg.includes("Unable to connect") ||
    msg.includes("fetch failed") ||
    msg.includes("Timeout") ||
    msg.includes("AbortError")
  ) {
    return `RustFS S3 tidak terjangkau di ${cfg.endpoint}. Jalankan "docker compose up -d rustfs" lalu coba lagi.`;
  }
  if (msg.includes("NoSuchBucket") || msg.includes("CREATE_BUCKET")) {
    return `Bucket "${cfg.bucket}" belum bisa dibuat di RustFS (${cfg.endpoint}). Cek izin akun S3.`;
  }
  return `Gagal menyimpan foto ke S3/RustFS (${cfg.endpoint}, bucket "${cfg.bucket}"). Pastikan layanan aktif dan kredensial benar.`;
}

export function s3Config(loaded: AppEnv = env): S3ConnectionConfig {
  const endpoint = loaded.S3_ENDPOINT.replace(/\/+$/, "");
  const publicUrl = loaded.S3_PUBLIC_URL.trim().replace(/\/+$/, "");
  return {
    endpoint,
    region: loaded.S3_REGION,
    bucket: loaded.S3_BUCKET,
    accessKeyId: loaded.S3_ACCESS_KEY_ID,
    secretAccessKey: loaded.S3_SECRET_ACCESS_KEY,
    virtualHostedStyle: loaded.S3_VIRTUAL_HOSTED_STYLE,
    ...(publicUrl ? { publicUrl } : {}),
  };
}

export function isS3Configured(loaded: AppEnv = env): boolean {
  return Boolean(
    loaded.S3_ENDPOINT &&
    loaded.S3_BUCKET &&
    loaded.S3_ACCESS_KEY_ID &&
    loaded.S3_SECRET_ACCESS_KEY,
  );
}

export function getS3Client(loaded: AppEnv = env): S3Client {
  if (!isS3Configured(loaded)) {
    throw new Error(
      "Kredensial S3 belum lengkap. Isi S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY di backend/.env.",
    );
  }
  if (!client || loaded !== env) {
    const cfg = s3Config(loaded);
    const created = new S3Client({
      endpoint: cfg.endpoint,
      region: cfg.region,
      bucket: cfg.bucket,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      virtualHostedStyle: cfg.virtualHostedStyle,
    });
    if (loaded === env) {
      client = created;
    }
    return created;
  }
  return client;
}

export function resetS3Client(): void {
  client = undefined;
  ensuredBucketKey = undefined;
}

export function buildObjectUrl(key: string, loaded: AppEnv = env): string | undefined {
  const cfg = s3Config(loaded);
  if (!cfg.publicUrl) return undefined;
  const normalizedKey = key.replace(/^\/+/, "");
  return `${cfg.publicUrl}/${normalizedKey}`;
}

export async function uploadObject(
  key: string,
  body: string | Uint8Array | ArrayBuffer | Blob,
  contentType?: string,
): Promise<UploadedObjectResult> {
  const s3 = getS3Client();
  const normalizedKey = key.replace(/^\/+/, "");
  const file = s3.file(normalizedKey);
  let size: number;
  try {
    size = await file.write(body, contentType ? { type: contentType } : undefined);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("NoSuchBucket") || msg.includes("404")) {
      ensuredBucketKey = undefined;
      await ensureBucketExists();
      size = await file.write(body, contentType ? { type: contentType } : undefined);
    } else {
      throw err;
    }
  }
  const url = buildObjectUrl(normalizedKey);
  return {
    key: normalizedKey,
    bucket: env.S3_BUCKET,
    size,
    ...(url ? { url } : {}),
  };
}

export async function downloadObject(key: string): Promise<Uint8Array> {
  const normalizedKey = key.replace(/^\/+/, "");
  return getS3Client().file(normalizedKey).bytes();
}

export async function objectExists(key: string): Promise<boolean> {
  const normalizedKey = key.replace(/^\/+/, "");
  return getS3Client().file(normalizedKey).exists();
}

export async function deleteObject(key: string): Promise<void> {
  const normalizedKey = key.replace(/^\/+/, "");
  await getS3Client().file(normalizedKey).delete();
}

export function presignObjectUrl(
  key: string,
  options: S3FilePresignOptions = { expiresIn: 900, method: "GET" },
): string {
  const normalizedKey = key.replace(/^\/+/, "");
  return getS3Client().presign(normalizedKey, options);
}

export async function pingS3(loaded: AppEnv = env): Promise<boolean> {
  if (!isS3Configured(loaded)) return false;
  try {
    const endpoint = loaded.S3_ENDPOINT.replace(/\/+$/, "");
    const response = await fetch(`${endpoint}/health/ready`, {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok;
  } catch {
    return false;
  }
}
