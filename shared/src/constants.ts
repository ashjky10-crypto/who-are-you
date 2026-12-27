import type {
  CardColour,
  CrewPowerUpType,
  GameMode,
  ImposterPowerUpType,
  QuickTradeDuration,
} from "./types.js";

export const MIN_CREWMATES = 4;
export const MAX_CREWMATES = 9;
export const IMPOSTER_COUNT = 1;

/** Min playing members = 4 Crewmates + 1 Imposter = 5 */
export const MIN_PLAYING_MEMBERS = MIN_CREWMATES + IMPOSTER_COUNT;
/** Max playing members = 9 Crewmates + 1 Imposter = 10 */
export const MAX_PLAYING_MEMBERS = MAX_CREWMATES + IMPOSTER_COUNT;

export function getMaxLobbyMembers(mode: GameMode): number {
  return mode === "FRIENDS" ? MAX_PLAYING_MEMBERS + 1 : MAX_PLAYING_MEMBERS;
}

export const QUICK_TRADE_OPTIONS: QuickTradeDuration[] = [2, 5, 7];

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const MAX_NICKNAME_LENGTH = 16;

export const IMPOSTER_PEEK_MS = 1000; // Exactly 1 second
export const TURN_AUTO_PASS_MS = 4000; // 4s inactivity auto-pass
export const DUMPSTER_CARD_TOTAL = 6; // 6 hidden Dumpster cards if Imposter chooses Dumpster Dive

// Stage 3 & 4 Timings
export const KILL_COUNTDOWN_MS = 20_000; // 20s kill countdown (restarts ONLY after a kill)
export const IMPENDING_DEATH_ELAPSED_MS = 5_000; // Usable once 5s have elapsed (<= 15s left)
export const CURSE_DURATION_MS = 10_000; // Adds +10s and locks Imposter except Impending Death
export const QUICK_TRADE_PENALTY_MS = 2_000; // -2s once total if any Crewmate ends with > N cards
export const QUICK_TRADE_FLASH_MS = 1_500; // 1B: 1.5s Crew-only colour flash peek at QT start

// Animation durations (every animation strictly < 3s!)
export const ANIM_NORMAL_KILL_MS = 1800;
export const ANIM_LIFE_SAVE_MS = 2200;
export const ANIM_CURSE_WAVE_MS = 1900;
export const ANIM_QUICK_TRADE_MS = 1400;
export const ANIM_IMPENDING_DEATH_MS = 2400;
export const ANIM_BLIND_OUT_MS = 2200;
export const ANIM_CHANGE_CARDS_MS = 2200;
export const ANIM_DUMPSTER_INTRO_MS = 2500; // zoom out + red pulse + re-zoom (< 3s!)
export const KILL_MARK_X_MS = 1700; // Dramatic crimson X mark beat before circle shrinks
export const KILL_RESUME_COUNTDOWN_MS = 3000; // 3, 2, 1 resume countdown

export const ALL_COLOURS: CardColour[] = [
  "CRIMSON",
  "COBALT",
  "EMERALD",
  "AMBER",
  "VIOLET",
  "CORAL",
  "CYAN",
  "ROSE",
  "LIME",
];

export const COLOUR_META: Record<
  CardColour,
  {
    label: string;
    shape:
      | "TRIANGLE"
      | "DIAMOND"
      | "CIRCLE"
      | "SPARK"
      | "HEXAGON"
      | "SQUARE"
      | "PLUS"
      | "PENTAGON"
      | "RING";
    hex: string;
    border: string;
    glow: string;
    bg: string;
    text: string;
  }
> = {
  CRIMSON: {
    label: "Crimson",
    shape: "TRIANGLE",
    hex: "#ef4444",
    border: "#f87171",
    glow: "rgba(239,68,68,0.45)",
    bg: "linear-gradient(155deg, rgba(239,68,68,0.42), rgba(69,10,10,0.92))",
    text: "#fecaca",
  },
  COBALT: {
    label: "Cobalt",
    shape: "DIAMOND",
    hex: "#3b82f6",
    border: "#60a5fa",
    glow: "rgba(59,130,246,0.45)",
    bg: "linear-gradient(155deg, rgba(59,130,246,0.42), rgba(15,23,66,0.92))",
    text: "#bfdbfe",
  },
  EMERALD: {
    label: "Emerald",
    shape: "CIRCLE",
    hex: "#10b981",
    border: "#34d399",
    glow: "rgba(16,185,129,0.45)",
    bg: "linear-gradient(155deg, rgba(16,185,129,0.42), rgba(6,44,34,0.92))",
    text: "#a7f3d0",
  },
  AMBER: {
    label: "Amber",
    shape: "SPARK",
    hex: "#f59e0b",
    border: "#fbbf24",
    glow: "rgba(245,158,11,0.45)",
    bg: "linear-gradient(155deg, rgba(245,158,11,0.42), rgba(69,26,3,0.92))",
    text: "#fde68a",
  },
  VIOLET: {
    label: "Violet",
    shape: "HEXAGON",
    hex: "#a855f7",
    border: "#c084fc",
    glow: "rgba(168,85,247,0.45)",
    bg: "linear-gradient(155deg, rgba(168,85,247,0.42), rgba(46,16,101,0.92))",
    text: "#e9d5ff",
  },
  CORAL: {
    label: "Coral",
    shape: "SQUARE",
    hex: "#f97316",
    border: "#fb923c",
    glow: "rgba(249,115,22,0.45)",
    bg: "linear-gradient(155deg, rgba(249,115,22,0.42), rgba(67,20,7,0.92))",
    text: "#fed7aa",
  },
  CYAN: {
    label: "Cyan",
    shape: "PLUS",
    hex: "#06b6d4",
    border: "#22d3ee",
    glow: "rgba(6,182,212,0.45)",
    bg: "linear-gradient(155deg, rgba(6,182,212,0.42), rgba(8,51,68,0.92))",
    text: "#a5f3fc",
  },
  ROSE: {
    label: "Rose",
    shape: "PENTAGON",
    hex: "#ec4899",
    border: "#f472b6",
    glow: "rgba(236,72,153,0.45)",
    bg: "linear-gradient(155deg, rgba(236,72,153,0.42), rgba(80,7,36,0.92))",
    text: "#fbcfe8",
  },
  LIME: {
    label: "Lime",
    shape: "RING",
    hex: "#84cc16",
    border: "#a3e635",
    glow: "rgba(132,204,22,0.45)",
    bg: "linear-gradient(155deg, rgba(132,204,22,0.42), rgba(26,46,5,0.92))",
    text: "#d9f99d",
  },
};

export const CREW_POWERUP_CATALOG: Record<
  CrewPowerUpType,
  { name: string; maxCount: number; summary: string }
> = {
  LIFE: {
    name: "Life",
    maxCount: 4,
    summary: "Triggers automatically on a normal kill to save you.",
  },
  CURSE: {
    name: "Curse",
    maxCount: 4,
    summary: "Adds +10s and locks Imposter actions except Impending Death.",
  },
  QUICK_TRADE: {
    name: "Quick Trade",
    maxCount: 1,
    summary: "Free dragging to any Crewmate for the set duration.",
  },
};

export const IMPOSTER_POWERUP_CATALOG: Record<
  ImposterPowerUpType,
  { name: string; maxCount: number; summary: string }
> = {
  IMPENDING_DEATH: {
    name: "Impending Death",
    maxCount: 1,
    summary: "Kill after just 5s elapsed. Unstoppable.",
  },
  BLIND_OUT: {
    name: "Blind Out",
    maxCount: 1,
    summary: "Pick 2 Crewmates — mix 2 random colour cards from each.",
  },
  CHANGE_CARDS: {
    name: "Change Cards",
    maxCount: 1,
    summary: "Swap the entire colour hands of 2 Crewmates.",
  },
  DUMPSTER_DIVE: {
    name: "Dumpster Dive",
    maxCount: 1,
    summary: "Deals 6 locked Dumpster cards; usable after other cards are spent.",
  },
};

export const GAME_CREATORS = [
  { name: "Raj", role: "Creator & Designer" },
  { name: "Gautham", role: "Creator & Coordinator" },
  { name: "Mayur", role: "Creator & Editor" },
] as const;

export const DEV_BOT_NAMES = [
  "Aarav",
  "Diya",
  "Kabir",
  "Meera",
  "Rohan",
  "Ananya",
  "Vikram",
  "Sneha",
  "Siddharth",
  "Priya",
];
