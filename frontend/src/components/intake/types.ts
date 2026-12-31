import type { BatchInput } from "../../types/api";

export interface PromptChip {
  id: string;
  label: string;
  prompt: string;
  hint: string;
  icon: "fish" | "flame" | "anchor" | "sparkles";
}

export const PROMPT_CHIPS: PromptChip[] = [
  {
    id: "multi-batch",
    label: "Tongkol & cakalang pagi",
    prompt: "tongkol 120 kilo grade A es aman, cakalang 45 kilo grade B es menipis",
    hint: "2 batch sekaligus",
    icon: "fish",
  },
  {
    id: "urgent-ice",
    label: "Kakap es habis + harga",
    prompt: "kakap 30 kg grade A es habis harga 31rb, layang 50 kg grade B es menipis",
    hint: "Prioritas kesegaran",
    icon: "flame",
  },
  {
    id: "single-fresh",
    label: "Kembung baru mendarat",
    prompt: "kembung 60 kg grade B es aman harga 12rb",
    hint: "Siap ke pengolah",
    icon: "anchor",
  },
  {
    id: "high-grade",
    label: "Tenggiri kualitas resto",
    prompt: "tenggiri 35 kg grade A es aman harga 45rb",
    hint: "Dengan harga minta",
    icon: "sparkles",
  },
];

export interface UserChatMessage {
  id: string;
  role: "user";
  text: string;
  audioFileName?: string;
  timestamp: string;
}

export interface SavedIntakeBatch {
  id: string;
  species: string;
  kg: number;
  grade: BatchInput["grade"];
  created_at: string;
  deleted?: boolean;
}

export interface AssistantDraftMessage {
  id: string;
  role: "assistant";
  kind: "draft" | "saved";
  text: string;
  source: "llm" | "fallback";
  warnings: string[];
  batches: BatchInput[];
  savedCount?: number;
  savedKg?: number;
  savedBatches?: SavedIntakeBatch[];
  timestamp: string;
}

export interface AssistantNoticeMessage {
  id: string;
  role: "assistant";
  kind: "saved-followup" | "error";
  text: string;
  savedCount?: number;
  savedKg?: number;
  retryText?: string;
  timestamp: string;
}

export type IntakeChatMessage = UserChatMessage | AssistantDraftMessage | AssistantNoticeMessage;

export function formatTimeWib(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function createMessageId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
