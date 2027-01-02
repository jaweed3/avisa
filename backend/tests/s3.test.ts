import { afterEach, describe, expect, test } from "bun:test";
import { assertSafeRuntimeConfig, loadEnv } from "../src/config/env";
import {
  buildObjectUrl,
  describeS3Error,
  ensureBucketExists,
  getS3Client,
  isS3Configured,
  pingS3,
  resetS3Client,
  s3Config,
} from "../src/infra/s3";

afterEach(() => {
  resetS3Client();
});

describe("konfigurasi S3 / RustFS", () => {
  test("memuat default path-style lokal dan mendeteksi kelengkapan kredensial", () => {
    const empty = loadEnv({ S3_ACCESS_KEY_ID: "", S3_SECRET_ACCESS_KEY: "" });
    expect(empty.S3_ENDPOINT).toBe("http://127.0.0.1:9000");
    expect(empty.S3_REGION).toBe("us-east-1");
    expect(empty.S3_BUCKET).toBe("avisa");
    expect(empty.S3_VIRTUAL_HOSTED_STYLE).toBe(false);
    expect(isS3Configured(empty)).toBe(false);

    const ready = loadEnv({
      S3_ENDPOINT: "http://127.0.0.1:9000/",
      S3_REGION: "us-east-1",
      S3_BUCKET: "avisa-media",
      S3_ACCESS_KEY_ID: "avisa_dev",
      S3_SECRET_ACCESS_KEY: "avisa_dev",
      S3_PUBLIC_URL: "https://cdn.example.id/",
    });
    expect(isS3Configured(ready)).toBe(true);
    expect(s3Config(ready)).toEqual({
      endpoint: "http://127.0.0.1:9000",
      region: "us-east-1",
      bucket: "avisa-media",
      accessKeyId: "avisa_dev",
      secretAccessKey: "avisa_dev",
      virtualHostedStyle: false,
      publicUrl: "https://cdn.example.id",
    });
    expect(buildObjectUrl("/audio/batch-1.webm", ready)).toBe(
      "https://cdn.example.id/audio/batch-1.webm",
    );
  });

  test("getS3Client menolak saat kredensial kosong dan membentuk client saat lengkap", () => {
    const missing = loadEnv({ S3_ACCESS_KEY_ID: "", S3_SECRET_ACCESS_KEY: "" });
    expect(() => getS3Client(missing)).toThrow(/Kredensial S3 belum lengkap/);

    const ready = loadEnv({
      S3_ENDPOINT: "http://127.0.0.1:9000",
      S3_BUCKET: "avisa",
      S3_ACCESS_KEY_ID: "avisa_dev",
      S3_SECRET_ACCESS_KEY: "avisa_dev",
    });
    const client = getS3Client(ready);
    const presigned = client.presign("audio/test.webm", { expiresIn: 60, method: "GET" });
    expect(presigned).toContain("http://127.0.0.1:9000/avisa/audio/test.webm");
  });

  test("assertSafeRuntimeConfig menolak kredensial dev RustFS di produksi", () => {
    const baseProd = {
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "s".repeat(48),
      DEMO_SEED_AUTH: "0",
      AI_SERVICE_KEY: "k".repeat(40),
      CORS_ORIGINS: "https://avisa.example.id",
      DB_PASSWORD: "rahasia-produksi-kuat",
    };

    const devCreds = loadEnv({
      ...baseProd,
      S3_ACCESS_KEY_ID: "avisa_dev",
      S3_SECRET_ACCESS_KEY: "avisa_dev",
    });
    expect(() => assertSafeRuntimeConfig(devCreds)).toThrow(/Kredensial S3 produksi/);

    const shortSecret = loadEnv({
      ...baseProd,
      S3_ACCESS_KEY_ID: "prod-access",
      S3_SECRET_ACCESS_KEY: "short",
    });
    expect(() => assertSafeRuntimeConfig(shortSecret)).toThrow(/S3_SECRET_ACCESS_KEY/);
  });

  test("pingS3 mengembalikan false saat tidak terkonfigurasi atau tidak terjangkau", async () => {
    const missing = loadEnv({ S3_ACCESS_KEY_ID: "", S3_SECRET_ACCESS_KEY: "" });
    expect(await pingS3(missing)).toBe(false);

    const unreachable = loadEnv({
      S3_ENDPOINT: "http://127.0.0.1:19999",
      S3_BUCKET: "avisa",
      S3_ACCESS_KEY_ID: "avisa_dev",
      S3_SECRET_ACCESS_KEY: "avisa_dev",
    });
    expect(await pingS3(unreachable)).toBe(false);
  });

  test("ensureBucketExists membuat bucket otomatis saat 404 dan describeS3Error jelas", async () => {
    const calls: string[] = [];
    let bucketExists = false;
    const server = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        calls.push(`${req.method} ${url.pathname}`);
        if (req.method === "HEAD") {
          return new Response(null, { status: bucketExists ? 200 : 404 });
        }
        if (req.method === "PUT") {
          bucketExists = true;
          return new Response(null, { status: 200 });
        }
        return new Response("unexpected", { status: 500 });
      },
    });
    try {
      const cfg = loadEnv({
        S3_ENDPOINT: `http://127.0.0.1:${server.port}`,
        S3_BUCKET: "avisa-test",
        S3_ACCESS_KEY_ID: "avisa_dev",
        S3_SECRET_ACCESS_KEY: "avisa_dev",
      });
      await ensureBucketExists(cfg);
      expect(calls).toEqual(["HEAD /avisa-test", "PUT /avisa-test"]);

      calls.length = 0;
      await ensureBucketExists(cfg);
      expect(calls).toEqual(["HEAD /avisa-test"]);

      expect(describeS3Error(new Error("ECONNREFUSED"), cfg)).toContain(
        "docker compose -f docker-compose.dev.yml --env-file backend/.env up -d rustfs",
      );
      expect(describeS3Error(new Error("S3_AUTH_FAILED"), cfg)).toContain("ditolak");
    } finally {
      server.stop(true);
    }
  });
});
