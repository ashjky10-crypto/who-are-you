import type { ReactNode } from "react";

type FrameTone = "neutral" | "red" | "purple" | "amber" | "emerald" | "dual";

interface TacticalFrameProps {
  tone?: FrameTone;
  /** Optional notched label sitting directly on the top border (like SLOT 1 / SLOT 2) */
  topLabel?: string;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
  style?: React.CSSProperties;
}

const TONE_MAP: Record<
  FrameTone,
  {
    outerBg: string;
    borderGrad: string;
    glow: string;
    labelColor: string;
  }
> = {
  neutral: {
    outerBg: "linear-gradient(160deg, #1b1d26 0%, #0f1016 100%)",
    borderGrad: "linear-gradient(145deg, rgba(228,228,231,0.45), rgba(82,82,91,0.38))",
    glow: "0 12px 28px rgba(0,0,0,0.65)",
    labelColor: "text-zinc-300",
  },
  red: {
    outerBg: "linear-gradient(160deg, #271017 0%, #11090c 100%)",
    borderGrad: "linear-gradient(145deg, rgba(248,113,113,0.92), rgba(153,27,27,0.72))",
    glow: "0 0 24px rgba(239,68,68,0.34), 0 10px 26px rgba(0,0,0,0.65)",
    labelColor: "text-red-200",
  },
  purple: {
    outerBg: "linear-gradient(160deg, #1f1230 0%, #0e0a16 100%)",
    borderGrad: "linear-gradient(145deg, rgba(192,132,252,0.92), rgba(107,33,168,0.75))",
    glow: "0 0 24px rgba(168,85,247,0.34), 0 10px 26px rgba(0,0,0,0.65)",
    labelColor: "text-purple-200",
  },
  amber: {
    outerBg: "linear-gradient(160deg, #261d09 0%, #110e07 100%)",
    borderGrad: "linear-gradient(145deg, rgba(253,224,71,0.95), rgba(217,119,6,0.72))",
    glow: "0 0 22px rgba(250,204,21,0.30), 0 10px 24px rgba(0,0,0,0.65)",
    labelColor: "text-amber-300",
  },
  emerald: {
    outerBg: "linear-gradient(160deg, #0d261d 0%, #08120e 100%)",
    borderGrad: "linear-gradient(145deg, rgba(52,211,153,0.92), rgba(5,150,105,0.72))",
    glow: "0 0 24px rgba(16,185,129,0.34), 0 10px 24px rgba(0,0,0,0.65)",
    labelColor: "text-emerald-200",
  },
  dual: {
    outerBg:
      "linear-gradient(90deg, rgba(66,14,28,0.94) 0%, rgba(29,14,48,0.96) 50%, rgba(26,22,68,0.94) 100%)",
    borderGrad:
      "linear-gradient(90deg, rgba(244,63,94,0.92) 0%, rgba(192,132,252,0.95) 50%, rgba(129,140,248,0.92) 100%)",
    glow: "0 0 26px rgba(192,132,252,0.30), 0 0 18px rgba(244,63,94,0.22), 0 10px 26px rgba(0,0,0,0.7)",
    labelColor: "text-zinc-200",
  },
};

const CHAMFER_CLIP =
  "polygon(11px 0%, calc(100% - 11px) 0%, 100% 11px, 100% calc(100% - 11px), calc(100% - 11px) 100%, 11px 100%, 0% calc(100% - 11px), 0% 11px)";

/**
 * Layered chamfered bezel frame so diagonal corners keep razor-sharp glowing
 * borders (never clipped away like standard CSS border + clip-path!).
 */
export function TacticalFrame({
  tone = "neutral",
  topLabel,
  className = "",
  innerClassName = "",
  children,
  style,
}: TacticalFrameProps) {
  const t = TONE_MAP[tone];

  return (
    <div
      className={`relative ${className}`}
      style={{
        filter: `drop-shadow(${t.glow.split(",")[0].trim()})`,
        ...style,
      }}
    >
      {/* Top notched label badge */}
      {topLabel && (
        <span
          className={`pointer-events-none absolute -top-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap bg-[#0e1015] px-2 font-mono text-[7.5px] font-black uppercase tracking-[0.2em] ${t.labelColor}`}
        >
          {topLabel}
        </span>
      )}

      {/* Outer gradient border layer */}
      <div
        className="h-full w-full p-[1.5px]"
        style={{
          background: t.borderGrad,
          clipPath: CHAMFER_CLIP,
        }}
      >
        {/* Inner carbon-dark body */}
        <div
          className={`relative h-full w-full overflow-hidden ${innerClassName}`}
          style={{
            background: t.outerBg,
            clipPath: CHAMFER_CLIP,
          }}
        >
          {/* Subtle top specular glass sheen */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/20" />
          {children}
        </div>
      </div>
    </div>
  );
}
