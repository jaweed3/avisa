import type { RegisteredTool } from "../registry";
import { allocationTools } from "./allocation";
import { batchTools } from "./batch";
import { confirmTools } from "./confirm";
import { dealsTools } from "./deals";
import { decisionsTools } from "./decisions";
import { intakeTools } from "./intake";
import { offersTools } from "./offers";
import { partnersTools } from "./partners";
import { reportTools } from "./report";
import { requestTools } from "./request";
import { supplyTools } from "./supply";

/** Urutan di sini = urutan yang dilihat LLM, satu domain satu file. */
export const tools: RegisteredTool[] = [
  ...intakeTools,
  ...supplyTools,
  ...batchTools,
  ...allocationTools,
  ...offersTools,
  ...requestTools,
  ...decisionsTools,
  ...dealsTools,
  ...partnersTools,
  ...confirmTools,
  ...reportTools,
];
