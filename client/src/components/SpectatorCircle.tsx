import { AlertTriangle, EyeOff, Flame, Heart, Repeat2, Shuffle, Trash2, X, Zap } from "lucide-react";
import { COLOUR_META, type ClientRoomView } from "@who-are-you/shared";

interface SpectatorCircleProps {
  room: ClientRoomView;
  selfId: string;
  turnMsLeft: number;
}

/**
 * Radially symmetrical frameless Spectator Ring.
 * - No boxy outer card clipping the nodes!
 * - Circular glowing pure-colour tokens sit dead-on the outer track (r=100 in 300x300 viewBox).
 * - Nickname pills float cleanly OUTWARD along each player's exact radial angle (zero overlap!).
 * - Eliminated Crewmates stay on the circle with a crisp crimson X mark.
 */
export function SpectatorCircle({ room, selfId, turnMsLeft }: SpectatorCircleProps) {
  const anim = room.activeAnimation;
  const dive = room.dumpsterDive;
  const isClockwise = room.settings.passDirection === "CLOCKWISE";

  const crewMembers = room.members
    .filter((m) => m.isPlaying && m.role === "CREWMATE")
    .sort((a, b) => a.seatIndex - b.seatIndex);

  // Exact shared SVG geometry in 300×300 space (generous margin for outward labels!)
  const SIZE = 300;
  const CX = SIZE / 2; // 150
  const CY = SIZE / 2; // 150
  const INNER_R = 64;
  const NODE_R = 100; // Nodes centered dead-on r=100
  const LABEL_R = 132; // Outward labels strictly outside nodes along exact same angle!

  const toPct = (v: number) => (v / SIZE) * 100;

  const positions = crewMembers.map((m, idx) => {
    const angle = (idx / Math.max(1, crewMembers.length)) * Math.PI * 2 - Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return {
      member: m,
      angle,
      nx: CX + cos * NODE_R,
      ny: CY + sin * NODE_R,
      lx: CX + cos * LABEL_R,
      ly: CY + sin * LABEL_R,
      sx1: CX + cos * INNER_R,
      sy1: CY + sin * INNER_R,
      sx2: CX + cos * NODE_R,
      sy2: CY + sin * NODE_R,
    };
  });

  const posById = new Map(positions.map((p) => [p.member.id, p]));
  const animType = anim?.type ?? null;
  const isChangeCards = animType === "CHANGE_CARDS";
  const isBlindOut = animType === "BLIND_OUT";
  const isLifeSave = animType === "LIFE_SAVE";
  const isCurse = animType === "CURSE_WAVE" || room.curseActive;
  const isQuickTrade = room.quickTradeActive || animType === "QUICK_TRADE_OPEN";
  const isDive = Boolean(dive);
  const pairA = anim?.targetMemberId ? posById.get(anim.targetMemberId) : undefined;
  const pairB = anim?.secondTargetMemberId ? posById.get(anim.secondTargetMemberId) : undefined;

  let centerLabel = room.currentTurnNickname
    ? `${room.currentTurnNickname.toUpperCase()}'S TURN`
    : "SPECTATING";
  let centerSub = room.currentTurnNickname ? `${(turnMsLeft / 1000).toFixed(1)}S LEFT` : "";
  let CenterIcon = Zap;
  let centerCls = "border-amber-400/80 bg-[#1a1408]/92 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.3)]";

  if (isChangeCards && anim) {
    centerLabel = "HANDS SWAPPED";
    centerSub = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    CenterIcon = Repeat2;
    centerCls = "border-fuchsia-300 bg-[#25102d]/95 text-fuchsia-100";
  } else if (isBlindOut && anim) {
    centerLabel = "BLIND OUT";
    centerSub = `${anim.targetNickname ?? "?"} ⇄ ${anim.secondTargetNickname ?? "?"}`;
    CenterIcon = Shuffle;
    centerCls = "border-orange-300 bg-[#2a1508]/95 text-orange-100";
  } else if (isLifeSave && anim) {
    centerLabel = (anim.targetNickname ?? "CREW").toUpperCase();
    centerSub = "SAVED BY LIFE";
    CenterIcon = Heart;
    centerCls = "border-emerald-300 bg-emerald-950/95 text-emerald-100";
  } else if (isDive && dive) {
    centerLabel = "DUMPSTER DIVE";
    centerSub = `→ ${dive.targetNickname.toUpperCase()}`;
    CenterIcon = dive.phase === "INTRO_ZOOM" ? AlertTriangle : Trash2;
    centerCls = "border-[#ff3355] bg-[#361119]/96 text-rose-100";
  } else if (isQuickTrade) {
    centerLabel = "QUICK TRADE";
    centerSub = `${Math.max(1, Math.ceil(room.quickTradeRemainingMs / 1000))}S FREE PASS`;
    CenterIcon = Zap;
    centerCls = "border-amber-300 bg-[#261b07]/96 text-amber-100";
  } else if (isCurse) {
    centerLabel = "CURSE ACTIVE";
    centerSub = `+${Math.ceil(room.curseRemainingMs / 1000)}S CHAINED`;
    CenterIcon = Flame;
    centerCls = "border-violet-300 bg-[#1c0f2f]/96 text-violet-100";
  }

  return (
    <div className="anim-spectator-zoom relative flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden px-2 pb-1">
      {/* Subtle Silence Pill */}
      <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-rose-400/65 bg-rose-950/80 px-3.5 py-0.5 shadow-[0_0_20px_rgba(255,29,68,0.28)]">
        <EyeOff className="h-3 w-3 text-rose-300" />
        <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.16em] text-rose-100">
          Spectator Mode — Stay Silent!
        </span>
      </div>

      {/* Frameless Radially Symmetrical Stage (strict 1:1 square — fits ALL 9 players cleanly!) */}
      <div
        className="relative flex items-center justify-center shrink-0"
        style={{
          width: "min(76dvh, 84vw, 440px)",
          height: "min(76dvh, 84vw, 440px)",
        }}
      >
        {/* Soft circular ambient halo behind ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[12%] rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(16,17,24,0.88) 0%, rgba(11,12,16,0.55) 60%, transparent 100%)",
          }}
        />

        {/* Live event connectors only (outer SVG circle & spokes removed for pure clean symmetry!) */}
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 h-full w-full pointer-events-none" aria-hidden="true">
          {/* Live event connectors */}
          {isQuickTrade &&
            positions
              .filter((p) => p.member.alive)
              .map((a, i, arr) =>
                arr.slice(i + 1).map((b) => (
                  <line
                    key={`${a.member.id}_${b.member.id}`}
                    x1={a.nx}
                    y1={a.ny}
                    x2={b.nx}
                    y2={b.ny}
                    stroke="rgba(251,191,36,0.45)"
                    strokeWidth="1.4"
                    className="anim-arc-dash"
                  />
                ))
              )}
          {isChangeCards && pairA && pairB && (
            <>
              <path
                d={`M ${pairA.nx} ${pairA.ny} Q ${CX} ${CY - 40} ${pairB.nx} ${pairB.ny}`}
                fill="none"
                stroke="rgba(232,121,249,0.95)"
                strokeWidth="3"
                className="anim-arc-dash"
              />
              <path
                d={`M ${pairB.nx} ${pairB.ny} Q ${CX} ${CY + 40} ${pairA.nx} ${pairA.ny}`}
                fill="none"
                stroke="rgba(251,191,36,0.92)"
                strokeWidth="2.4"
                className="anim-arc-dash"
              />
            </>
          )}
          {isBlindOut && pairA && pairB && (
            <line
              x1={pairA.nx}
              y1={pairA.ny}
              x2={pairB.nx}
              y2={pairB.ny}
              stroke="rgba(251,146,60,0.95)"
              strokeWidth="3"
              className="anim-arc-dash"
            />
          )}
        </svg>

        {/* Circular Pure-Colour Player Nodes + Outward Radial Name Pills */}
        {positions.map(({ member: m, nx, ny, lx, ly }, idx) => {
          const info = m.spectatorDetails;
          const colour = info?.assignedColour ?? null;
          const meta = colour ? COLOUR_META[colour] : null;
          const isDeadSeat = !m.alive;
          const isTurn = m.alive && !isQuickTrade && m.id === room.currentTurnMemberId;
          const isSelf = m.id === selfId;

          return (
            <div key={m.id}>
              {/* Glowing Circular Node centered dead-on r=100 */}
              <div
                style={{
                  left: `${toPct(nx)}%`,
                  top: `${toPct(ny)}%`,
                  animationDelay: `${idx * 80}ms`,
                  backgroundColor: meta ? meta.hex : "#27272a",
                  borderColor: isTurn ? "#fde047" : isDeadSeat ? "#ff3b5c" : meta?.border ?? "#71717a",
                  boxShadow: isDeadSeat
                    ? "0 0 14px rgba(255,41,77,0.45)"
                    : meta
                    ? isTurn
                      ? `0 0 26px rgba(253,224,71,0.95), 0 0 18px ${meta.glow}`
                      : `0 0 18px ${meta.glow}`
                    : undefined,
                }}
                className={`anim-spectator-node absolute -translate-x-1/2 -translate-y-1/2 flex h-[38px] w-[38px] sm:h-[44px] sm:w-[44px] lg:h-[52px] lg:w-[52px] items-center justify-center rounded-full border-[2.5px] transition-all ${
                  isTurn ? "z-20 ring-2 ring-amber-300/80" : "z-10"
                }`}
              >
                <span
                  className={`font-display text-[13px] sm:text-[15px] lg:text-[18px] font-extrabold tracking-tight text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] tabular-nums leading-none ${
                    isDeadSeat ? "opacity-40" : ""
                  }`}
                >
                  {info ? `${info.ownColourCount}/${info.targetCount}` : "—"}
                </span>

                {/* Crisp crimson X stamp over eliminated players */}
                {isDeadSeat && (
                  <span
                    aria-label="Eliminated"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-black/40"
                  >
                    <X className="h-7 w-7 lg:h-9 lg:w-9 stroke-[4.2] text-[#ff2f55] drop-shadow-[0_0_8px_rgba(255,41,77,1)]" />
                  </span>
                )}
              </div>

              {/* Outward Radial Nickname Pill (placed at r=132 along exact same angle!) */}
              <span
                style={{
                  left: `${toPct(lx)}%`,
                  top: `${toPct(ly)}%`,
                }}
                className={`pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-1.5 py-0.5 font-mono text-[6.5px] sm:text-[7.5px] lg:text-[9px] font-bold uppercase leading-none shadow ${
                  isSelf
                    ? "bg-rose-600 text-white"
                    : isTurn
                    ? "bg-amber-400 text-zinc-950"
                    : isDeadSeat
                    ? "bg-rose-950/90 text-rose-300 border border-rose-500/40"
                    : "bg-black/80 text-zinc-200 border border-white/15"
                }`}
              >
                {isSelf ? "YOU" : m.nickname.slice(0, 8)}
              </span>
            </div>
          );
        })}

        {/* Centered Status Pill inside INNER_R */}
        <div
          className={`pointer-events-none absolute left-1/2 top-1/2 z-10 w-[34%] max-w-[144px] -translate-x-1/2 -translate-y-1/2 rounded-xl border px-2 py-1.5 text-center backdrop-blur-sm ${centerCls}`}
        >
          <span className="flex items-center justify-center gap-1 font-display text-[11px] sm:text-[13px] font-bold uppercase leading-tight">
            <CenterIcon className="h-3 w-3 shrink-0" />
            <span className="truncate">{centerLabel}</span>
          </span>
          {centerSub && (
            <span className="block font-mono text-[7px] sm:text-[8px] font-bold uppercase opacity-90 truncate mt-0.5">
              {centerSub}
            </span>
          )}
        </div>

        {/* Subtle Direction Indicator tucked bottom-right outside halo */}
        <span className="pointer-events-none absolute bottom-1 right-1 font-mono text-[8px] uppercase tracking-wider text-zinc-500">
          {isClockwise ? "CW ↻" : "CCW ↺"}
        </span>
      </div>
    </div>
  );
}
