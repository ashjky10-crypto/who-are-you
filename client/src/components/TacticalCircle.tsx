import { AlertTriangle, Flame, Heart, Repeat2, Shuffle, Skull, Trash2, User, X, Zap } from "lucide-react";
import { COLOUR_META, type ClientRoomView } from "@who-are-you/shared";

interface TacticalCircleProps {
  room: ClientRoomView;
  selfId: string;
  turnMsLeft: number;
  quickTradeSelectable?: boolean;
  onSelectQuickTradeTarget?: (memberId: string) => void;
  className?: string;
}

/**
 * Symmetrical live turn & event schematic ring.
 * - Outer track & radial spokes stay FIXED and locked 1:1 to every player seat!
 * - Only the inner dashed radar ring rotates.
 * - Eliminated Crewmates stay on the circle with a crisp crimson X mark so skips are unmistakable!
 */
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

  // Normal Turn Ring shows LIVING Crewmates only (dead seats with X marks stay in SpectatorCircle!)
  const ringMembers = room.members
    .filter((m) => {
      if (!m.isPlaying || m.role !== "CREWMATE") return false;
      if (m.alive) return true;
      if (
        anim &&
        (anim.type === "NORMAL_KILL" || anim.type === "IMPENDING_DEATH") &&
        anim.targetMemberId === m.id
      ) {
        return true;
      }
      return false;
    })
    .sort((a, b) => a.seatIndex - b.seatIndex);
  const aliveCount = ringMembers.filter((m) => m.alive).length;

  const SVG_CENTER = 110;
  const RING_R = 88; // 88 / 220 = exactly 40%
  const RADIUS_PCT = (RING_R / 220) * 100;

  const positions = ringMembers.map((m, idx) => {
    const angle = (idx / Math.max(1, ringMembers.length)) * Math.PI * 2 - Math.PI / 2;
    return {
      member: m,
      angleRad: angle,
      x: 50 + Math.cos(angle) * RADIUS_PCT,
      y: 50 + Math.sin(angle) * RADIUS_PCT,
      sx1: SVG_CENTER + Math.cos(angle) * 56,
      sy1: SVG_CENTER + Math.sin(angle) * 56,
      sx2: SVG_CENTER + Math.cos(angle) * RING_R,
      sy2: SVG_CENTER + Math.sin(angle) * RING_R,
    };
  });

  const posById = new Map(positions.map((p) => [p.member.id, p]));

  const animType = anim?.type ?? null;
  const isChangeCards = animType === "CHANGE_CARDS";
  const isBlindOut = animType === "BLIND_OUT";
  const isLifeSave = animType === "LIFE_SAVE";
  const isCurseAnim = animType === "CURSE_WAVE" || room.curseActive;
  const isKillAnim = animType === "NORMAL_KILL" || animType === "IMPENDING_DEATH";
  const isQuickTrade = room.quickTradeActive || animType === "QUICK_TRADE_OPEN";
  const isDive = Boolean(dive);
  const fastSpin = isDive || isQuickTrade || isBlindOut || isChangeCards;

  let headerTitle = "TURN RING";
  const headerBadge = `${aliveCount} ALIVE`;
  let footerText = `PASSING // ${isClockwise ? "CLOCKWISE ↻" : "ANTICLOCKWISE ↺"}`;
  let coreGlow = "rgba(255, 29, 68, 0.14)";
  let borderGlow = "rgba(255,255,255,0.16)";
  let panelShadow = "0 18px 40px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.08)";
  let centerBoxCls =
    "border-amber-400/80 bg-[#231b0e]/94 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.34)]";
  let centerLine1 = room.currentTurnNickname
    ? isMyTurn
      ? "YOUR TURN"
      : `${room.currentTurnNickname.toUpperCase()}'S TURN`
    : "STANDBY";
  let centerLine2 = room.currentTurnNickname ? `${(turnMsLeft / 1000).toFixed(1)}S LEFT` : "";
  let CenterIcon = Zap;

  if (isKillAnim && anim) {
    headerTitle = animType === "IMPENDING_DEATH" ? "IMPENDING DEATH" : "ELIMINATION";
    footerText = "CREW REDUCED // SILENCE";
    coreGlow = "rgba(255, 29, 68, 0.30)";
    borderGlow = "rgba(255, 59, 92, 0.72)";
    panelShadow = "0 0 28px rgba(255,29,68,0.34), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-[#ff3355] bg-[#361119]/96 text-red-100 shadow-[0_0_24px_rgba(255,29,68,0.62)]";
    centerLine1 = (anim.targetNickname ?? "PLAYER").toUpperCase();
    centerLine2 = animType === "IMPENDING_DEATH" ? "SHATTERED" : "ELIMINATED";
    CenterIcon = Skull;
  } else if (isLifeSave && anim) {
    headerTitle = "SAVED BY LIFE";
    footerText = "NORMAL KILL // BLOCKED";
    coreGlow = "rgba(16, 185, 129, 0.24)";
    borderGlow = "rgba(52, 211, 153, 0.65)";
    panelShadow = "0 0 26px rgba(16,185,129,0.28), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-emerald-300 bg-emerald-950/95 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.48)]";
    centerLine1 = (anim.targetNickname ?? "CREW").toUpperCase();
    centerLine2 = "SAVED BY LIFE";
    CenterIcon = Heart;
  } else if (isChangeCards && anim) {
    headerTitle = "CHANGE CARDS";
    footerText = "WHOLE HANDS // SWAPPED";
    coreGlow = "rgba(192, 132, 252, 0.24)";
    borderGlow = "rgba(217, 70, 239, 0.68)";
    panelShadow = "0 0 26px rgba(192,132,252,0.32), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-fuchsia-300 bg-[#25102d]/95 text-fuchsia-100 shadow-[0_0_20px_rgba(217,70,239,0.48)]";
    centerLine1 = "HANDS SWAPPED";
    centerLine2 = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    CenterIcon = Repeat2;
  } else if (isBlindOut && anim) {
    headerTitle = "BLIND OUT";
    footerText = "2 CARDS // RANDOM MIX";
    coreGlow = "rgba(251, 146, 60, 0.24)";
    borderGlow = "rgba(251, 146, 60, 0.68)";
    panelShadow = "0 0 26px rgba(251,146,60,0.30), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-orange-300 bg-[#2a1508]/95 text-orange-100 shadow-[0_0_20px_rgba(251,146,60,0.48)]";
    centerLine1 = "CARDS SHUFFLED";
    centerLine2 = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    CenterIcon = Shuffle;
  } else if (isDive && dive) {
    headerTitle = "DUMPSTER DIVE";
    footerText = "CARDS SWAPPING // DISCARD PILE";
    coreGlow = "rgba(255, 29, 68, 0.26)";
    borderGlow = "rgba(255, 58, 92, 0.72)";
    panelShadow = "0 0 28px rgba(255,29,68,0.32), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-[#ff3355] bg-[#361119]/96 text-rose-100 shadow-[0_0_22px_rgba(255,29,68,0.58)]";
    centerLine1 = "DUMPSTER DIVE";
    centerLine2 = `→ ${dive.targetNickname.toUpperCase()}`;
    CenterIcon = dive.phase === "INTRO_ZOOM" ? AlertTriangle : Trash2;
  } else if (isQuickTrade) {
    headerTitle = "QUICK TRADE";
    footerText = quickTradeSelectable ? "TAP NODE TO SEND" : "FREE PASS // ALL CREW";
    coreGlow = "rgba(245, 158, 11, 0.24)";
    borderGlow = "rgba(251, 191, 36, 0.72)";
    panelShadow = "0 0 26px rgba(245,158,11,0.30), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-amber-300 bg-[#261b07]/96 text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.48)]";
    centerLine1 = `TRADE · ${Math.max(1, Math.ceil(room.quickTradeRemainingMs / 1000))}S`;
    centerLine2 = quickTradeSelectable ? "TAP TARGET NODE" : "PICK CARD FIRST";
    CenterIcon = Zap;
  } else if (isCurseAnim) {
    headerTitle = "CURSE ACTIVE";
    footerText = "IMPOSTER // CHAINED";
    coreGlow = "rgba(139, 92, 246, 0.28)";
    borderGlow = "rgba(167, 139, 250, 0.72)";
    panelShadow = "0 0 28px rgba(139,92,246,0.34), inset 0 1px 0 rgba(255,255,255,0.08)";
    centerBoxCls = "border-violet-300 bg-[#1c0f2f]/96 text-violet-100 shadow-[0_0_22px_rgba(139,92,246,0.52)]";
    centerLine1 = `CURSED · ${Math.ceil(room.curseRemainingMs / 1000)}S`;
    centerLine2 = "IMPENDING ONLY";
    CenterIcon = Flame;
  }

  const pairA = anim?.targetMemberId ? posById.get(anim.targetMemberId) : undefined;
  const pairB = anim?.secondTargetMemberId ? posById.get(anim.secondTargetMemberId) : undefined;

  return (
    <section
      aria-label="Live Turn & Event Ring"
      className={`hud-panel relative rounded-2xl border px-2.5 py-2 lg:p-4 flex flex-col justify-between overflow-hidden w-full h-full ${className}`}
      style={{
        borderColor: borderGlow,
        boxShadow: panelShadow,
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl"
        style={{
          background: `radial-gradient(circle at 50% 52%, ${coreGlow}, transparent 62%)`,
        }}
      />

      <div className="relative flex items-center justify-between gap-1">
        <h2 className="font-display text-[14px] sm:text-[15px] lg:text-[20px] font-bold tracking-[0.06em] text-zinc-100 uppercase leading-none">
          {headerTitle}
        </h2>
        <span className="font-mono text-[8px] lg:text-[10px] tracking-[0.06em] text-zinc-400 tabular-nums">
          {headerBadge}
        </span>
      </div>

      {/* Symmetrical ring locked 1:1 with living player seats (larger circle, same crisp small names!) */}
      <div className="relative mx-auto my-auto flex items-center justify-center aspect-square w-[134px] h-[134px] sm:w-[148px] sm:h-[148px] lg:w-[248px] lg:h-[248px] shrink-0">
        {/* FIXED outer track & radial spokes */}
        <svg viewBox="0 0 220 220" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <circle cx={SVG_CENTER} cy={SVG_CENTER} r={RING_R} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1.4" />
          <circle cx={SVG_CENTER} cy={SVG_CENTER} r={70} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
          {positions.map((p) => (
            <line
              key={p.member.id}
              x1={p.sx1}
              y1={p.sy1}
              x2={p.sx2}
              y2={p.sy2}
              stroke={
                !p.member.alive
                  ? "rgba(255,59,92,0.34)"
                  : isDive
                  ? "rgba(255,41,77,0.65)"
                  : "rgba(255,255,255,0.18)"
              }
              strokeWidth="1.2"
              strokeDasharray={p.member.alive ? undefined : "3 3"}
            />
          ))}
        </svg>

        {/* ONLY inner dashed radar rotates */}
        <svg
          viewBox="0 0 220 220"
          className={`absolute inset-0 w-full h-full pointer-events-none ${
            fastSpin ? "animate-ring-fast" : "animate-ring-slow"
          }`}
          aria-hidden="true"
        >
          <circle
            cx={SVG_CENTER}
            cy={SVG_CENTER}
            r={54}
            fill="none"
            stroke="rgba(255,29,68,0.38)"
            strokeWidth="1.1"
            strokeDasharray="6 6"
          />
        </svg>

        {/* Live Power-Up Connector Arcs */}
        <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none overflow-visible">
          {isQuickTrade &&
            positions
              .filter((p) => p.member.alive)
              .map((a, i, arr) =>
                arr.slice(i + 1).map((b) => (
                  <line
                    key={`${a.member.id}_${b.member.id}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="rgba(251,191,36,0.42)"
                    strokeWidth="0.9"
                    className="anim-arc-dash"
                  />
                ))
              )}
          {isChangeCards && pairA && pairB && (
            <>
              <path
                d={`M ${pairA.x} ${pairA.y} Q 50 32 ${pairB.x} ${pairB.y}`}
                fill="none"
                stroke="rgba(232,121,249,0.95)"
                strokeWidth="2.2"
                className="anim-arc-dash"
              />
              <path
                d={`M ${pairB.x} ${pairB.y} Q 50 68 ${pairA.x} ${pairA.y}`}
                fill="none"
                stroke="rgba(251,191,36,0.9)"
                strokeWidth="1.8"
                className="anim-arc-dash"
              />
            </>
          )}
          {isBlindOut && pairA && pairB && (
            <line
              x1={pairA.x}
              y1={pairA.y}
              x2={pairB.x}
              y2={pairB.y}
              stroke="rgba(251,146,60,0.95)"
              strokeWidth="2.2"
              className="anim-arc-dash"
            />
          )}
        </svg>

        {animType === "CURSE_WAVE" && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-violet-400/90 anim-purple-wave" />
        )}

        {/* Fixed-seat player nodes (eliminated Crewmates remain with crimson X!) */}
        {positions.map(({ member: m, x, y }) => {
          const isDeadSeat = !m.alive;
          const isTurn = !isDeadSeat && !isQuickTrade && !isKillAnim && m.id === room.currentTurnMemberId;
          const isDiveTarget = !isDeadSeat && isDive && dive?.targetMemberId === m.id;
          const isPairTarget =
            !isDeadSeat &&
            (isChangeCards || isBlindOut) &&
            (anim?.targetMemberId === m.id || anim?.secondTargetMemberId === m.id);
          const isSavedTarget = isLifeSave && anim?.targetMemberId === m.id;
          const isKilledAnim = isKillAnim && anim?.targetMemberId === m.id;
          const isSelf = m.id === selfId;
          const canTapQT = !isDeadSeat && quickTradeSelectable && isQuickTrade && m.id !== selfId;

          const flashColour = m.quickTradeFlashColour ?? null;
          const flashMeta = flashColour ? COLOUR_META[flashColour] : null;
          const isFlashing = Boolean(room.quickTradeFlashActive && flashMeta);

          let nodeCls = "bg-[#181920] border-white/25 text-zinc-200";
          let animCls = "";
          if (isDeadSeat || isKilledAnim) {
            nodeCls = "bg-[#2b1016] border-rose-500/80 text-rose-200 z-10 opacity-75";
          } else if (isFlashing) {
            nodeCls = "z-20 text-white";
            animCls = "anim-turn-bulge";
          } else if (isSavedTarget) {
            nodeCls = "bg-emerald-950 border-emerald-300 text-emerald-100 z-20 shadow-[0_0_14px_rgba(16,185,129,0.75)]";
          } else if (isDiveTarget) {
            nodeCls = "bg-[#ff294d] border-rose-200 text-white z-20";
            animCls = "anim-holder-red";
          } else if (isPairTarget) {
            nodeCls = isChangeCards
              ? "bg-fuchsia-800 border-fuchsia-200 text-white z-20 shadow-[0_0_14px_rgba(232,121,249,0.85)]"
              : "bg-orange-800 border-orange-200 text-white z-20 shadow-[0_0_14px_rgba(251,146,60,0.85)]";
            animCls = "anim-turn-bulge";
          } else if (isTurn) {
            nodeCls = "bg-amber-400 border-amber-100 text-zinc-950 z-20 shadow-[0_0_16px_rgba(251,191,36,0.9)]";
            animCls = "anim-turn-bulge";
          } else if (canTapQT) {
            nodeCls = "bg-amber-950 border-amber-300 text-amber-100 hover:bg-amber-400 hover:text-zinc-950 cursor-pointer z-20";
          } else if (isSelf) {
            nodeCls = "bg-zinc-700 border-white/55 text-white";
          }

          return (
            <button
              key={m.id}
              type="button"
              disabled={!canTapQT}
              onClick={() => canTapQT && onSelectQuickTradeTarget?.(m.id)}
              style={{
                left: `${x}%`,
                top: `${y}%`,
                ...(isFlashing && flashMeta
                  ? {
                      backgroundColor: flashMeta.hex,
                      borderColor: "#ffffff",
                      boxShadow: `0 0 22px ${flashMeta.glow}, 0 0 12px #ffffff`,
                    }
                  : {}),
              }}
              title={isDeadSeat ? `${m.nickname} (Eliminated)` : m.nickname}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 rounded-[5px] border flex items-center justify-center shadow-lg transition-all duration-200 ${nodeCls} ${animCls} ${
                canTapQT ? "" : "cursor-default"
              }`}
            >
              {isDive && !isDeadSeat && m.dumpsterCardCount > 0 ? (
                <span className="font-mono text-[8px] lg:text-[10px] font-black">{m.dumpsterCardCount}</span>
              ) : isSavedTarget ? (
                <Heart className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5 fill-rose-400 text-rose-200" />
              ) : isDiveTarget ? (
                <AlertTriangle className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5" />
              ) : (
                <User className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5" />
              )}

              {isKilledAnim && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[4px] bg-black/45">
                  <X className="w-5 h-5 lg:w-7 lg:h-7 stroke-[4.5] text-[#ff2f55] drop-shadow-[0_0_8px_rgba(255,41,77,1)] anim-x-slam" />
                </span>
              )}

              <span
                className={`pointer-events-none absolute top-[21px] sm:top-[24px] lg:top-[30px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded px-1 font-mono text-[6px] lg:text-[7.5px] font-bold uppercase leading-none ${
                  isTurn
                    ? "bg-amber-400 text-zinc-950 shadow"
                    : isDeadSeat
                    ? "bg-rose-950/90 text-rose-300"
                    : isDiveTarget
                    ? "bg-rose-600 text-white"
                    : "bg-black/85 text-zinc-300"
                }`}
              >
                {m.nickname.slice(0, 7)}
              </span>
            </button>
          );
        })}

        <div
          className={`pointer-events-none relative z-10 max-w-[78px] sm:max-w-[90px] lg:max-w-[126px] px-1.5 py-1 lg:px-2.5 lg:py-1.5 rounded-md border text-center transition-all duration-200 ${centerBoxCls}`}
        >
          <span className="flex items-center justify-center gap-0.5 lg:gap-1 font-display text-[9px] sm:text-[10px] lg:text-[13px] font-bold tracking-[0.05em] leading-tight uppercase">
            <CenterIcon className="w-2.5 h-2.5 lg:w-3 lg:h-3 shrink-0" />
            <span className="truncate">{centerLine1}</span>
          </span>
          {centerLine2 && (
            <span className="block font-mono text-[6px] lg:text-[7.5px] font-bold tracking-[0.04em] uppercase opacity-90 truncate mt-0.5">
              {centerLine2}
            </span>
          )}
        </div>
      </div>

      <p className="relative font-mono text-[7.5px] lg:text-[9.5px] tracking-[0.05em] text-zinc-300/80 uppercase truncate">
        {footerText}
      </p>
    </section>
  );
}
