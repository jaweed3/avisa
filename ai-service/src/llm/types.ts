export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  /** Terisi kalau argumen dari provider bukan JSON valid (mis. terpotong batas token). */
  argumentsError?: string;
}
export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: LlmToolCall[];
}
export interface LlmToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}
export interface LlmReply {
  text: string;
  /** Reasoning asli provider kalau ada, kosong kalau tidak dikembalikan. */
  thinking?: string;
  toolCalls: LlmToolCall[];
  /** Pemakaian token dari provider, untuk budget per run. */
  usage?: LlmUsage;
}
export interface LlmClient {
  chat(
    messages: LlmMessage[],
    tools: LlmToolSchema[],
    options?: { toolChoice?: "auto" | "required" | "none"; maxTokens?: number },
  ): Promise<LlmReply>;
}
