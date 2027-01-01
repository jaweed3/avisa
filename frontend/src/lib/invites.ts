import { api, unwrap } from "./api";
import type {
  AcceptInviteResult,
  ApiEnvelope,
  CreatePartnerInviteInput,
  Partner,
  PartnerInvite,
  PartnerInviteRow,
  PartnerInviteSummary,
} from "../types/api";

/** Data undangan publik untuk halaman `/invite/:token` (tanpa sesi). */
export async function fetchPublicInvite(token: string): Promise<PartnerInviteSummary> {
  const res = await api.get<ApiEnvelope<PartnerInviteSummary>>(
    `/api/invites/${encodeURIComponent(token)}`,
  );
  return unwrap(res);
}

/** Pakai token undangan sekali pakai untuk menautkan akun login ke data mitra. */
export async function acceptInvite(token: string): Promise<AcceptInviteResult> {
  const res = await api.post<ApiEnvelope<AcceptInviteResult>>(
    `/api/invites/${encodeURIComponent(token)}/accept`,
    {},
  );
  return unwrap(res);
}

/** LPI tambah mitra + terbitkan link undangan (backend juga mengirim link ke WA mitra). */
export async function createPartnerInvite(
  input: CreatePartnerInviteInput,
): Promise<{ partner: Partner; invite: PartnerInvite }> {
  const res = await api.post<ApiEnvelope<{ partner: Partner; invite: PartnerInvite }>>(
    "/api/partners/invites",
    input,
  );
  return unwrap(res);
}

/** Daftar undangan mitra untuk halaman LPI. */
export async function listPartnerInvites(): Promise<PartnerInviteRow[]> {
  const res = await api.get<ApiEnvelope<{ items: PartnerInviteRow[] }>>("/api/partners/invites");
  return unwrap(res).items;
}
