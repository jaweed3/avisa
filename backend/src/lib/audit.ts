import type { AuditContext } from "../shared/agent";

export interface AuditActor {
  userId?: string;
  role?: string;
}

/**
 * Konteks audit dari request: aktor (session) + id run agent kalau aksi ini
 * dipicu lewat tool agent (header x-agent-run-id dari ai-service).
 * Header itu hanya korelasi audit, bukan autentikasi.
 */
export function auditContext(request: Request, actor?: AuditActor | null): AuditContext {
  const runId = request.headers.get("x-agent-run-id") ?? undefined;
  return {
    ...(actor?.role ? { actorRole: actor.role } : {}),
    ...(actor?.userId ? { actorId: actor.userId } : {}),
    ...(runId ? { runId } : {}),
  };
}
