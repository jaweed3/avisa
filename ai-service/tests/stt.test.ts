import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { env } from "../src/config/env";
import {
  createStt,
  FallbackStt,
  GroqStt,
  normalizeTranscript,
  sttProvider,
  sttStatus,
  TinyAsrStt,
} from "../src/llm/stt";

const ENV_KEYS = ["STT_PROVIDER", "TINYASR_MODEL_DIR", "TINYASR_LANG", "STT_MODEL"] as const;
const saved = new Map<string, string | undefined>();

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved.clear();
});

function setEnv(patch: Partial<Record<(typeof ENV_KEYS)[number], string>>): void {
  for (const [key, value] of Object.entries(patch)) {
    if (!saved.has(key)) saved.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describe("normalizeTranscript", () => {
  test("'grade A es' yang lumer jadi 'grade AS' dipisah kembali", () => {
    expect(normalizeTranscript("Tuna 15 kilo Grade AS aman, cumi 20 kilo Grade B.")).toBe(
      "Tuna 15 kilo grade A es aman, cumi 20 kilo Grade B.",
    );
    expect(normalizeTranscript("Kakap 50 kilo grade BS menipis")).toBe(
      "Kakap 50 kilo grade B es menipis",
    );
  });

  test("tanpa kata grade: 'AS aman' jadi 'A es aman', teks lain tidak diubah", () => {
    expect(normalizeTranscript("Tuna 15 kg AS aman")).toBe("Tuna 15 kg A es aman");
    expect(normalizeTranscript("Tongkol 120 kilo Grade A, es masih aman.")).toBe(
      "Tongkol 120 kilo Grade A, es masih aman.",
    );
    expect(normalizeTranscript("  halo   dunia  ")).toBe("halo dunia");
  });
});

describe("pemilihan provider STT", () => {
  test("STT_PROVIDER=groq memilih GroqStt dan melaporkan model env", () => {
    setEnv({ STT_PROVIDER: "groq", STT_MODEL: "whisper-large-v3-turbo" });
    expect(sttProvider()).toBe("groq");
    expect(createStt()).toBeInstanceOf(GroqStt);
    expect(sttStatus()).toEqual({ provider: "groq", model: "whisper-large-v3-turbo" });
  });

  test("STT_PROVIDER=tinyasr memilih TinyASR berbalut fallback (singleton) dan melaporkan bahasa", () => {
    setEnv({ STT_PROVIDER: "tinyasr", TINYASR_LANG: "id" });
    expect(sttProvider()).toBe("tinyasr");
    const first = createStt();
    expect(first).toBeInstanceOf(FallbackStt);
    expect(createStt()).toBe(first);
    expect(sttStatus()).toEqual({ provider: "tinyasr", model: "tinyasr-id" });
  });
});

describe("kegagalan provider memberi error domain jelas", () => {
  test("Groq tanpa kunci → STT_UPSTREAM_ERROR, bukan crash", async () => {
    await expect(
      new GroqStt().transcribe(new Blob([new Uint8Array([1])]), "a.ogg"),
    ).rejects.toThrow(/STT belum aktif/);
  });

  test("TinyASR tanpa folder model → petunjuk fetch:tinyasr", async () => {
    setEnv({ TINYASR_MODEL_DIR: "/tmp/avisa-tinyasr-tidak-ada-xyz" });
    await expect(
      new TinyAsrStt().transcribe(new Blob([new Uint8Array([1])]), "a.ogg"),
    ).rejects.toThrow(/fetch:tinyasr/);
  });
});

const modelDir = join(import.meta.dir, "..", "models", "tinyasr");
const hasModel = await Bun.file(join(modelDir, "id-ms.tzf")).exists();
const hasFfmpeg = Boolean(Bun.which("ffmpeg"));

describe.skipIf(!hasModel || !hasFfmpeg)("TinyASR lokal (butuh model + ffmpeg)", () => {
  test("transkripsi audio senyap lewat WASM in-process tidak melempar error", async () => {
    setEnv({ TINYASR_MODEL_DIR: modelDir, TINYASR_LANG: "id" });
    const proc = Bun.spawnSync([
      "ffmpeg",
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=16000:cl=mono",
      "-t",
      "0.6",
      "-f",
      "wav",
      "pipe:1",
    ]);
    const audio = new Blob([proc.stdout], { type: "audio/wav" });
    const text = await new TinyAsrStt().transcribe(audio, "silence.wav");
    expect(typeof text).toBe("string");
    void env;
  });
});

describe("FallbackStt", () => {
  const audio = new Blob(["x"]);
  const ok = (text: string) => ({ transcribe: async () => text });
  const boom = {
    transcribe: async () => {
      throw new Error("model hilang");
    },
  };

  test("utama sukses, fallback tidak dipakai", async () => {
    expect(await new FallbackStt(ok("halo"), boom).transcribe(audio, "a.ogg")).toBe("halo");
  });

  test("utama gagal, fallback mengambil alih", async () => {
    expect(await new FallbackStt(boom, ok("dari groq")).transcribe(audio, "a.ogg")).toBe(
      "dari groq",
    );
  });

  test("utama kosong, fallback mengambil alih", async () => {
    expect(await new FallbackStt(ok("  "), ok("isi")).transcribe(audio, "a.ogg")).toBe("isi");
  });

  test("tanpa fallback, kegagalan utama diteruskan", async () => {
    await expect(new FallbackStt(boom, null).transcribe(audio, "a.ogg")).rejects.toThrow(
      "model hilang",
    );
  });
});
