import type { AnyTool } from "../registry";
import { allocationTools } from "./allocation";
import { dealsTools } from "./deals";
import { intakeTools } from "./intake";
import { offersTools } from "./offers";
import { reportTools } from "./report";

/** Urutan di sini = urutan yang dilihat LLM, satu domain satu file. */
export const tools: AnyTool[] = [
  ...intakeTools,
  ...allocationTools,
  ...offersTools,
  ...dealsTools,
  ...reportTools,
];
