export function formatRupiah(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatKg(value: number): string {
  return `${Number(value.toFixed(1)).toLocaleString("id-ID")} kg`;
}

export function formatDateTimeWib(iso: string): string {
  return new Date(iso).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatCountdown(deadlineIso: string, nowMs: number): string {
  const diffSec = Math.floor((new Date(deadlineIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return "Kedaluwarsa";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function shortCode(id: string): string {
  return `#${id.slice(0, 6)}`;
}

export function dealTicketCode(deal: { id: string; ticket_code?: string | null }): string {
  if (deal.ticket_code) return deal.ticket_code;
  const raw =
    deal.id
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 4)
      .toUpperCase() || "0000";
  return `AVS-${raw}`;
}
