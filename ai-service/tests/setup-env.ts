/**
 * Preload test ai-service: buang kredensial asli dari .env lokal supaya test
 * selalu menguji jalur deterministik/fallback, bukan memanggil provider sungguhan.
 */
for (const key of [
  "LLM_API_KEY",
  "OPENCODE_GO_API_KEY",
  "NARAROUTER_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "STT_API_KEY",
]) {
  delete process.env[key];
}
process.env.LLM_PROVIDER = "opencode-go";
process.env.STT_PROVIDER = "groq";
delete process.env.LLM_BASE_URL;
delete process.env.LLM_MODEL;
delete process.env.LLM_FALLBACK_MODELS;
