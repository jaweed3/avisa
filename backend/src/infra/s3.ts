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
  const size = await file.write(body, contentType ? { type: contentType } : undefined);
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
