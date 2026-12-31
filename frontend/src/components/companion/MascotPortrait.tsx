import { POSE_META, type MascotPose } from "./mascotPoses";

interface MascotPortraitProps {
  pose: MascotPose;
  size?: "sm" | "md" | "lg" | "xl" | "custom";
  className?: string;
}

const SIZE_MAP = {
  sm: "h-10 w-10",
  md: "h-12 w-12",
  lg: "h-16 w-16",
  xl: "h-24 w-24",
  custom: "",
} as const;

export function MascotPortrait({ pose, size = "md", className = "" }: MascotPortraitProps) {
  const meta = POSE_META[pose];
  return (
    <img
      key={pose}
      src={`/assets/mascot/avisa-mascot-${pose}.webp`}
      alt={meta.alt}
      draggable={false}
      className={`avisa-pose-swap pointer-events-none select-none object-contain ${SIZE_MAP[size]} ${className}`}
    />
  );
}
