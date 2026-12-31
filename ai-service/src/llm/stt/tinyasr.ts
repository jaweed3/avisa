import { isAbsolute, join, resolve } from "node:path";
import { env, liveEnv, liveEnvNumber } from "../../config/env";
import { UpstreamError } from "../../shared/errors";
import { AVISA_STT_BIAS_SCORE, avisaSttContext } from "./glossary";
import { normalizeTranscript } from "./normalize";
import type { SttPort } from "./ports";

/** Sampel PCM per dorongan ke TinyASR (kelipatan aman untuk sliding window pustaka). */
const CHUNK_SAMPLES = 80_000;
/** Folder model default relatif terhadap ai-service/models/tinyasr. */
const DEFAULT_MODEL_DIR = join(import.meta.dir, "../../../models/tinyasr");
const FETCH_HINT = "Jalankan `bun run fetch:tinyasr` di ai-service untuk mengunduh model.";

interface TinyAsrExports {
  memory: WebAssembly.Memory;
  tinyasr_alloc: (n: number) => number;
  tinyasr_dealloc: (ptr: number, n: number) => void;
  tinyasr_load: (
    asr: number,
    asrLen: number,
    vad: number,
    vadLen: number,
    err: number,
    errLen: number,
  ) => number;
  tinyasr_set_para: (
    model: number,
    para: number,
    paraLen: number,
    err: number,
    errLen: number,
  ) => number;
  tinyasr_lang_count: (model: number) => number;
  tinyasr_lang: (model: number, index: number) => number;
  tinyasr_file_new: (
    model: number,
    lang: number,
    beam: number,
    err: number,
    errLen: number,
  ) => number;
  tinyasr_file_set_context: (
    file: number,
    title: number,
    description: number,
    caption: number,
    score: number,
  ) => void;
  tinyasr_file_push: (file: number, pcm: number, count: number) => void;
  tinyasr_file_finish: (file: number) => void;
  tinyasr_file_next: (file: number) => number;
  tinyasr_file_free: (file: number) => void;
}

/** Helper memori WASM: baca C-string, tulis buffer/teks ke heap TinyASR. */
interface Heap {
  mem: () => Uint8Array;
  str: (ptr: number) => string | null;
  put: (bytes: Uint8Array) => [number, number];
  putText: (text: string) => [number, number];
  free: (chunk: [number, number]) => void;
}

interface Engine {
  lang: string;
  ex: TinyAsrExports;
  heap: Heap;
  model: number;
  langs: string[];
}

function sttError(message: string): UpstreamError {
  return new UpstreamError(message, "STT_UPSTREAM_ERROR");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createHeap(ex: TinyAsrExports): Heap {
  const mem = () => new Uint8Array(ex.memory.buffer);
  const str = (ptr: number): string | null => {
    if (!ptr) return null;
    const m = mem();
    let end = ptr;
    while (m[end]) end++;
    return new TextDecoder().decode(m.slice(ptr, end));
  };
  const put = (bytes: Uint8Array): [number, number] => {
    const ptr = ex.tinyasr_alloc(bytes.length);
    mem().set(bytes, ptr);
    return [ptr, bytes.length];
  };
  const encoder = new TextEncoder();
  return {
    mem,
    str,
    put,
    putText: (text) => put(encoder.encode(text)),
    free: ([ptr, len]) => ex.tinyasr_dealloc(ptr, len),
  };
}

function modelDir(): string {
  const raw = liveEnv("TINYASR_MODEL_DIR") ?? env.TINYASR_MODEL_DIR;
  if (!raw) return DEFAULT_MODEL_DIR;
  return isAbsolute(raw) ? raw : resolve(process.cwd(), raw);
}

function activeLang(): string {
  return liveEnv("TINYASR_LANG") ?? env.TINYASR_LANG;
}

/** Nama file model per bahasa: default pack gabungan id-ms (`id-ms.tzf`). */
function modelFileName(lang: string): string {
  const override = liveEnv("TINYASR_MODEL_FILE") ?? env.TINYASR_MODEL_FILE;
  if (override) return override;
  const code = lang.toLowerCase();
  return code === "id" || code === "ms" ? "id-ms.tzf" : `${code}.tzf`;
}

async function readModelFile(path: string, label: string): Promise<Uint8Array> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw sttError(`Model TinyASR (${label}) tidak ditemukan di ${path}. ${FETCH_HINT}`);
  }
  return new Uint8Array(await file.arrayBuffer());
}

/** Muat WASM + model + VAD (dan tinypar bila ada), sekali per (dir, bahasa). */
async function loadEngine(dir: string, lang: string): Promise<Engine> {
  const modelFile = modelFileName(lang);
  const [wasmBytes, modelBytes, vadBytes] = await Promise.all([
    readModelFile(join(dir, "tinyasr.wasm"), "tinyasr.wasm"),
    readModelFile(join(dir, modelFile), modelFile),
    readModelFile(join(dir, "silero_vad.onnx"), "silero_vad.onnx"),
  ]);
  let ex: TinyAsrExports;
  try {
    const module = new WebAssembly.Module(new Uint8Array(wasmBytes).buffer as ArrayBuffer);
    ex = new WebAssembly.Instance(module, {
      env: { now: () => performance.now() / 1000 },
    }).exports as unknown as TinyAsrExports;
  } catch (error) {
    throw sttError(`WebAssembly TinyASR gagal dimuat: ${errorMessage(error)}`);
  }
  const heap = createHeap(ex);
  const asr = heap.put(modelBytes);
  const vad = heap.put(vadBytes);
  const err = ex.tinyasr_alloc(256);
  const model = ex.tinyasr_load(asr[0], asr[1], vad[0], vad[1], err, 256);
  const errText = heap.str(err);
  ex.tinyasr_dealloc(err, 256);
  heap.free(asr);
  heap.free(vad);
  if (!model) {
    throw sttError(`Model TinyASR gagal dimuat: ${errText ?? "tidak diketahui"}. ${FETCH_HINT}`);
  }

  // tinypar opsional: paragraf otomatis untuk teks panjang.
  const paraFile = Bun.file(join(dir, "tinypar.tpar"));
  if (await paraFile.exists()) {
    const para = heap.put(new Uint8Array(await paraFile.arrayBuffer()));
    const paraErr = ex.tinyasr_alloc(256);
    ex.tinyasr_set_para(model, para[0], para[1], paraErr, 256);
    ex.tinyasr_dealloc(paraErr, 256);
    heap.free(para);
  }

  const langs: string[] = [];
  for (let i = 0; i < ex.tinyasr_lang_count(model); i++) {
    langs.push(heap.str(ex.tinyasr_lang(model, i)) ?? "");
  }
  if (!langs.includes(lang)) {
    throw sttError(
      `Model TinyASR tidak menyediakan bahasa "${lang}" (tersedia: ${langs.join(", ")}).`,
    );
  }
  return { lang, ex, heap, model, langs };
}

/** Decode audio apa pun (ogg/opus WA, mp3, wav, webm) jadi PCM 16 kHz mono f32 via ffmpeg. */
export async function decodeToPcm16k(audio: Blob): Promise<Float32Array> {
  const proc = (() => {
    try {
      return Bun.spawn(
        [
          "ffmpeg",
          "-v",
          "error",
          "-i",
          "pipe:0",
          "-ar",
          "16000",
          "-ac",
          "1",
          "-f",
          "f32le",
          "pipe:1",
        ],
        { stdin: audio, stdout: "pipe", stderr: "pipe" },
      );
    } catch {
      throw sttError("ffmpeg tidak ditemukan; pasang ffmpeg untuk decode audio STT lokal.");
    }
  })();
  const [output, errText, code] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) {
    throw sttError(`Decode audio gagal (ffmpeg exit ${code}): ${errText.trim().slice(0, 200)}`);
  }
  return new Float32Array(output, 0, Math.floor(output.byteLength / 4));
}

function transcribePcm(engine: Engine, pcm: Float32Array): string {
  const { ex, heap } = engine;
  const beam = Math.floor(liveEnvNumber("TINYASR_BEAM", env.TINYASR_BEAM));
  const lang = heap.putText(`${engine.lang}\0`);
  const err = ex.tinyasr_alloc(512);
  heap.mem()[err] = 0;
  const file = ex.tinyasr_file_new(engine.model, lang[0], beam, err, 512);
  const errText = heap.str(err);
  ex.tinyasr_dealloc(err, 512);
  heap.free(lang);
  if (!file) throw sttError(`TinyASR gagal memulai transkripsi: ${errText ?? "tidak diketahui"}`);
  try {
    // Context biasing: glossary istilah TPI supaya "grade A"/"es aman"/nama ikan tidak lumer.
    const ctx = avisaSttContext(liveEnv("TINYASR_CONTEXT"));
    const title = heap.putText(`${ctx.title}\0`);
    const description = heap.putText(`${ctx.description}\0`);
    const caption = heap.putText(`${ctx.caption}\0`);
    ex.tinyasr_file_set_context(file, title[0], description[0], caption[0], AVISA_STT_BIAS_SCORE);
    heap.free(title);
    heap.free(description);
    heap.free(caption);

    const parts: string[] = [];
    const drain = () => {
      for (let ptr = ex.tinyasr_file_next(file); ptr; ptr = ex.tinyasr_file_next(file)) {
        const raw = heap.str(ptr);
        if (!raw) continue;
        try {
          const words = JSON.parse(raw) as Array<{ text?: string }>;
          for (const word of words) if (word.text) parts.push(word.text);
        } catch {
          // potongan bukan JSON: abaikan, jangan jatuhkan transkripsi
        }
      }
    };
    for (let offset = 0; offset < pcm.length; offset += CHUNK_SAMPLES) {
      const chunk = pcm.subarray(offset, Math.min(offset + CHUNK_SAMPLES, pcm.length));
      const ptr = ex.tinyasr_alloc(chunk.length * 4);
      new Float32Array(ex.memory.buffer, ptr, chunk.length).set(chunk);
      ex.tinyasr_file_push(file, ptr, chunk.length);
      ex.tinyasr_dealloc(ptr, chunk.length * 4);
      drain();
    }
    ex.tinyasr_file_finish(file);
    drain();
    return normalizeTranscript(parts.join(" "));
  } finally {
    ex.tinyasr_file_free(file);
  }
}

/**
 * STT lokal TinyASR (in-process WASM, tanpa server/Rust): model INT4 zipformer
 * 31 MB untuk bahasa Indonesia+Melayu, ~16–22× realtime, audio tidak keluar server.
 */
export class TinyAsrStt implements SttPort {
  private enginePromise: Promise<Engine> | null = null;
  private engineKey = "";
  private queue: Promise<unknown> = Promise.resolve();

  private engine(): Promise<Engine> {
    const dir = modelDir();
    const lang = activeLang();
    const key = `${dir}|${lang}`;
    if (!this.enginePromise || this.engineKey !== key) {
      this.engineKey = key;
      this.enginePromise = loadEngine(dir, lang).catch((error) => {
        this.enginePromise = null;
        throw error;
      });
    }
    return this.enginePromise;
  }

  transcribe(audio: Blob, filename: string): Promise<string> {
    // Satu instance WASM punya allocator & model global: serialkan pemanggilan.
    const task = this.queue.then(async () => {
      const engine = await this.engine();
      const pcm = await decodeToPcm16k(audio);
      if (pcm.length === 0) return "";
      try {
        return transcribePcm(engine, pcm);
      } catch (error) {
        if (error instanceof UpstreamError) throw error;
        throw sttError(`Transkripsi ${filename || "audio"} gagal: ${errorMessage(error)}`);
      }
    });
    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }
}
