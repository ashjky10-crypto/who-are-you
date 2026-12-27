import { AlertTriangle, Flame, Heart, Repeat2, Shuffle, Skull, Trash2, X, Zap } from "lucide-react";
import type { ClientRoomView } from "@who-are-you/shared";

interface TacticalCircleProps {
  room: ClientRoomView;
  selfId: string;
  turnMsLeft: number;
  /** When true, clicking a node sends the currently selected card (Quick Trade) */
  quickTradeSelectable?: boolean;
  onSelectQuickTradeTarget?: (memberId: string) => void;
  /** Optional class override for sizing */
  className?: string;
}

export function TacticalCircle({
  room,
  selfId,
  turnMsLeft,
  quickTradeSelectable = false,
  onSelectQuickTradeTarget,
  className = "",
}: TacticalCircleProps) {
  const anim = room.activeAnimation;
  const dive = room.dumpsterDive;
  const isClockwise = room.settings.passDirection === "CLOCKWISE";
  const isMyTurn = room.self.isMyTurn;

  // Living crewmates (plus any just-eliminated target while their animation plays)
  const ringMembers = room.members
    .filter((m) => {
      if (!m.isPlaying || m.role !== "CREWMATE") return false;
      if (m.alive) return true;
      if (anim && (anim.type === "NORMAL_KILL" || anim.type === "IMPENDING_DEATH") && anim.targetMemberId === m.id) {
        return true;
      }
      return false;
    })
    .sort((a, b) => a.seatIndex - b.seatIndex);

  // Compute node positions in 0..100 SVG coordinate space
  const radius = 38;
  const positions = ringMembers.map((m, idx) => {
    const angle = (idx / Math.max(1, ringMembers.length)) * Math.PI * 2 - Math.PI / 2;
    return {
      member: m,
      x: 50 + Math.cos(angle) * radius,
      y: 50 + Math.sin(angle) * radius,
    };
  });

  const posById = new Map(positions.map((p) => [p.member.id, p]));

  // Derive active mode & messaging for the permanent circle
  const isAnimActive = Boolean(anim);
  const animType = anim?.type ?? null;
  const isChangeCards = animType === "CHANGE_CARDS";
  const isBlindOut = animType === "BLIND_OUT";
  const isLifeSave = animType === "LIFE_SAVE";
  const isCurseAnim = animType === "CURSE_WAVE" || room.curseActive;
  const isKillAnim = animType === "NORMAL_KILL" || animType === "IMPENDING_DEATH";
  const isQuickTrade = room.quickTradeActive || animType === "QUICK_TRADE_OPEN";
  const isDive = Boolean(dive);

  let headerTitle = "TURN RING";
  let footerText = `PASSING // ${isClockwise ? "CLOCKWISE ↻" : "ANTICLOCKWISE ↺"}`;
  let frameClass = "border-zinc-700/70";
  let ringColor = "rgba(161, 161, 170, 0.32)";
  let alertBorder = "border-amber-400/70 bg-[#141008]/95 text-amber-200 shadow-[0_0_16px_rgba(250,204,21,0.22)]";
  let alertLine1 = room.currentTurnNickname
    ? isMyTurn
      ? `YOUR TURN · ${(turnMsLeft / 1000).toFixed(1)}s`
      : `${room.currentTurnNickname.toUpperCase()}'S TURN`
    : "STANDBY";
  let alertLine2: string | null = room.currentTurnNickname
    ? isMyTurn
      ? "TAP OR DRAG A CARD"
      : `${(turnMsLeft / 1000).toFixed(1)}s REMAINING`
    : null;
  let AlertIcon = Zap;
  let headerColor = "text-zinc-200";

  if (isKillAnim && anim) {
    headerTitle = animType === "IMPENDING_DEATH" ? "IMPENDING DEATH" : "ELIMINATION";
    footerText = "CREW REDUCED // SILENCE";
    frameClass = "border-red-500/80 glow-red";
    ringColor = "rgba(239, 68, 68, 0.55)";
    alertBorder = "border-red-400 bg-red-950/95 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.45)]";
    alertLine1 = `${(anim.targetNickname ?? "PLAYER").toUpperCase()}`;
    alertLine2 = animType === "IMPENDING_DEATH" ? "SHATTERED!" : "ELIMINATED!";
    AlertIcon = Skull;
    headerColor = "text-red-300";
  } else if (isLifeSave && anim) {
    headerTitle = "SAVED BY LIFE";
    footerText = "NORMAL KILL // BLOCKED";
    frameClass = "border-emerald-400/80 glow-emerald";
    ringColor = "rgba(16, 185, 129, 0.55)";
    alertBorder = "border-emerald-300 bg-emerald-950/95 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.4)]";
    alertLine1 = `${(anim.targetNickname ?? "CREW").toUpperCase()}`;
    alertLine2 = "SAVED BY LIFE!";
    AlertIcon = Heart;
    headerColor = "text-emerald-300";
  } else if (isChangeCards && anim) {
    headerTitle = "CHANGE CARDS";
    footerText = "WHOLE HANDS // SWAPPED";
    frameClass = "border-fuchsia-400/80 glow-purple";
    ringColor = "rgba(217, 70, 239, 0.52)";
    alertBorder = "border-fuchsia-300 bg-[#1c0c24]/95 text-fuchsia-100 shadow-[0_0_18px_rgba(217,70,239,0.38)]";
    alertLine1 = "HANDS SWAPPED";
    alertLine2 = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    AlertIcon = Repeat2;
    headerColor = "text-fuchsia-200";
  } else if (isBlindOut && anim) {
    headerTitle = "BLIND OUT";
    footerText = "2 CARDS // RANDOM MIX";
    frameClass = "border-orange-400/85 shadow-[0_0_20px_rgba(251,146,60,0.32)]";
    ringColor = "rgba(251, 146, 60, 0.55)";
    alertBorder = "border-orange-300 bg-[#221208]/95 text-orange-100 shadow-[0_0_18px_rgba(251,146,60,0.4)]";
    alertLine1 = "CARDS SHUFFLED";
    alertLine2 = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    AlertIcon = Shuffle;
    headerColor = "text-orange-200";
  } else if (isDive && dive) {
    headerTitle = "DUMPSTER DIVE";
    footerText = "CARDS SWAPPING // DISCARD PILE";
    frameClass = "border-red-500/80 glow-red";
    ringColor = "rgba(239, 68, 68, 0.55)";
    alertBorder = "border-red-400 bg-red-950/95 text-red-100 shadow-[0_0_22px_rgba(239,68,68,0.5)] animate-pulse";
    alertLine1 = dive.phase === "INTRO_ZOOM" ? "ALERT: DUMPSTER DIVE" : "DUMPSTER ACTIVE";
    alertLine2 = `PASS ALL 6 → ${dive.targetNickname.toUpperCase()}`;
    AlertIcon = dive.phase === "INTRO_ZOOM" ? AlertTriangle : Trash2;
    headerColor = "text-red-200";
  } else if (isQuickTrade) {
    headerTitle = "QUICK TRADE";
    footerText = quickTradeSelectable ? "TAP A NODE TO SEND" : "FREE PASS // ALL CREW";
    frameClass = "border-amber-300/85 glow-amber";
    ringColor = "rgba(251, 191, 36, 0.58)";
    alertBorder = "border-amber-300 bg-[#1f1606]/95 text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.4)]";
    alertLine1 = `QUICK TRADE · ${Math.max(1, Math.ceil(room.quickTradeRemainingMs / 1000))}s`;
    alertLine2 = quickTradeSelectable ? "TAP TARGET NODE!" : "PICK A CARD FIRST";
    AlertIcon = Zap;
    headerColor = "text-amber-200";
  } else if (isCurseAnim) {
    headerTitle = "CURSE ACTIVE";
    footerText = "IMPOSTER // CHAINED";
    frameClass = "border-purple-400/85 glow-purple";
    ringColor = "rgba(192, 132, 252, 0.58)";
    alertBorder = "border-purple-300 bg-[#180a26]/95 text-purple-100 shadow-[0_0_20px_rgba(168,85,247,0.45)]";
    alertLine1 = `CURSED · ${Math.ceil(room.curseRemainingMs / 1000)}s`;
    alertLine2 = "IMPENDING DEATH ONLY";
    AlertIcon = Flame;
    headerColor = "text-purple-200";
  }

  // Pair coordinates for Change Cards / Blind Out arcs
  const pairA = isAnimActive && anim?.targetMemberId ? posById.get(anim.targetMemberId) : undefined;
  const pairB =
    isAnimActive && anim?.secondTargetMemberId ? posById.get(anim.secondTargetMemberId) : undefined;

  return (
    <div
      className={`relative flex flex-col justify-between rounded-xl border-2 bg-gradient-to-b from-[#15151e]/95 to-[#0a0a10]/97 p-2.5 shadow-2xl transition-colors duration-300 ${frameClass} ${className}`}
    >
      {/* Top tactical header */}
      <div className="flex items-center justify-between gap-1.5">
        <span className={`font-mono text-[10px] font-black uppercase tracking-[0.16em] ${headerColor}`}>
          {headerTitle}
        </span>
        <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[8px] font-bold text-zinc-400">
          {ringMembers.length} ALIVE
        </span>
      </div>

      {/* Permanent Circular Ring */}
      <div className="relative mx-auto my-1 aspect-square w-full max-w-[200px] min-h-[126px] flex-1">
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible">
          {/* Outer tactical ring */}
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="1.4"
          />
          {/* Subtle rotating radar ring */}
          <circle
            cx="50"
            cy="50"
            r={radius - 6}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="0.8"
            strokeDasharray="3 5"
            className="origin-center anim-radar-spin"
          />

          {/* Quick Trade constellation lines between all living Crewmates */}
          {isQuickTrade &&
            positions.map((a, i) =>
              positions.slice(i + 1).map((b) => (
                <line
                  key={`${a.member.id}_${b.member.id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke="rgba(251, 191, 36, 0.36)"
                  strokeWidth="0.9"
                  className="anim-arc-dash"
                />
              ))
            )}

          {/* Change Cards curved glowing swap arc between the 2 exact members */}
          {isChangeCards && pairA && pairB && (
            <>
              <path
                d={`M ${pairA.x} ${pairA.y} Q 50 38 ${pairB.x} ${pairB.y}`}
                fill="none"
                stroke="rgba(232, 121, 249, 0.92)"
                strokeWidth="2.1"
                className="anim-arc-dash"
              />
              <path
                d={`M ${pairB.x} ${pairB.y} Q 50 62 ${pairA.x} ${pairA.y}`}
                fill="none"
                stroke="rgba(251, 191, 36, 0.85)"
                strokeWidth="1.8"
                className="anim-arc-dash"
              />
            </>
          )}

          {/* Blind Out orange shuffle line between the 2 exact members */}
          {isBlindOut && pairA && pairB && (
            <line
              x1={pairA.x}
              y1={pairA.y}
              x2={pairB.x}
              y2={pairB.y}
              stroke="rgba(251, 146, 60, 0.95)"
              strokeWidth="2.2"
              className="anim-arc-dash"
            />
          )}
        </svg>

        {/* Curse expanding wave inside ring */}
        {animType === "CURSE_WAVE" && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-purple-400/90 anim-purple-wave" />
        )}

        {/* Positioned Player Nodes */}
        {positions.map(({ member: m, x, y }) => {
          const isTurn = !isQuickTrade && !isKillAnim && m.id === room.currentTurnMemberId;
          const isDiveTarget = isDive && dive?.targetMemberId === m.id;
          const isPairTarget =
            (isChangeCards || isBlindOut) &&
            (anim?.targetMemberId === m.id || anim?.secondTargetMemberId === m.id);
          const isSavedTarget = isLifeSave && anim?.targetMemberId === m.id;
          const isKilledTarget = isKillAnim && anim?.targetMemberId === m.id;
          const isSelf = m.id === selfId;
          const canTapQT = quickTradeSelectable && isQuickTrade && m.id !== selfId;

          let nodeStyle = "border-zinc-600/80 bg-[#12121a] text-zinc-200";
          let nodeAnim = "";
          if (isKilledTarget) {
            nodeStyle = "border-red-400 bg-red-950 text-red-100 z-20";
          } else if (isSavedTarget) {
            nodeStyle = "border-emerald-300 bg-emerald-950 text-emerald-100 z-20 shadow-[0_0_14px_rgba(16,185,129,0.65)]";
          } else if (isDiveTarget) {
            nodeStyle = "border-red-400 bg-red-700 text-white z-20";
            nodeAnim = "anim-holder-red";
          } else if (isPairTarget) {
            nodeStyle = isChangeCards
              ? "border-fuchsia-300 bg-fuchsia-900/90 text-white z-20 shadow-[0_0_14px_rgba(232,121,249,0.75)]"
              : "border-orange-300 bg-orange-900/90 text-white z-20 shadow-[0_0_14px_rgba(251,146,60,0.75)]";
            nodeAnim = "anim-turn-bulge";
          } else if (isTurn) {
            nodeStyle =
              "border-amber-300 bg-amber-500/25 text-amber-100 z-20 shadow-[0_0_16px_rgba(250,204,21,0.75)]";
            nodeAnim = "anim-turn-bulge";
          } else if (canTapQT) {
            nodeStyle =
              "border-amber-300/90 bg-amber-950/80 text-amber-100 hover:bg-amber-400 hover:text-zinc-950 cursor-pointer z-20";
          } else if (isSelf) {
            nodeStyle = "border-zinc-400 bg-zinc-800/90 text-white";
          }

          return (
            <button
              key={m.id}
              type="button"
              disabled={!canTapQT}
              onClick={() => canTapQT && onSelectQuickTradeTarget?.(m.id)}
              style={{ left: `${x}%`, top: `${y}%` }}
              title={m.nickname}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-black leading-tight shadow-lg transition-all duration-300 ${nodeStyle} ${nodeAnim} ${
                canTapQT ? "" : "cursor-default"
              }`}
            >
              <span className="max-w-[54px] truncate">{m.nickname}</span>
              {isDive && m.dumpsterCardCount > 0 && (
                <span className="rounded bg-red-500 px-0.5 text-[7px] font-black text-white">
                  {m.dumpsterCardCount}
                </span>
              )}
              {isSavedTarget && <Heart className="h-2.5 w-2.5 fill-rose-400 text-rose-300 shrink-0" />}
              {isKilledTarget && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <X className="h-6 w-6 stroke-[4.5] text-red-500 drop-shadow-[0_0_8px_rgba(239,68,68,0.95)] anim-x-slam" />
                </span>
              )}
            </button>
          );
        })}

        {/* Central Dynamic Status Pill (stays anchored in the ring!) */}
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 z-10 w-[86%] max-w-[148px] -translate-x-1/2 -translate-y-1/2 rounded-lg border px-2 py-1.5 text-center backdrop-blur-sm transition-all duration-200 ${alertBorder}`}
        >
          <p className="flex items-center justify-center gap-1 font-mono text-[8.5px] font-black uppercase leading-tight tracking-wide">
            <AlertIcon className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{alertLine1}</span>
          </p>
          {alertLine2 && (
            <p className="mt-0.5 truncate font-mono text-[7.5px] font-bold uppercase tracking-wider opacity-90">
              {alertLine2}
            </p>
          )}
        </div>
      </div>

      {/* Bottom tactical footer line */}
      <p className="truncate font-mono text-[8px] font-bold uppercase tracking-[0.14em] text-zinc-400">
        {footerText}
      </p>
    </div>
  );
}
