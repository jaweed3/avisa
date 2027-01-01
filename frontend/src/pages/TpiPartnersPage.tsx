import { RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CreatedInviteCard } from "../components/mitra/CreatedInviteCard";
import { PartnerDirectoryList } from "../components/mitra/PartnerDirectoryList";
import {
  PartnerInviteForm,
  type CreatedPartnerInvite,
} from "../components/mitra/PartnerInviteForm";
import { PartnerInviteList } from "../components/mitra/PartnerInviteList";
import { AlertBanner } from "../components/ui/AlertBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { USE_MOCK } from "../lib/env";
import { api, extractApiError, unwrap } from "../lib/api";
import { listPartnerInvites } from "../lib/invites";
import type { ApiEnvelope, Partner, PartnerInviteRow } from "../types/api";

/**
 * Halaman LPI `/tpi/mitra`: tambah mitra (form singkat) -> backend membuat data mitra
 * + link undangan sekali pakai yang dikirim ke WhatsApp mitra. Mitra klik link itu,
 * login Google, lalu akunnya otomatis tertaut ke data mitra.
 */
export function TpiPartnersPage() {
  const [partners, setPartners] = useState<Partner[]>([]);
  const [invites, setInvites] = useState<PartnerInviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedPartnerInvite | null>(null);

  const load = useCallback(async () => {
    if (USE_MOCK) {
      setPartners([]);
      setInvites([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [partnersRes, inviteRows] = await Promise.all([
        api.get<ApiEnvelope<{ items: Partner[] }>>("/api/partners"),
        listPartnerInvites(),
      ]);
      setPartners(unwrap(partnersRes).items);
      setInvites(inviteRows);
    } catch (error: unknown) {
      setLoadError(extractApiError(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreated = (result: CreatedPartnerInvite) => {
    setCreated(result);
    void load();
  };

  return (
    <div>
      <PageHeader
        title="Mitra & Undangan"
        description="Tambah mitra dengan data singkat, lalu sistem mengirim link undangan sekali pakai ke WhatsApp mitra. Mitra cukup login Google untuk mulai memakai dashboard-nya."
        actions={
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Muat ulang
          </button>
        }
      />

      {loadError && (
        <AlertBanner tone="error" message={loadError} onClose={() => setLoadError(null)} />
      )}
      {USE_MOCK && (
        <AlertBanner
          tone="warning"
          message="Frontend sedang memakai data mock (VITE_USE_MOCK=true); form tambah mitra hanya aktif memakai backend asli."
        />
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          {created && <CreatedInviteCard partner={created.partner} invite={created.invite} />}
          <PartnerInviteForm onCreated={handleCreated} />
        </div>

        <div className="space-y-6 lg:col-span-3">
          <PartnerInviteList invites={invites} loading={loading} />
          <PartnerDirectoryList partners={partners} loading={loading} />
        </div>
      </div>
    </div>
  );
}
