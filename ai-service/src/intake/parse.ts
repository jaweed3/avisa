import { UpstreamError } from "../shared/errors";
import { batchInputSchema, type BatchInput } from "../shared/schemas";

export interface ParseResult {
  batches: BatchInput[];
  warnings: string[];
  source: "llm" | "fallback";
}

const SPECIES = [
  "tongkol",
  "cakalang",
  "tuna",
  "kembung",
  "layang",
  "lemuru",
  "bandeng",
  "kakap",
  "kerapu",
  "udang",
  "cumi",
  "sarden",
  "selar",
  "bawal",
  "gurame",
];

/** Fallback deterministik kalau LLM mati: pola "<jenis> <angka> kilo grade <A|B>". */
export function parseIntakeFallback(text: string): ParseResult {
  const lower = text.toLowerCase();
  const ice = lower.includes("es habis")
    ? "habis"
    : lower.includes("es menipis") || lower.includes("agak memar")
      ? "menipis"
      : "aman";
  const batches: BatchInput[] = [];
  const warnings: string[] = [];
  const pattern = new RegExp(
    `(${SPECIES.join("|")})\\s+(\\d+(?:[.,]\\d+)?)\\s*(?:kg|kilo)?(?:\\s*grade\\s*([ab]))?`,
    "g",
  );
  for (const match of lower.matchAll(pattern)) {
    const species = match[1] ?? "";
    const kg = Number((match[2] ?? "0").replace(",", "."));
    const grade = (match[3] ?? "a").toUpperCase() === "B" ? "B" : "A";
    if (!match[3])
      warnings.push(`Grade ${species} tidak disebut, dianggap A, koreksi kalau salah.`);
    batches.push({ species, kg, grade, ice });
  }
  if (batches.length === 0) {
    warnings.push("Tidak ada batch terbaca. Format contoh: tongkol 120 kilo grade A.");
  }
  return { batches, warnings, source: "fallback" };
}

export function parseLlmBatches(raw: unknown): BatchInput[] {
  const parsed = batchInputSchema.array().safeParse(raw);
  if (!parsed.success) {
    throw new UpstreamError("Output LLM tidak sesuai schema batch.", "LLM_UPSTREAM_ERROR");
  }
  return parsed.data;
}
