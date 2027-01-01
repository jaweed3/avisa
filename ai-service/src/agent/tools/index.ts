import type { AnyTool } from "../registry";
import { allocationTools } from "./allocation";
import { confirmTools } from "./confirm";
import { dealsTools } from "./deals";
import { intakeTools } from "./intake";
import { offersTools } from "./offers";
import { partnersTools } from "./partners";
import { reportTools } from "./report";
import { supplyTools } from "./supply";

/** Urutan di sini = urutan yang dilihat LLM, satu domain satu file. */
export const tools: AnyTool[] = [
  ...intakeTools,
  ...supplyTools,
  ...allocationTools,
  ...offersTools,
  ...dealsTools,
  ...partnersTools,
  ...confirmTools,
  ...reportTools,
];
