export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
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
export interface LlmReply {
  text: string;
  toolCalls: LlmToolCall[];
}
export interface LlmClient {
  chat(messages: LlmMessage[], tools: LlmToolSchema[]): Promise<LlmReply>;
}

export function llmConfig() {
  return {
    baseUrl: (process.env.LLM_BASE_URL ?? "https://api.groq.com/openai/v1").replace(/\/$/, ""),
    apiKey: process.env.LLM_API_KEY ?? "",
    model: process.env.LLM_MODEL ?? "openai/gpt-oss-20b",
    sttModel: process.env.STT_MODEL ?? "whisper-large-v3-turbo",
  };
}

export function hasLlmKey(): boolean {
  return llmConfig().apiKey.length > 0;
}

/** Adapter OpenAI-compatible (Groq default). Provider ganti lewat env, code tidak berubah. */
export class OpenAiCompatibleClient implements LlmClient {
  async chat(messages: LlmMessage[], tools: LlmToolSchema[]): Promise<LlmReply> {
    const cfg = llmConfig();
    if (!cfg.apiKey) throw new Error("LLM_API_KEY kosong, pakai fallback deterministik.");
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
        // Groq menolak request tanpa User-Agent browser-like dengan 403.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: messages.map((m) =>
          m.role === "tool"
            ? { role: "tool", tool_call_id: m.toolCallId, content: m.content }
            : { role: m.role, content: m.content },
        ),
        tools: tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.parameters },
        })),
        tool_choice: "auto",
        temperature: 0.2,
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    return {
      text: msg?.content ?? "",
      toolCalls: (msg?.tool_calls ?? []).map((c) => ({
        id: c.id,
        name: c.function.name,
        arguments: JSON.parse(c.function.arguments || "{}") as Record<string, unknown>,
      })),
    };
  }
}

/** Fake LLM deterministik buat test dan demo tanpa key. Handler menentukan tool call berikutnya. */
export class FakeLlmClient implements LlmClient {
  constructor(private handler: (messages: LlmMessage[], step: number) => LlmReply) {}
  private step = 0;
  async chat(messages: LlmMessage[]): Promise<LlmReply> {
    return this.handler(messages, this.step++);
  }
}
