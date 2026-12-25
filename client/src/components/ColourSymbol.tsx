import { COLOUR_META, type CardColour } from "@who-are-you/shared";

interface ColourSymbolProps {
  colour: CardColour;
  className?: string;
  strokeOnly?: boolean;
  colorOverride?: string;
}

/**
 * Simple, distinct, original geometric SVG shape for each of the 9 colours
 * so no player has to rely on colour alone.
 */
export function ColourSymbol({
  colour,
  className = "h-6 w-6",
  strokeOnly = false,
  colorOverride,
}: ColourSymbolProps) {
  const meta = COLOUR_META[colour];
  const fill = strokeOnly ? "none" : colorOverride ?? "#ffffff";
  const stroke = colorOverride ?? "#ffffff";

  switch (meta.shape) {
    case "TRIANGLE":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} triangle`}>
          <polygon
            points="12,3 22,20 2,20"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "DIAMOND":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} diamond`}>
          <polygon
            points="12,2 22,12 12,22 2,12"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "CIRCLE":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} circle`}>
          <circle cx="12" cy="12" r="8.5" fill={fill} stroke={stroke} strokeWidth="2" />
        </svg>
      );
    case "SPARK":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} star`}>
          <path
            d="M12 2 L14.8 9.2 L22 12 L14.8 14.8 L12 22 L9.2 14.8 L2 12 L9.2 9.2 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "HEXAGON":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} hexagon`}>
          <polygon
            points="7,3 17,3 22,12 17,21 7,21 2,12"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "SQUARE":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} square`}>
          <rect
            x="4"
            y="4"
            width="16"
            height="16"
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
          />
        </svg>
      );
    case "PLUS":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} plus`}>
          <path
            d="M9 3 H15 V9 H21 V15 H15 V21 H9 V15 H3 V9 H9 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "PENTAGON":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} pentagon`}>
          <polygon
            points="12,2.5 21.5,9.5 17.8,20.5 6.2,20.5 2.5,9.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "RING":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={`${meta.label} ring`}>
          <circle cx="12" cy="12" r="8.5" fill="none" stroke={stroke} strokeWidth="4.2" />
        </svg>
      );
  }
}
