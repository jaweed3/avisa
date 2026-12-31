import type { ToolContext } from "../registry";

/**
 * Opsi request standar dari tool → backend: cookie sesi (kanal web) atau token
 * aktor (kanal chat), plus id run untuk korelasi audit.
 */
export function toolRequestOptions(ctx: ToolContext): {
  cookie?: string;
  actorToken?: string;
  runId: string;
} {
  return {
    ...(ctx.sessionCookie ? { cookie: ctx.sessionCookie } : {}),
    ...(ctx.actorToken ? { actorToken: ctx.actorToken } : {}),
    runId: ctx.runId,
  };
}
