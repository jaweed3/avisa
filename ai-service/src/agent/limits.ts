/** Batas aman agent loop: langkah, tool call, token, dan ukuran output tool. */
export const MAX_AGENT_STEPS = 16;
export const MAX_TOOL_CALLS_PER_RUN = 24;
export const MAX_TOOL_CALLS_PER_STEP = 4;
export const MAX_TOKENS_PER_RUN_DEFAULT = 50_000;
/** Output tool dipotong sebelum masuk konteks LLM supaya konteks & biaya terkendali. */
export const TOOL_OUTPUT_MAX_CHARS = 4_000;
