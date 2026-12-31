export type AssistantPose = "greeting" | "listening" | "loading" | "fallback" | "done" | "error";

const POSE_ALT: Record<AssistantPose, string> = {
  greeting: "Maskot Avisa menyapa",
  listening: "Maskot Avisa mendengarkan rekaman suara",
  loading: "Maskot Avisa sedang memproses",
  fallback: "Maskot Avisa mode fallback deterministik",
  done: "Maskot Avisa selesai menyimpan batch",
  error: "Maskot Avisa menampilkan peringatan error",
};

interface AssistantAvatarProps {
  pose?: AssistantPose;
  size?: "sm" | "md" | "lg";
}

const SIZE_CLASS = {
  sm: "h-9 w-9",
  md: "h-10 w-10",
  lg: "h-24 w-24",
} as const;

/**
 * Avatar maskot khusus Asisten Pencatatan Avisa (/tpi/intake).
 * Logo utama aplikasi, sidebar, topbar, dan favicon tetap memakai mark ombak <BrandLogo />.
 */
export function AssistantAvatar({ pose = "greeting", size = "sm" }: AssistantAvatarProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-ocean-100 bg-gradient-to-br from-ocean-50 via-white to-ocean-50/70 shadow-xs ${SIZE_CLASS[size]}`}
    >
      <img
        src={`/assets/mascot/avisa-mascot-${pose}.webp`}
        alt={POSE_ALT[pose]}
        className="h-full w-full object-contain p-0.5"
      />
    </span>
  );
}
