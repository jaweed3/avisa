interface BrandLogoProps {
  variant?: "primary" | "white";
  size?: "sm" | "md" | "lg";
  subtitle?: string;
}

const SIZE_MAP = {
  sm: {
    img: "h-7 w-auto",
    title: "text-sm",
    sub: "text-[10px]",
  },
  md: {
    img: "h-9 w-auto",
    title: "text-lg",
    sub: "text-[10px]",
  },
  lg: {
    img: "h-10 w-auto md:h-11",
    title: "text-2xl",
    sub: "text-[11px]",
  },
} as const;

export function BrandLogo({ variant = "primary", size = "md", subtitle }: BrandLogoProps) {
  const src =
    variant === "white"
      ? "/assets/logos/png/logo-avisa-dark-bg.png"
      : "/assets/logos/png/logo-avisa-primary.png";
  const scale = SIZE_MAP[size];

  return (
    <span className="inline-flex shrink-0 items-center gap-2.5">
      <img
        src={src}
        alt="Logo Avisa"
        className={`${scale.img} shrink-0 object-contain transition-transform group-hover:scale-105`}
      />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-[-0.025em] transition-colors ${scale.title} ${
            variant === "white" ? "text-white" : "text-ocean-600"
          }`}
        >
          AVISA
        </span>
        {subtitle && (
          <span
            className={`mt-0.5 font-bold uppercase tracking-wide transition-colors ${scale.sub} ${
              variant === "white" ? "text-teal-bright" : "text-lagoon-teal"
            }`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
