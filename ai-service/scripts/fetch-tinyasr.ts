/**
 * Unduh aset STT TinyASR (WASM + model INT4 Indonesia/Melayu + VAD + tinypar)
 * ke `ai-service/models/tinyasr/` dengan SHA-256 dipin — model tidak masuk git.
 *
 * Pakai: bun run fetch:tinyasr [--force] [--dir <folder>]
 * Sumber resmi: github.com/dkaraush/tinyasr + huggingface.co/TelegramMessenger/TinyASR.
 */
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

interface SttAsset {
  readonly name: string;
  readonly url: string;
  /** Konten diunduh gzip lalu didekompresi; checksum dihitung atas file hasil dekompresi. */
  readonly gzip: boolean;
  readonly sha256: string;
  readonly bytes: number;
  readonly note: string;
}

const HF = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models";
const GITHUB_RAW = "https://raw.githubusercontent.com/dkaraush/tinyasr/main";

const ASSETS: readonly SttAsset[] = [
  {
    name: "tinyasr.wasm",
    url: `${GITHUB_RAW}/web/tinyasr.wasm`,
    gzip: false,
    sha256: "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7",
    bytes: 885_977,
    note: "WASM single-thread (SIMD128)",
  },
  {
    name: "id-ms.tzf",
    url: `${HF}/id-ms.tzf.gz`,
    gzip: true,
    sha256: "6cf71c6dff66da4e56b82cba4aa1b2042674cd3da3ba599e84e9fdf9b3533b3b",
    bytes: 37_020_915,
    note: "model INT4 Zipformer Indonesia+Melayu",
  },
  {
    name: "silero_vad.onnx",
    url: `${HF}/silero_vad.onnx.gz`,
    gzip: true,
    sha256: "f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31",
    bytes: 2_204_103,
    note: "Silero VAD v5",
  },
  {
    name: "tinypar.tpar",
    url: `${HF}/tinypar.tpar.gz`,
    gzip: true,
    sha256: "0a1d94dd4580a67ba3a38946ff66681e2640bf02e411604410a12b6103896ac9",
    bytes: 809_036,
    note: "pemecah paragraf teks panjang",
  },
];

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

const force = process.argv.includes("--force");
const dir = resolve(argValue("--dir") ?? join(import.meta.dir, "..", "models", "tinyasr"));

async function isCurrent(path: string, expected: SttAsset): Promise<boolean> {
  const file = Bun.file(path);
  if (!(await file.exists())) return false;
  if (file.size !== expected.bytes) return false;
  return sha256(new Uint8Array(await file.arrayBuffer())) === expected.sha256;
}

async function download(asset: SttAsset, target: string): Promise<void> {
  console.log(
    `[fetch:tinyasr] unduh ${asset.name} (${(asset.bytes / 1024 / 1024).toFixed(1)} MB) …`,
  );
  const res = await fetch(asset.url, { redirect: "follow", signal: AbortSignal.timeout(300_000) });
  if (!res.ok) throw new Error(`${asset.name}: HTTP ${res.status} dari ${asset.url}`);
  const raw = new Uint8Array(await res.arrayBuffer());
  const bytes = asset.gzip ? Bun.gunzipSync(raw) : raw;
  const digest = sha256(bytes);
  if (digest !== asset.sha256) {
    throw new Error(
      `${asset.name}: SHA-256 tidak cocok (dapat ${digest}, harus ${asset.sha256}). Dibatalkan.`,
    );
  }
  await Bun.write(target, bytes);
  console.log(`[fetch:tinyasr] ${asset.name} tersimpan (sha256 ok) — ${asset.note}`);
}

await mkdir(dir, { recursive: true });
console.log(`[fetch:tinyasr] folder aset: ${dir}`);
for (const asset of ASSETS) {
  const target = join(dir, asset.name);
  if (!force && (await isCurrent(target, asset))) {
    console.log(`[fetch:tinyasr] ${asset.name} sudah ada & SHA-256 cocok, dilewati`);
    continue;
  }
  await download(asset, target);
}
console.log(
  "[fetch:tinyasr] selesai. Set AI_SERVICE_KEY/ffmpeg siap; STT lokal aktif (STT_PROVIDER=tinyasr).",
);
