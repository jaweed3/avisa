import { env, liveEnv, liveEnvFirst, liveEnvNumber } from "../config/env";

export type LlmProvider = "opencode-go" | "nararouter" | "groq" | "openrouter" | "custom";

export interface LlmProviderPreset {
  label: string;
  baseUrl: string;
  defaultModel: string;
  /** Urutan env yang dibaca untuk API key; LLM_API_KEY selalu jadi cadangan terakhir. */
  envKeys: string[];
  /** Model murah/gratis yang dicoba kalau model utama gagal atau kena rate limit. */
  fallbackModels: string[];
}

export const LLM_PRESETS: Record<LlmProvider, LlmProviderPreset> = {
  "opencode-go": {
    label: "OpenCode Go",
    baseUrl: "https://opencode.ai/inference/go/openai/v1",
    defaultModel: "hy4-flash",
    envKeys: ["OPENCODE_GO_API_KEY"],
    fallbackModels: ["glm-5.3-flash", "deepseek-v4.1-flash", "mimo-v2.6-flash"],
  },
  nararouter: {
    label: "NaraRouter",
    baseUrl: "https://router.bynara.id/v1",
    defaultModel: "mistral-medium-free",
    envKeys: ["NARAROUTER_API_KEY"],
    // Model free-tier (tertutup kuota token gratis harian) sebagai cadangan.
    fallbackModels: ["glm-5.3-flash-free", "subq-savant-1.5"],
  },
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-20b",
    envKeys: ["GROQ_API_KEY"],
    fallbackModels: [],
  },
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "google/gemini-2.0-flash-exp:free",
    envKeys: ["OPENROUTER_API_KEY"],
    fallbackModels: [],
  },
  custom: {
    label: "OpenAI-compatible custom",
    baseUrl: "",
    defaultModel: "",
    envKeys: [],
    fallbackModels: [],
  },
};

function parseProvider(raw: string | undefined): LlmProvider {
  const value = (raw ?? "opencode-go").trim().toLowerCase();
  return value in LLM_PRESETS ? (value as LlmProvider) : "custom";
}

export function llmConfig() {
  const provider = parseProvider(liveEnv("LLM_PROVIDER") ?? env.LLM_PROVIDER);
  const preset = LLM_PRESETS[provider];
  const baseUrl = (
    liveEnv("LLM_BASE_URL") ?? (provider === "custom" ? "" : preset.baseUrl)
  ).replace(/\/$/, "");
  const apiKey = liveEnvFirst([...preset.envKeys, "LLM_API_KEY"]);
  const primary = liveEnv("LLM_MODEL") ?? (provider === "custom" ? "" : preset.defaultModel);
  const fallbackRaw = liveEnv("LLM_FALLBACK_MODELS") ?? preset.fallbackModels.join(",");
  const fallbacks = fallbackRaw
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean)
    .filter((model) => model !== primary);
  const models = [primary, ...fallbacks].filter(Boolean);
  return {
    provider,
    label: preset.label,
    baseUrl,
    apiKey,
    model: models[0] ?? "",
    models,
    sttModel: liveEnv("STT_MODEL") ?? env.STT_MODEL,
    /** Batas waktu satu panggilan chat: provider hang tidak boleh menggantung run. */
    timeoutMs: liveEnvNumber("LLM_TIMEOUT_MS", env.LLM_TIMEOUT_MS),
  };
}
