import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Flame,
  Heart,
  Info,
  Lock,
  Maximize,
  Minimize,
  Repeat2,
  RotateCcw,
  Shield,
  Shuffle,
  Skull,
  Trash2,
  Trophy,
  User,
  Vibrate,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import {
  COLOUR_META,
  CREW_POWERUP_CATALOG,
  IMPOSTER_POWERUP_CATALOG,
  KILL_COUNTDOWN_MS,
  TURN_AUTO_PASS_MS,
  type ClientRoomView,
  type CrewPowerUpType,
  type PowerUpCard,
  type PowerUpType,
} from "@who-are-you/shared";
import { ColourSymbol } from "./ColourSymbol";
import { PowerUpOverlay } from "./PowerUpOverlay";
import { SpectatorCircle } from "./SpectatorCircle";
import { TacticalCircle } from "./TacticalCircle";
import { sfx } from "../lib/sound";
import avatarInUrl from "../assets/images/avatar_in.jpg";
import avatarOutUrl from "../assets/images/avatar_out.jpg";

interface GameBoardProps {
  room: ClientRoomView;
  onPassCard: (cardId: string, targetMemberId?: string) => void;
  onKill: (targetMemberId: string) => void;
  onUsePowerUp: (
    powerUpId: string,
    targetMemberId?: string,
    secondTargetMemberId?: string
  ) => void;
  onHostRemovePowerUp: (targetMemberId: string, powerUpId: string) => void;
  onRematch: () => void;
  onBackToLobby: () => void;
  onOpenAbout: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function powerUpName(p: PowerUpType): string {
  if (p in CREW_POWERUP_CATALOG) {
    return CREW_POWERUP_CATALOG[p as keyof typeof CREW_POWERUP_CATALOG].name;
  }
  return IMPOSTER_POWERUP_CATALOG[p as keyof typeof IMPOSTER_POWERUP_CATALOG].name;
}

function PowerUpGlyph({
  type,
  className = "h-4 w-4 shrink-0",
}: {
  type: PowerUpType;
  className?: string;
}) {
  if (type === "LIFE") return <Heart className={`${className} text-rose-300`} />;
  if (type === "CURSE") return <Flame className={`${className} text-violet-200`} />;
  if (type === "QUICK_TRADE") return <Zap className={`${className} text-amber-300`} />;
  if (type === "IMPENDING_DEATH") return <Skull className={`${className} text-rose-300`} />;
  if (type === "BLIND_OUT") return <Shuffle className={`${className} text-orange-300`} />;
  if (type === "CHANGE_CARDS") return <Repeat2 className={`${className} text-fuchsia-300`} />;
  return <Trash2 className={`${className} text-rose-300`} />;
}

interface DragState {
  cardId: string;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  nearOut: boolean;
}

export function GameBoard({
  room,
  onPassCard,
  onKill,
  onUsePowerUp,
  onHostRemovePowerUp,
  onRematch,
  onBackToLobby,
  onOpenAbout,
}: GameBoardProps) {
  const { self } = room;
  const isCrew = self.role === "CREWMATE";
  const isImposter = self.role === "IMPOSTER";
  const isHostSpectator = self.role === "HOST";
  const isDead = !self.alive && self.role === "CREWMATE";
  const isClockwise = room.settings.passDirection === "CLOCKWISE";
  const dive = room.dumpsterDive;
  const isDiveIntro = dive?.phase === "INTRO_ZOOM";
  const isDiveActive = dive?.phase === "ACTIVE";

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [turnMsLeft, setTurnMsLeft] = useState(TURN_AUTO_PASS_MS);
  const [confirmPw, setConfirmPw] = useState<PowerUpCard | null>(null);
  const [target1, setTarget1] = useState("");
  const [target2, setTarget2] = useState("");
  const [hostModalOpen, setHostModalOpen] = useState(false);

  const [soundMuted, setSoundMuted] = useState(() => sfx.isSoundMuted());
  const [vibOn, setVibOn] = useState(() => sfx.isVibrationEnabled());
  const [vibHint, setVibHint] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hitShake, setHitShake] = useState(false);
  const [resumeNum, setResumeNum] = useState(3);
  const [expiredNotifId, setExpiredNotifId] = useState<string | null>(null);

  const ks = room.killSequence;

  const outBoxRef = useRef<HTMLButtonElement | null>(null);
  const dragMovedRef = useRef(false);
  const lastAnimIdRef = useRef<string | null>(null);
  const prevTurnRef = useRef(false);
  const lastHeartbeatSecRef = useRef<number | null>(null);
  const prevPenaltyRef = useRef(false);

  const serverOffsetRef = useRef(0);
  useEffect(() => {
    serverOffsetRef.current = room.serverNow - Date.now();
  }, [room.serverNow]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    onChange();
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fail silently on restricted browsers (e.g. iPhone Safari)
    }
  };

  useEffect(() => {
    const anim = room.activeAnimation;
    if (!anim) return;
    setExpiredNotifId(null);
    const serverNowEst = Date.now() + serverOffsetRef.current;
    const remaining = Math.max(0, Math.min(3000, anim.endsAt - serverNowEst));
    const tid = setTimeout(() => setExpiredNotifId(anim.id), remaining);
    return () => clearTimeout(tid);
  }, [room.activeAnimation]);

  useEffect(() => {
    const anim = room.activeAnimation;
    if (!anim || anim.id === lastAnimIdRef.current) return;
    lastAnimIdRef.current = anim.id;
    if (anim.type === "LIFE_SAVE") {
      sfx.save();
      setHitShake(true);
      setTimeout(() => setHitShake(false), 380);
    } else if (anim.type === "CURSE_WAVE") {
      sfx.curse();
    } else if (anim.type === "NORMAL_KILL") {
      sfx.kill();
      setHitShake(true);
      setTimeout(() => setHitShake(false), 380);
    } else if (anim.type === "IMPENDING_DEATH") {
      sfx.shatter();
      setHitShake(true);
      setTimeout(() => setHitShake(false), 380);
    } else if (anim.type === "BLIND_OUT" || anim.type === "CHANGE_CARDS") {
      sfx.swap();
    }
  }, [room.activeAnimation]);

  useEffect(() => {
    if (!ks || ks.phase !== "RESUME_COUNTDOWN" || !ks.phaseEndsAt) {
      setResumeNum(3);
      return;
    }
    const update = () => {
      const serverNowEst = Date.now() + serverOffsetRef.current;
      const rem = Math.max(0, (ks.phaseEndsAt ?? 0) - serverNowEst);
      setResumeNum(Math.max(1, Math.min(3, Math.ceil(rem / 1000))));
    };
    update();
    const id = setInterval(update, 80);
    return () => clearInterval(id);
  }, [ks]);

  useEffect(() => {
    if (room.phase === "PLAYING" && self.isMyTurn && !prevTurnRef.current) {
      sfx.yourTurn();
    }
    prevTurnRef.current = self.isMyTurn;
  }, [room.phase, self.isMyTurn]);

  useEffect(() => {
    if (self.penaltyPulseActive && !prevPenaltyRef.current) {
      sfx.penalty();
    }
    prevPenaltyRef.current = self.penaltyPulseActive;
  }, [self.penaltyPulseActive]);

  const killSec = Math.ceil(room.killRemainingMs / 1000);
  useEffect(() => {
    if (
      room.phase === "PLAYING" &&
      !room.killCountdownFrozen &&
      !room.curseActive &&
      killSec > 0 &&
      killSec <= 5
    ) {
      if (lastHeartbeatSecRef.current !== killSec) {
        lastHeartbeatSecRef.current = killSec;
        sfx.heartbeat();
      }
    } else if (killSec > 5 || killSec === 0) {
      lastHeartbeatSecRef.current = null;
    }
  }, [room.phase, room.killCountdownFrozen, room.curseActive, killSec]);

  useEffect(() => {
    if (room.phase !== "PLAYING" || !room.turnDeadlineAt) {
      setTurnMsLeft(0);
      return;
    }
    const update = () => {
      const serverNowEst = Date.now() + serverOffsetRef.current;
      const clamped = Math.max(
        0,
        Math.min(TURN_AUTO_PASS_MS, (room.turnDeadlineAt ?? 0) - serverNowEst)
      );
      setTurnMsLeft(clamped);
    };
    update();
    const id = setInterval(update, 80);
    return () => clearInterval(id);
  }, [room.phase, room.turnDeadlineAt]);

  useEffect(() => {
    if (!selectedCardId) return;
    const ok = isDiveActive
      ? self.dumpsterCards.some((d) => d.id === selectedCardId)
      : self.colourCards.some((c) => c.id === selectedCardId);
    if (!ok) setSelectedCardId(null);
  }, [self.colourCards, self.dumpsterCards, selectedCardId, isDiveActive]);

  const livingCrew = room.members
    .filter((m) => m.isPlaying && m.role === "CREWMATE" && m.alive)
    .sort((a, b) => a.seatIndex - b.seatIndex);
  const myColourMeta = self.assignedColour ? COLOUR_META[self.assignedColour] : null;
  const myMatches = self.assignedColour
    ? self.colourCards.filter((c) => c.colour === self.assignedColour).length
    : 0;

  // Player identity glow around outer viewport border
  const screenBorderStyle = self.penaltyPulseActive
    ? undefined
    : isCrew && myColourMeta && !isDead
    ? { boxShadow: `inset 0 0 0 2.5px ${myColourMeta.border}, inset 0 0 22px ${myColourMeta.glow}` }
    : isImposter
    ? { boxShadow: `inset 0 0 0 2.5px rgba(255,59,92,0.85), inset 0 0 26px rgba(255,29,68,0.34)` }
    : isHostSpectator
    ? { boxShadow: `inset 0 0 0 2.5px rgba(167,139,250,0.7), inset 0 0 22px rgba(139,92,246,0.28)` }
    : undefined;

  // ---------- END-OF-GAME RECAP ----------
  if (room.phase === "ENDED") {
    const crewWon = room.winner === "CREW";
    const recap = room.recap;

    return (
      <div className="flex h-dvh w-full flex-col overflow-y-auto p-3 sm:p-5">
        <PowerUpOverlay
          animation={room.activeAnimation}
          selfId={self.id}
          serverOffsetMs={serverOffsetRef.current}
        />

        <div
          className={`hud-panel mx-auto my-auto w-full max-w-5xl rounded-2xl border p-4 sm:p-6 ${
            crewWon ? "border-amber-400/60 glow-amber" : "border-rose-500/70 glow-red"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-3">
              <Trophy className={`h-9 w-9 ${crewWon ? "text-amber-300" : "text-rose-400"}`} />
              <div>
                <h1
                  className={`font-display text-3xl sm:text-4xl font-bold uppercase tracking-wider leading-none ${
                    crewWon ? "text-amber-200" : "text-rose-300"
                  }`}
                >
                  {crewWon ? "Crew Win!" : "Imposter Wins!"}
                </h1>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-zinc-300">
                  // {room.winReason}
                </p>
              </div>
            </div>

            {recap && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/50 px-3 py-1 text-amber-200">
                  <Clock className="h-3.5 w-3.5" /> {formatDuration(recap.durationMs)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/50 bg-rose-950/50 px-3 py-1 text-rose-200">
                  <Skull className="h-3.5 w-3.5" /> Imp: {recap.imposterNickname}
                </span>
              </div>
            )}
          </div>

          {recap && (
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-white/12 bg-black/45 p-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-amber-300">
                  Crew Progress
                </h2>
                <div className="mt-2 space-y-2">
                  {recap.crewProgress.map((c) => {
                    const meta = c.colour ? COLOUR_META[c.colour] : null;
                    return (
                      <div key={c.memberId} className="rounded-lg border border-white/10 bg-[#12131a]/80 px-2.5 py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 min-w-0">
                            {c.colour && meta && (
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/30"
                                style={{ backgroundColor: meta.hex }}
                              >
                                <ColourSymbol colour={c.colour} className="h-3.5 w-3.5" />
                              </span>
                            )}
                            <div className="min-w-0 leading-tight">
                              <p className={`truncate font-bold ${c.alive ? "text-zinc-100" : "text-zinc-400 line-through"}`}>
                                {c.nickname}
                              </p>
                              <p className="font-mono text-[8.5px] uppercase text-zinc-500">
                                {meta?.label ?? "—"} // {c.alive ? "Alive" : "At death"}
                              </p>
                            </div>
                          </div>
                          <span className="font-display text-base font-bold text-amber-200 tabular-nums">
                            {c.progress}/{c.target}
                          </span>
                        </div>
                        <div className="mt-1.5 flex gap-1.5">
                          {Array.from({ length: Math.max(1, c.target) }).map((_, i) => (
                            <span
                              key={i}
                              className="h-2 flex-1 rounded-full border"
                              style={
                                i < c.progress
                                  ? {
                                      backgroundColor: meta?.hex ?? "#fbbf24",
                                      borderColor: meta?.border ?? "#fde68a",
                                      boxShadow: `0 0 8px ${meta?.glow ?? "rgba(251,191,36,0.4)"}`,
                                    }
                                  : {
                                      backgroundColor: "rgba(12,13,18,0.7)",
                                      borderColor: "rgba(255,255,255,0.2)",
                                    }
                              }
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-white/12 bg-black/45 p-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-rose-300">
                  Eliminations ({recap.kills.length})
                </h2>
                <div className="mt-2 space-y-1.5">
                  {recap.kills.length === 0 ? (
                    <p className="font-mono text-xs text-zinc-500">// Nobody eliminated</p>
                  ) : (
                    recap.kills.map((k) => {
                      const meta = k.colour ? COLOUR_META[k.colour] : null;
                      return (
                        <div
                          key={`${k.order}_${k.victimId}`}
                          className="flex items-center justify-between rounded-lg border border-rose-500/35 bg-rose-950/25 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[10px] font-bold text-rose-400">#{k.order}</span>
                            {k.colour && meta && (
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded"
                                style={{ backgroundColor: meta.hex }}
                              >
                                <ColourSymbol colour={k.colour} className="h-3 w-3" />
                              </span>
                            )}
                            <div className="min-w-0 leading-tight">
                              <p className="truncate font-bold text-rose-100">{k.victimNickname}</p>
                              <p className="font-mono text-[8.5px] uppercase text-rose-300/75">
                                {k.method === "IMPENDING_DEATH" ? "Impending Death" : "Kill"} // {k.progressAtDeath}/{k.targetCount}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-zinc-400">{formatDuration(k.elapsedMs)}</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/12 bg-black/45 p-3">
                <h2 className="font-display text-sm font-bold uppercase tracking-[0.16em] text-violet-300">
                  Power-Ups Used ({recap.powerUpsUsed.length})
                </h2>
                <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {recap.powerUpsUsed.length === 0 ? (
                    <p className="font-mono text-xs text-zinc-500">// None triggered</p>
                  ) : (
                    recap.powerUpsUsed.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-[#12131a]/80 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PowerUpGlyph type={p.powerUp} className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0 leading-tight">
                            <p className="truncate font-bold text-zinc-100">{powerUpName(p.powerUp)}</p>
                            <p className="truncate font-mono text-[8.5px] text-zinc-400">
                              {p.byNickname}
                              {p.targetNickname ? ` → ${p.targetNickname}` : ""}
                              {p.secondTargetNickname ? ` & ${p.secondTargetNickname}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="ml-1 shrink-0 font-mono text-[9px] text-zinc-500">{formatDuration(p.elapsedMs)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {room.isRoomController && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                className="clip-chamfer-sm inline-flex items-center gap-2 bg-gradient-to-r from-amber-400 to-orange-400 px-6 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" /> Rematch (New Imposter)
              </button>
              <button
                type="button"
                onClick={onBackToLobby}
                className="clip-chamfer-sm border border-white/20 bg-zinc-900 px-5 py-2.5 font-display text-sm font-bold uppercase text-zinc-200 hover:border-white/40"
              >
                Back to Lobby
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Decision 1A: IN ALWAYS bottom-left, OUT ALWAYS bottom-right!
  const myIdx = livingCrew.findIndex((m) => m.id === self.id);
  const step = isClockwise ? 1 : -1;
  const outNeighbour =
    myIdx !== -1 && livingCrew.length > 1
      ? livingCrew[(myIdx + step + livingCrew.length) % livingCrew.length]
      : null;
  const inNeighbour =
    myIdx !== -1 && livingCrew.length > 1
      ? livingCrew[(myIdx - step + livingCrew.length) % livingCrew.length]
      : null;

  const getPowerUpAvailability = (pw: PowerUpCard): { usable: boolean; reason?: string } => {
    if (pw.powerUp === "LIFE") return { usable: false, reason: "Auto-saves" };
    if (pw.powerUp === "CURSE") {
      if (room.curseActive) return { usable: false, reason: "Active" };
      if (room.killRemainingMs <= 0) return { usable: false, reason: "Too late" };
      return { usable: true };
    }
    if (pw.powerUp === "QUICK_TRADE") {
      if (room.quickTradeActive) return { usable: false, reason: "Active" };
      if (room.dumpsterDive) return { usable: false, reason: "In dive" };
      return { usable: true };
    }
    if (pw.powerUp === "IMPENDING_DEATH") {
      if (!room.canImpendingDeath) return { usable: false, reason: "At 0:15" };
      return { usable: true };
    }
    if (pw.powerUp === "BLIND_OUT" || pw.powerUp === "CHANGE_CARDS") {
      if (room.curseActive) return { usable: false, reason: "Chained" };
      if (livingCrew.length < 2) return { usable: false, reason: "Need 2" };
      return { usable: true };
    }
    if (room.curseActive) return { usable: false, reason: "Chained" };
    if (self.powerUps.some((p) => p.powerUp !== "DUMPSTER_DIVE")) {
      return { usable: false, reason: "Use others" };
    }
    if (room.dumpsterDive) return { usable: false, reason: "Active" };
    return { usable: true };
  };

  const openPowerUpConfirm = (pw: PowerUpCard) => {
    if (!getPowerUpAvailability(pw).usable) return;
    setTarget1(livingCrew[0]?.id ?? "");
    setTarget2(livingCrew[1]?.id ?? "");
    setConfirmPw(pw);
  };

  const submitConfirmedPowerUp = () => {
    if (!confirmPw) return;
    const t = confirmPw.powerUp;
    if (t === "IMPENDING_DEATH" || t === "DUMPSTER_DIVE") {
      if (!target1) return;
      onUsePowerUp(confirmPw.id, target1);
    } else if (t === "BLIND_OUT" || t === "CHANGE_CARDS") {
      if (!target1 || !target2 || target1 === target2) return;
      onUsePowerUp(confirmPw.id, target1, target2);
    } else {
      onUsePowerUp(confirmPw.id);
    }
    setConfirmPw(null);
  };

  const pw1 = self.powerUps[0] ?? null;
  const pw2 = self.powerUps[1] ?? null;
  const extraPwList = self.powerUps.slice(2);
  const hasUsablePowerUp = self.powerUps.some(
    (pw) => getPowerUpAvailability(pw).usable && !isDiveIntro && !isDead
  );

  // Non-interrupting notification guard: NEVER replaces dock if player has an immediately usable power-up!
  const activeNotif =
    room.activeAnimation && expiredNotifId !== room.activeAnimation.id
      ? room.activeAnimation
      : null;
  const showDockNotification = Boolean(activeNotif && !hasUsablePowerUp && !confirmPw);

  const isNearOutBox = (clientX: number, clientY: number) => {
    const el = outBoxRef.current;
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const pad = 44;
    return (
      clientX >= r.left - pad &&
      clientX <= r.right + pad &&
      clientY >= r.top - pad &&
      clientY <= r.bottom + pad
    );
  };

  const handleCardDown = (e: React.PointerEvent<HTMLButtonElement>, cardId: string) => {
    if (isDiveIntro || (!room.quickTradeActive && !self.isMyTurn) || !isCrew || isDead) return;
    dragMovedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ cardId, startX: e.clientX, startY: e.clientY, dx: 0, dy: 0, nearOut: false });
  };

  const handleCardMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) dragMovedRef.current = true;
    setDrag({ ...drag, dx, dy, nearOut: isNearOutBox(e.clientX, e.clientY) });
  };

  const handleCardUp = (cardId: string) => {
    const active = drag;
    setDrag(null);
    if (!active) return;

    if (dragMovedRef.current && active.nearOut && !room.quickTradeActive) {
      sfx.pass();
      onPassCard(cardId);
      setSelectedCardId(null);
      return;
    }

    if (!dragMovedRef.current) {
      if (room.quickTradeActive) {
        setSelectedCardId((prev) => (prev === cardId ? null : cardId));
      } else {
        sfx.pass();
        onPassCard(cardId);
        setSelectedCardId(null);
      }
    }
  };

  // TopTimerBar capsule SVG arc geometry (exact Google-AI-Studio math!)
  const ratio = Math.max(0, Math.min(1, room.killRemainingMs / KILL_COUNTDOWN_MS));
  const isUrgent = room.killRemainingMs <= 5000 && !room.curseActive;
  const pillPath = "M 80 6 H 130 A 26 26 0 0 1 130 58 H 30 A 26 26 0 0 1 30 6 Z";
  const pathLen = 364;
  const dashOffset = pathLen * (1 - ratio);

  const teamRemaining = room.crewTeamPowerUpsRemaining;
  const targetTotal = Math.max(1, room.roundCrewCount || 4);

  const handItems = isDiveActive
    ? self.dumpsterCards.map((d) => ({ id: d.id, kind: "DUMPSTER" as const }))
    : self.colourCards.map((c) => ({ id: c.id, kind: "COLOUR" as const, colour: c.colour }));

  // Render helper for split PowerUpModule slots (left = red chamfer, right = violet chamfer)
  const renderSlotButton = (pw: PowerUpCard, side: "left" | "right" | "full") => {
    const avail = getPowerUpAvailability(pw);
    const chained = room.curseActive && isImposter && pw.powerUp !== "IMPENDING_DEATH";
    const isLethal = pw.powerUp === "IMPENDING_DEATH" && avail.usable;
    const isPassiveLife = pw.powerUp === "LIFE";
    const statusText = chained
      ? "// Chained"
      : isPassiveLife
      ? "// Saves You"
      : avail.usable
      ? "// Ready"
      : `// ${avail.reason ?? "Locked"}`;

    const clipClass =
      side === "left"
        ? "clip-chamfer-left pl-4 pr-3"
        : side === "right"
        ? "clip-chamfer-right pl-3 pr-4"
        : "clip-chamfer-sm px-5 items-center text-center";

    const colorClass = isLethal
      ? "bg-gradient-to-r from-[#4b101d]/95 via-[#6e1427]/95 to-[#4b101d]/95 border-[#ff3b5c] anim-ready-glow"
      : isPassiveLife
      ? "bg-gradient-to-r from-[#2c1220]/95 via-[#301627]/95 to-[#21132a]/95 border-rose-400/65 shadow-[0_0_20px_rgba(244,63,94,0.26)]"
      : side === "right"
      ? avail.usable
        ? "bg-gradient-to-l from-[#2c2155]/95 to-[#22173e]/95 border-[#a78bfa] shadow-[0_0_24px_rgba(139,92,246,0.38)] hover:brightness-110"
        : "bg-[#15141a]/88 border-white/15 opacity-75"
      : avail.usable
      ? "bg-gradient-to-r from-[#2c121a]/95 to-[#22101d]/95 border-[#ff3b5c]/80 shadow-[0_0_22px_rgba(255,29,68,0.30)] hover:brightness-110"
      : "bg-[#15141a]/88 border-white/15 opacity-75";

    return (
      <button
        key={pw.id}
        type="button"
        disabled={!avail.usable || isDiveIntro || isDead}
        onClick={() => openPowerUpConfirm(pw)}
        className={`group relative ${clipClass} flex flex-col justify-center py-1.5 lg:py-2 text-left border transition-all duration-150 cursor-pointer disabled:cursor-not-allowed active:scale-[0.98] ${colorClass}`}
      >
        {side !== "right" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-4 right-2 h-[2px] bg-gradient-to-r from-[#ff3b5c]/90 via-[#ff3b5c]/50 to-transparent"
          />
        )}
        {side !== "left" && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-2 right-4 h-[2px] bg-gradient-to-l from-[#8b5cf6]/95 via-[#8b5cf6]/50 to-transparent"
          />
        )}
        <span className="font-display text-[8px] lg:text-[9px] font-semibold tracking-[0.09em] text-zinc-300/85 uppercase leading-none">
          Power-Up:
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 font-display text-[15px] sm:text-[16px] lg:text-[19px] font-bold tracking-[0.05em] text-white uppercase leading-none truncate">
          {chained ? (
            <Lock className="h-3.5 w-3.5 shrink-0 text-violet-300" />
          ) : (
            <PowerUpGlyph type={pw.powerUp} className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">{powerUpName(pw.powerUp)}</span>
        </span>
        <span
          className={`mt-0.5 font-mono text-[8.5px] lg:text-[9.5px] tracking-[0.05em] uppercase whitespace-nowrap ${
            isLethal
              ? "text-amber-200 font-bold"
              : isPassiveLife
              ? "text-rose-200"
              : avail.usable
              ? side === "right"
                ? "text-violet-200"
                : "text-amber-300"
              : "text-zinc-400"
          }`}
        >
          {statusText}
        </span>
      </button>
    );
  };

  return (
    <div
      style={screenBorderStyle}
      className={`relative flex h-dvh w-full flex-col overflow-hidden transition-shadow ${
        self.penaltyPulseActive ? "anim-penalty-border" : ""
      } ${hitShake ? "anim-hit-shake" : ""}`}
    >
      {/* Decision 3A: Full-screen flash ONLY for Kill, Impending Death, Life Save & Curse */}
      <PowerUpOverlay
        animation={room.activeAnimation}
        selfId={self.id}
        serverOffsetMs={serverOffsetRef.current}
      />

      {vibHint && (
        <div className="fixed left-1/2 top-16 z-50 w-[90%] max-w-md -translate-x-1/2 rounded-xl border border-violet-400/70 bg-zinc-950/95 px-3.5 py-2 text-center font-mono text-[10px] font-bold text-violet-100 shadow-2xl">
          {vibHint}
        </div>
      )}

      {/* === 0s KILL SEQUENCE ZOOM OVERLAY === */}
      {ks && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#06060b]/94 p-4 backdrop-blur-md">
          {(() => {
            const ringMembers = room.members
              .filter((m) => {
                if (!m.isPlaying || m.role !== "CREWMATE") return false;
                if (ks.phase === "RESUME_COUNTDOWN") return m.alive;
                return m.alive || m.id === ks.targetMemberId;
              })
              .sort((a, b) => a.seatIndex - b.seatIndex);

            const ringSize =
              ks.phase === "RESUME_COUNTDOWN"
                ? Math.max(190, Math.min(260, 150 + ringMembers.length * 22))
                : 286;
            const radiusPct = ks.phase === "RESUME_COUNTDOWN" ? 39 : 43;

            return (
              <>
                <p
                  className={`mb-2 font-display text-base font-bold uppercase tracking-[0.2em] ${
                    ks.phase === "RESUME_COUNTDOWN"
                      ? "text-amber-300"
                      : ks.savedByLife
                      ? "text-emerald-300"
                      : "text-rose-400"
                  }`}
                >
                  {ks.phase === "WAITING_FOR_KILL"
                    ? isImposter
                      ? "Time's Up — Tap a Crewmate to Kill"
                      : "0:00 — Cards Paused // Imposter Choosing"
                    : ks.phase === "MARK_X"
                    ? ks.savedByLife
                      ? `${ks.targetNickname} — Saved by Life!`
                      : `${ks.targetNickname} Eliminated!`
                    : "Circle Tightening — Resuming In..."}
                </p>

                <div
                  className="relative transition-all duration-700 ease-in-out"
                  style={{ width: ringSize, height: ringSize }}
                >
                  <div
                    className={`absolute inset-4 rounded-full border-2 border-dashed transition-all duration-700 ${
                      ks.phase === "RESUME_COUNTDOWN"
                        ? "border-amber-400/75"
                        : "border-rose-500/70"
                    }`}
                  />

                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                    {ks.phase === "RESUME_COUNTDOWN" ? (
                      <span
                        key={resumeNum}
                        className="block font-display text-7xl font-bold text-amber-300 drop-shadow-[0_0_24px_rgba(251,191,36,0.75)] anim-count-pop"
                      >
                        {resumeNum}
                      </span>
                    ) : (
                      <Skull className="mx-auto h-11 w-11 text-rose-500/85 anim-heartbeat" />
                    )}
                  </div>

                  {ringMembers.map((m, idx) => {
                    const angle =
                      (idx / Math.max(1, ringMembers.length)) * Math.PI * 2 - Math.PI / 2;
                    const x = 50 + Math.cos(angle) * radiusPct;
                    const y = 50 + Math.sin(angle) * radiusPct;
                    const isMarked = ks.phase === "MARK_X" && ks.targetMemberId === m.id;
                    const clickable = isImposter && ks.phase === "WAITING_FOR_KILL";

                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!clickable}
                        onClick={() => clickable && onKill(m.id)}
                        style={{ left: `${x}%`, top: `${y}%` }}
                        className={`clip-chamfer-sm absolute -translate-x-1/2 -translate-y-1/2 min-w-[78px] border-2 px-3 py-2 text-center font-display text-sm font-bold uppercase shadow-xl transition-all duration-500 ${
                          isMarked && !ks.savedByLife
                            ? "border-rose-400 bg-rose-950/90 text-rose-100 scale-110 z-20"
                            : isMarked && ks.savedByLife
                            ? "border-emerald-400 bg-emerald-950/90 text-emerald-100 scale-110 z-20"
                            : clickable
                            ? "border-rose-400/85 bg-zinc-900 text-zinc-100 hover:bg-rose-600 hover:text-white hover:scale-105 cursor-pointer"
                            : "border-zinc-700 bg-zinc-900/95 text-zinc-200 cursor-default"
                        }`}
                      >
                        <span className="block truncate max-w-[76px]">{m.nickname}</span>
                        {isMarked && !ks.savedByLife && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <X className="h-14 w-14 stroke-[4.5] text-rose-500 drop-shadow-[0_0_16px_rgba(255,41,77,0.95)] anim-x-slam" />
                          </span>
                        )}
                        {isMarked && ks.savedByLife && (
                          <span className="pointer-events-none absolute -top-2 -right-2 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[8px] font-black text-zinc-950">
                            SAVED
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* === POWER-UP CONFIRM MODAL === */}
      {confirmPw && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setConfirmPw(null)}
        >
          <div
            className={`hud-panel w-full max-w-md rounded-2xl border-2 p-5 shadow-2xl ${
              isImposter ? "border-rose-500/80 glow-red" : "border-violet-400/80 glow-purple"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <PowerUpGlyph type={confirmPw.powerUp} className="h-5 w-5" />
                <h3 className="font-display text-xl font-bold uppercase tracking-wider text-zinc-100">
                  Use {powerUpName(confirmPw.powerUp)}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPw(null)}
                className="rounded-lg border border-white/15 p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs text-zinc-300">
              {confirmPw.powerUp in CREW_POWERUP_CATALOG
                ? CREW_POWERUP_CATALOG[confirmPw.powerUp as keyof typeof CREW_POWERUP_CATALOG].summary
                : IMPOSTER_POWERUP_CATALOG[confirmPw.powerUp as keyof typeof IMPOSTER_POWERUP_CATALOG].summary}
            </p>

            {(confirmPw.powerUp === "IMPENDING_DEATH" ||
              confirmPw.powerUp === "DUMPSTER_DIVE" ||
              confirmPw.powerUp === "BLIND_OUT" ||
              confirmPw.powerUp === "CHANGE_CARDS") && (
              <div className="mt-3 space-y-2.5">
                <div>
                  <p className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-zinc-400">
                    {confirmPw.powerUp === "DUMPSTER_DIVE" ? "PICK TARGET:" : "TARGET 1:"}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {livingCrew.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTarget1(m.id)}
                        className={`clip-chamfer-sm border px-3 py-2 font-display text-sm font-bold uppercase ${
                          target1 === m.id
                            ? "border-rose-400 bg-rose-600/40 text-white"
                            : "border-white/15 bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        {m.nickname}
                      </button>
                    ))}
                  </div>
                </div>
                {(confirmPw.powerUp === "BLIND_OUT" || confirmPw.powerUp === "CHANGE_CARDS") && (
                  <div>
                    <p className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-zinc-400">
                      TARGET 2:
                    </p>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {livingCrew
                        .filter((m) => m.id !== target1)
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTarget2(m.id)}
                            className={`clip-chamfer-sm border px-3 py-2 font-display text-sm font-bold uppercase ${
                              target2 === m.id
                                ? "border-amber-300 bg-amber-400/25 text-amber-100"
                                : "border-white/15 bg-zinc-900 text-zinc-300"
                            }`}
                          >
                            {m.nickname}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmPw(null)}
                className="clip-chamfer-sm flex-1 border border-white/15 py-2 font-display text-sm font-bold uppercase text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitConfirmedPowerUp}
                className={`clip-chamfer-sm flex-1 py-2 font-display text-sm font-bold uppercase tracking-wider text-white ${
                  isImposter ? "bg-rose-600 hover:bg-rose-500" : "bg-violet-600 hover:bg-violet-500"
                }`}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === FRIENDS-MODE HOST ANTI-TALKING DRAWER === */}
      {hostModalOpen && room.hostCrewPowerUps && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setHostModalOpen(false)}
        >
          <div
            className="hud-panel w-full max-w-lg rounded-2xl border-2 border-amber-400/70 p-5 glow-amber"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <h3 className="font-display text-lg font-bold uppercase tracking-wider text-amber-200">
                Host: Remove Crew Power-Up (Talking)
              </h3>
              <button
                type="button"
                onClick={() => setHostModalOpen(false)}
                className="rounded-lg border border-white/15 p-1 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
              {room.hostCrewPowerUps.map((entry) => (
                <div
                  key={entry.memberId}
                  className="flex items-center justify-between rounded-lg border border-white/10 bg-black/45 px-3 py-2"
                >
                  <span className="text-xs font-bold text-zinc-100">{entry.nickname}</span>
                  <div className="flex flex-wrap gap-1">
                    {entry.powerUps.length === 0 ? (
                      <span className="font-mono text-[10px] text-zinc-500">None</span>
                    ) : (
                      entry.powerUps.map((pw) => (
                        <button
                          key={pw.id}
                          type="button"
                          onClick={() => onHostRemovePowerUp(entry.memberId, pw.id)}
                          className="rounded border border-rose-500/60 bg-rose-950/60 px-2 py-1 font-mono text-[9.5px] font-bold uppercase text-rose-200 hover:bg-rose-600"
                        >
                          Remove {powerUpName(pw.powerUp)}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* === EXACT GOOGLE-AI-STUDIO TopTimerBar === */}
      <header className="relative w-full pt-1.5 pb-0.5 px-3 sm:px-6 select-none z-20 shrink-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-3 right-3 sm:left-6 sm:right-6 top-[26px] h-px bg-gradient-to-r from-white/30 via-white/20 to-white/25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none hidden sm:block absolute left-6 top-0 h-[26px] w-px bg-white/30"
        />

        <div className="relative flex items-start justify-between gap-3">
          {/* Far-left quiet brand & silence cue */}
          <div className="flex items-center gap-2 pt-0.5 min-w-0">
            <span className="font-display text-xs sm:text-sm font-bold tracking-[0.14em] text-white/90 uppercase whitespace-nowrap shrink-0">
              Who Are You?
            </span>
            <span className="hidden md:inline font-mono text-[10px] text-zinc-400 uppercase whitespace-nowrap">
              · {isImposter ? "Imposter" : isDead ? "Spectator" : "No talking"}
            </span>
          </div>

          {/* Center Capsule Countdown Timer with live SVG progress arc */}
          <div className="relative flex flex-col items-center -mt-1 shrink-0">
            <div className="relative flex items-center justify-center w-[138px] h-[52px] sm:w-[152px] sm:h-[58px]">
              <div className="absolute inset-[4px] rounded-full bg-gradient-to-b from-[#17191f] to-[#0d0e13] border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.85)]" />
              <svg viewBox="0 0 160 64" className="absolute inset-0 w-full h-full overflow-visible pointer-events-none" aria-hidden="true">
                <path d={pillPath} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="3.5" />
                <path
                  d={pillPath}
                  fill="none"
                  stroke={room.curseActive ? "#a78bfa" : isUrgent ? "#ff294d" : "#c8cbd4"}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={pathLen}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset,stroke] duration-200"
                  style={{
                    filter: room.curseActive
                      ? "drop-shadow(0 0 8px rgba(167,139,250,0.85))"
                      : isUrgent
                      ? "drop-shadow(0 0 8px rgba(255,41,77,0.85))"
                      : "drop-shadow(0 0 6px rgba(220,225,235,0.35))",
                  }}
                />
              </svg>
              <span
                className={`relative font-display font-bold text-[30px] sm:text-[34px] leading-none tracking-[0.04em] tabular-nums ${
                  room.curseActive ? "text-violet-200" : isUrgent ? "text-[#ff3b5c]" : "text-zinc-100"
                }`}
              >
                {formatTimer(room.killRemainingMs)}
              </span>
            </div>

            <span className="mt-0.5 font-display text-[9.5px] font-semibold tracking-[0.14em] text-zinc-300/90 uppercase whitespace-nowrap">
              {room.curseActive
                ? `Cursed · +${Math.ceil(room.curseRemainingMs / 1000)}s`
                : room.quickTradeActive
                ? `Quick Trade · ${Math.ceil(room.quickTradeRemainingMs / 1000)}s`
                : room.killCountdownFrozen
                ? "Timer Paused"
                : killSec === 0
                ? "Kill Window Open"
                : "Time Remaining"}
            </span>
          </div>

          {/* Far-right subtle utility icons */}
          <div className="flex items-center gap-0.5 pt-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundMuted(sfx.toggleSound())}
              className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                soundMuted ? "text-zinc-500 hover:bg-white/10" : "text-amber-300 hover:bg-white/10"
              }`}
              title={soundMuted ? "Unmute sound" : "Mute sound"}
            >
              {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                const enabled = sfx.toggleVibration();
                setVibOn(enabled);
                if (enabled) {
                  const reason = sfx.getVibrationBlockedReason();
                  if (reason) {
                    setVibHint(reason);
                    setTimeout(() => setVibHint(null), 4500);
                  }
                }
              }}
              className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                vibOn ? "text-violet-300 hover:bg-white/10" : "text-zinc-500 hover:bg-white/10"
              }`}
              title={vibOn ? "Turn vibration off" : "Turn vibration on"}
            >
              <Vibrate className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-300 hover:bg-white/10 hover:text-white transition"
              title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onOpenAbout}
              className="hidden sm:flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white transition"
              title="About"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {room.isRoomController && room.settings.mode === "FRIENDS" && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                className="ml-1 rounded border border-amber-400/70 bg-amber-400/15 px-1.5 py-0.5 font-mono text-[8.5px] font-bold uppercase text-amber-200"
              >
                Host
              </button>
            )}
          </div>
        </div>
      </header>

      {/* === SPECTATOR MODE: Centered Pure-Colour Circle === */}
      {isDead ? (
        <main className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden">
          <SpectatorCircle room={room} selfId={self.id} turnMsLeft={turnMsLeft} />
        </main>
      ) : (
      /* === 3-COLUMN NATURAL RESPONSIVE GOOGLE-AI-STUDIO PLAYFIELD === */
      <main className="relative flex-1 min-h-0 px-2.5 sm:px-4 lg:px-7 pb-1.5 grid grid-cols-[172px_1fr_172px] sm:grid-cols-[192px_1fr_192px] lg:grid-cols-[296px_1fr_296px] gap-2 sm:gap-3 lg:gap-5 items-stretch overflow-hidden">
        {/* LEFT COLUMN: Always-On Reactive Turn/Event Ring + Bottom-Left NEIGHBOR: IN */}
        <div className="flex flex-col justify-between gap-1.5 lg:gap-3 min-h-0 overflow-hidden z-10">
          <div className="min-h-0 flex-1 max-h-[226px] lg:max-h-[410px]">
            <TacticalCircle
              room={room}
              selfId={self.id}
              turnMsLeft={turnMsLeft}
              quickTradeSelectable={Boolean(room.quickTradeActive && selectedCardId && isCrew && !isDead)}
              onSelectQuickTradeTarget={(targetId) => {
                if (!selectedCardId) return;
                sfx.pass();
                onPassCard(selectedCardId, targetId);
                setSelectedCardId(null);
              }}
            />
          </div>

          {/* Symmetrical Bottom-Left Neighbor IN (Decision 1A: fixed left!) */}
          {!isImposter && (
            <div className={`relative shrink-0 select-none ${isDiveIntro ? "opacity-30 pointer-events-none" : ""}`}>
              <div className="relative flex items-center justify-between px-2.5 pb-0.5">
                <span className="font-display text-[10px] lg:text-[12px] font-bold tracking-[0.08em] uppercase text-[#f5d07a]">
                  Neighbor: In
                </span>
                <span className="font-mono text-[8px] text-amber-200/80 uppercase flex items-center gap-0.5">
                  {isClockwise ? <ArrowRight className="w-2.5 h-2.5" /> : <ArrowLeft className="w-2.5 h-2.5" />}
                </span>
              </div>
              <div
                className="relative p-[1.5px] clip-neighbor-in"
                style={{
                  background: "linear-gradient(135deg, rgba(251,191,36,0.95) 0%, rgba(217,119,6,0.45) 45%, rgba(251,191,36,0.88) 100%)",
                  boxShadow: "0 0 18px rgba(245,158,11,0.22)",
                }}
              >
                <div className="relative flex items-center gap-2 px-2.5 py-1.5 lg:px-3.5 lg:py-2.5 clip-neighbor-in bg-gradient-to-b from-[#23211b]/95 to-[#161517]/95">
                  <div className="relative w-7 h-7 lg:w-10 lg:h-10 rounded-full overflow-hidden border border-white/25 bg-[#121318] shrink-0 flex items-center justify-center">
                    <img
                      src={avatarInUrl}
                      alt="Incoming neighbor"
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                    />
                    <User className="w-3.5 h-3.5 text-zinc-300 absolute -z-0" />
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="font-display text-[14px] lg:text-[18px] font-bold tracking-[0.04em] text-white truncate">
                      @{inNeighbour?.nickname ?? "—"}
                    </p>
                    <p className="font-mono text-[7px] lg:text-[8.5px] tracking-[0.04em] text-zinc-300/85 uppercase truncate">
                      Incoming // Ready
                    </p>
                  </div>
                  {self.lastIncoming && (
                    self.lastIncoming.kind === "DUMPSTER" ? (
                      <span className="shrink-0 rounded bg-rose-600 px-1 py-0.5 font-mono text-[6.5px] font-bold uppercase text-white">
                        D
                      </span>
                    ) : self.lastIncoming.colour ? (
                      <span
                        className="inline-flex shrink-0 items-center justify-center w-5 h-6 lg:w-6 lg:h-7 rounded border border-white/35"
                        style={{ backgroundColor: COLOUR_META[self.lastIncoming.colour].hex }}
                      >
                        <ColourSymbol colour={self.lastIncoming.colour} className="w-3 h-3" />
                      </span>
                    ) : null
                  )}
                </div>
              </div>
              <span aria-hidden="true" className="pointer-events-none absolute top-[16px] right-0 w-12 h-[2px] bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 w-12 h-[2px] bg-amber-300/85 shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
            </div>
          )}
        </div>

        {/* CENTER COLUMN: Exact PowerUpModule + Giant Fanned Cards (or Imposter Kill Deck) */}
        <div className="flex flex-col items-center justify-between min-h-0 pt-0.5 z-20">
          {/* EXACT Google-AI-Studio Split Chamfered PowerUpModule */}
          <div className="relative z-30 flex flex-col items-center w-full max-w-[430px] mx-auto select-none shrink-0">
            <div className="relative flex items-center justify-center w-full mb-1 px-6">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-white/25 to-white/35" />
              <span className="px-2.5 font-display text-[10px] font-semibold tracking-[0.14em] text-zinc-300/90 uppercase whitespace-nowrap">
                {showDockNotification
                  ? "// Alert"
                  : self.powerUps.length === 0
                  ? "Team Power-Ups"
                  : self.powerUps.length === 1
                  ? "Slot 1"
                  : "Slot 1 / Slot 2"}
              </span>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent via-white/25 to-white/35" />
            </div>

            {showDockNotification && activeNotif ? (
              <div
                key={activeNotif.id}
                className={`anim-notif-in clip-chamfer-sm flex h-[66px] w-full items-center justify-center gap-2 border px-4 font-display text-base font-bold uppercase tracking-wider shadow-xl ${
                  activeNotif.type === "LIFE_SAVE"
                    ? "border-emerald-300 bg-emerald-950/92 text-emerald-100"
                    : activeNotif.type === "CURSE_WAVE"
                    ? "border-violet-300 bg-violet-950/92 text-violet-100"
                    : activeNotif.type === "NORMAL_KILL" || activeNotif.type === "IMPENDING_DEATH"
                    ? "border-rose-400 bg-rose-950/92 text-rose-100"
                    : activeNotif.type === "BLIND_OUT"
                    ? "border-orange-300 bg-orange-950/92 text-orange-100"
                    : activeNotif.type === "CHANGE_CARDS"
                    ? "border-fuchsia-300 bg-fuchsia-950/92 text-fuchsia-100"
                    : "border-amber-300 bg-amber-950/92 text-amber-100"
                }`}
              >
                {activeNotif.type === "LIFE_SAVE" ? (
                  <Heart className="h-4 w-4 shrink-0 fill-rose-400 text-rose-300" />
                ) : activeNotif.type === "CURSE_WAVE" ? (
                  <Flame className="h-4 w-4 shrink-0 text-violet-300" />
                ) : activeNotif.type === "CHANGE_CARDS" ? (
                  <Repeat2 className="h-4 w-4 shrink-0 text-fuchsia-300" />
                ) : activeNotif.type === "BLIND_OUT" ? (
                  <Shuffle className="h-4 w-4 shrink-0 text-orange-300" />
                ) : activeNotif.type === "QUICK_TRADE_OPEN" ? (
                  <Zap className="h-4 w-4 shrink-0 text-amber-300" />
                ) : (
                  <Skull className="h-4 w-4 shrink-0 text-rose-300" />
                )}
                <span className="truncate">{activeNotif.label}</span>
              </div>
            ) : self.powerUps.length === 0 ? (
              <div className="clip-chamfer-sm flex h-[66px] w-full items-center justify-center gap-2 border border-violet-400/35 bg-gradient-to-r from-[#201218]/92 via-[#1c1428]/92 to-[#19162d]/92 px-3 shadow-[0_0_20px_rgba(139,92,246,0.16)]">
                {teamRemaining ? (
                  <>
                    <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-zinc-300 shrink-0">
                      Team Remaining ({teamRemaining.total}):
                    </span>
                    {teamRemaining.total === 0 ? (
                      <span className="font-mono text-[10px] text-zinc-400 uppercase">None Left</span>
                    ) : (
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        {(Object.entries(teamRemaining.counts) as Array<[CrewPowerUpType, number]>).map(
                          ([type, count]) => (
                            <span
                              key={type}
                              className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/45 px-2 py-1 font-mono text-[10px] font-bold text-zinc-100"
                            >
                              <PowerUpGlyph type={type} className="h-3.5 w-3.5" />
                              <span>×{count}</span>
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                    // No Power-Ups Remaining
                  </span>
                )}
              </div>
            ) : self.powerUps.length === 1 && pw1 ? (
              <div className="w-full min-h-[68px] flex">{renderSlotButton(pw1, "full")}</div>
            ) : (
              /* Clean split Slot 1 / Slot 2 without center arrows */
              <div className="relative grid grid-cols-2 gap-2.5 items-stretch w-full min-h-[72px]">
                {pw1 && renderSlotButton(pw1, "left")}
                {pw2 && renderSlotButton(pw2, "right")}
              </div>
            )}

            {/* Overflow power-ups (3rd+): shown for Imposter OR solo human Crewmate with bots! */}
            {!isImposter && extraPwList.length > 0 && (
              <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                {extraPwList.map((pw) => {
                  const avail = getPowerUpAvailability(pw);
                  const isPassive = pw.powerUp === "LIFE";
                  return (
                    <button
                      key={pw.id}
                      type="button"
                      disabled={!avail.usable || isDiveIntro || isDead}
                      onClick={() => openPowerUpConfirm(pw)}
                      className={`clip-chamfer-sm inline-flex items-center gap-1 border px-2.5 py-0.5 font-display text-[11px] font-bold uppercase transition ${
                        avail.usable
                          ? "border-violet-400 bg-[#2c2155]/90 text-violet-100 hover:brightness-110"
                          : isPassive
                          ? "border-rose-400/65 bg-[#301627]/90 text-rose-100"
                          : "border-white/15 bg-[#15141a] text-zinc-400 opacity-70 cursor-not-allowed"
                      }`}
                    >
                      <PowerUpGlyph type={pw.powerUp} className="h-3 w-3" />
                      <span>{powerUpName(pw.powerUp)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Center Main Action Zone: Giant Fanned Glass Cards (Crew) OR Kill Deck (Imposter) */}
          {isImposter ? (
            <div className="w-full max-w-[460px] my-auto flex flex-col items-center gap-2">
              <div className="hud-panel w-full rounded-2xl border border-rose-500/45 p-3.5 shadow-[0_16px_38px_rgba(0,0,0,0.68)]">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-[0.12em] text-rose-200">
                    {room.curseActive ? <Lock className="h-4 w-4 text-violet-300" /> : <Skull className="h-4 w-4 text-rose-400" />}
                    {room.curseActive
                      ? "Chained by Curse — Impending Death Only"
                      : room.canNormalKill
                      ? "Tap a Crewmate to Eliminate"
                      : `Kill Unlocks in ${killSec}s`}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {livingCrew.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!room.canNormalKill}
                      onClick={() => onKill(m.id)}
                      className={`clip-chamfer-sm flex items-center justify-between border px-3 py-2.5 font-display text-base font-bold uppercase transition active:scale-95 ${
                        room.canNormalKill
                          ? "border-rose-400 bg-gradient-to-r from-[#4b101d] to-[#2c121a] text-white shadow-[0_0_16px_rgba(255,29,68,0.35)] hover:bg-rose-600 cursor-pointer"
                          : "border-white/12 bg-[#14151c]/80 text-zinc-400 cursor-not-allowed"
                      }`}
                    >
                      <span className="truncate">{m.nickname}</span>
                      <Skull className={`h-3.5 w-3.5 shrink-0 ${room.canNormalKill ? "text-rose-200" : "text-zinc-600"}`} />
                    </button>
                  ))}
                </div>
              </div>

              {extraPwList.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {extraPwList.map((pw) => {
                    const avail = getPowerUpAvailability(pw);
                    return (
                      <button
                        key={pw.id}
                        type="button"
                        disabled={!avail.usable}
                        onClick={() => openPowerUpConfirm(pw)}
                        className={`clip-chamfer-sm inline-flex items-center gap-1.5 border px-3.5 py-1.5 font-display text-sm font-bold uppercase transition ${
                          avail.usable
                            ? "border-violet-400 bg-[#2c2155]/90 text-violet-100 hover:brightness-110"
                            : "border-white/12 bg-[#15141a] text-zinc-500 opacity-65 cursor-not-allowed"
                        }`}
                      >
                        <PowerUpGlyph type={pw.powerUp} className="h-3.5 w-3.5" />
                        <span>{powerUpName(pw.powerUp)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : isDead ? (
            <div className="hud-panel my-auto rounded-2xl border border-rose-500/45 px-6 py-4 text-center">
              <p className="font-display text-xl font-bold uppercase tracking-wider text-rose-300">
                Eliminated — Spectator Mode
              </p>
              <p className="mt-1 font-mono text-[10px] text-zinc-400 uppercase">
                // Power-ups lost · Stay silent
              </p>
            </div>
          ) : isHostSpectator ? (
            <div className="hud-panel my-auto rounded-2xl border border-violet-400/50 px-6 py-4 text-center">
              <p className="font-display text-xl font-bold uppercase tracking-wider text-violet-200">
                Friends Mode — Host Console
              </p>
              <p className="mt-1 font-mono text-[10px] text-zinc-400 uppercase">
                // Tap Host top-right if someone speaks
              </p>
            </div>
          ) : (
            <div
              className={`relative flex flex-1 min-h-0 w-full flex-col items-center justify-end pb-1 transition-opacity duration-300 ${
                isDiveIntro ? "pointer-events-none opacity-25" : "opacity-100"
              }`}
            >
              {/* Ambient glowing aura behind fanned cards */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 bottom-8 -translate-x-1/2 w-[300px] h-[200px] rounded-full blur-3xl animate-glow-breathe"
                style={{
                  background: isDiveActive
                    ? "radial-gradient(circle, rgba(255,29,68,0.48) 0%, transparent 72%)"
                    : `radial-gradient(circle, ${myColourMeta?.glow ?? "rgba(255,29,68,0.38)"} 0%, transparent 72%)`,
                  opacity: 0.6,
                }}
              />

              {/* Single-line status pill + Unmissable Quick Trade Target Buttons */}
              <div className="relative z-30 mb-2 shrink-0 flex flex-col items-center gap-1.5">
                {room.quickTradeActive ? (
                  <>
                    <span className="whitespace-nowrap rounded-full border border-amber-300/90 bg-amber-950/95 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.35)]">
                      {selectedCardId
                        ? `Quick Trade (${Math.max(1, Math.ceil(room.quickTradeRemainingMs / 1000))}s) — Tap a Crewmate!`
                        : `Quick Trade (${Math.max(1, Math.ceil(room.quickTradeRemainingMs / 1000))}s) — Tap a Card Below!`}
                    </span>
                    <div className="flex flex-wrap justify-center gap-1.5 max-w-full">
                      {livingCrew
                        .filter((m) => m.id !== self.id)
                        .map((m) => {
                          const flashMeta =
                            room.quickTradeFlashActive && m.quickTradeFlashColour
                              ? COLOUR_META[m.quickTradeFlashColour]
                              : null;
                          const overLimit = m.colourCardCount > targetTotal;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={!selectedCardId}
                              onClick={() => {
                                if (!selectedCardId) return;
                                sfx.pass();
                                onPassCard(selectedCardId, m.id);
                                setSelectedCardId(null);
                              }}
                              style={
                                flashMeta
                                  ? {
                                      backgroundColor: flashMeta.hex,
                                      borderColor: "#ffffff",
                                      boxShadow: `0 0 18px ${flashMeta.glow}`,
                                    }
                                  : undefined
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-display text-[13px] font-bold uppercase transition ${
                                flashMeta
                                  ? "text-white"
                                  : selectedCardId
                                  ? overLimit
                                    ? "border-rose-400 bg-rose-950/90 text-rose-100 hover:bg-rose-600 cursor-pointer"
                                    : "border-amber-300 bg-amber-400 text-zinc-950 hover:brightness-110 active:scale-95 shadow-[0_0_12px_rgba(251,191,36,0.5)] cursor-pointer"
                                  : overLimit
                                  ? "border-rose-500/60 bg-rose-950/60 text-rose-200 opacity-85 cursor-not-allowed"
                                  : "border-amber-400/40 bg-black/75 text-amber-200/75 opacity-75 cursor-not-allowed"
                              }`}
                            >
                              <Zap className="h-3 w-3 shrink-0" />
                              <span>{m.nickname}</span>
                              <span className="font-mono text-[9.5px] opacity-85">
                                ({m.colourCardCount})
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </>
                ) : isDiveActive && dive ? (
                  <span className="whitespace-nowrap rounded-full border border-rose-400 bg-rose-950/90 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-rose-100">
                    Pass Dumpster → @{dive.targetNickname}
                  </span>
                ) : self.isMyTurn ? (
                  <span className="whitespace-nowrap rounded-full border border-amber-300/80 bg-amber-500/20 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    Your Turn → @{outNeighbour?.nickname}
                  </span>
                ) : (
                  <span className="whitespace-nowrap font-mono text-[10.5px] tracking-[0.12em] text-zinc-300/85 uppercase">
                    {room.lastPassNote ?? `Waiting on @${room.currentTurnNickname ?? "—"}`}
                  </span>
                )}
              </div>

              {/* Responsive CardFan */}
              <div className="relative flex h-[126px] sm:h-[140px] lg:h-[212px] w-full items-end justify-center overflow-visible">
                {handItems.map((item, idx) => {
                  const total = handItems.length;
                  const mid = (total - 1) / 2;
                  const spread = total <= 4 ? 8 : total <= 6 ? 6 : 4.2;
                  const angle = (idx - mid) * spread;
                  const stepPx = Math.min(40, 196 / Math.max(1, total));
                  const offsetX = (idx - mid) * stepPx;
                  const offsetY = Math.abs(idx - mid) * 4.5;
                  const isDragging = drag?.cardId === item.id;
                  const isSelected = selectedCardId === item.id;

                  const isDumpster = item.kind === "DUMPSTER";
                  const meta = !isDumpster ? COLOUR_META[item.colour] : null;
                  const isMatch = !isDumpster && item.colour === self.assignedColour;

                  return (
                    <div
                      key={item.id}
                      style={{
                        zIndex: isDragging ? 45 : isSelected ? 35 : 10 + idx,
                        transform: `translate(${offsetX + (isDragging ? drag.dx : 0)}px, ${
                          offsetY + (isDragging ? drag.dy : isSelected ? -14 : self.isMyTurn ? -3 : 0)
                        }px) rotate(${isDragging ? 0 : angle}deg) scale(${isDragging ? 1.07 : isSelected ? 1.04 : 0.96})`,
                      }}
                      className={`absolute bottom-1 origin-bottom ${
                        isDragging ? "transition-none" : "transition-transform duration-200 ease-out"
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => handleCardDown(e, item.id)}
                        onPointerMove={handleCardMove}
                        onPointerUp={() => handleCardUp(item.id)}
                        onPointerCancel={() => setDrag(null)}
                        className="relative flex h-[116px] w-[76px] sm:h-[128px] sm:w-[84px] lg:h-[186px] lg:w-[126px] rounded-[12px] lg:rounded-[15px] p-[1.5px] text-left touch-none cursor-grab active:cursor-grabbing"
                        style={{
                          background: isDumpster
                            ? "linear-gradient(180deg, #ff5d78 0%, rgba(255,255,255,0.22) 50%, #991b1b 100%)"
                            : isSelected || isMatch
                            ? `linear-gradient(180deg, ${meta?.border} 0%, rgba(255,255,255,0.32) 50%, ${meta?.hex} 100%)`
                            : "linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.08) 100%)",
                          boxShadow: isDumpster
                            ? "0 0 24px rgba(255,29,68,0.52), 0 12px 24px rgba(0,0,0,0.75)"
                            : isSelected || isMatch
                            ? `0 0 24px ${meta?.glow}, 0 12px 24px rgba(0,0,0,0.75)`
                            : "0 10px 20px rgba(0,0,0,0.68)",
                        }}
                      >
                        <div
                          className="relative w-full h-full rounded-[10.5px] lg:rounded-[13.5px] overflow-hidden flex flex-col justify-between p-1.5 lg:p-2"
                          style={{
                            background: isDumpster
                              ? "linear-gradient(180deg, rgba(48,14,22,0.96) 0%, rgba(18,8,12,0.98) 100%)"
                              : "linear-gradient(180deg, rgba(28,20,30,0.95) 0%, rgba(12,12,18,0.98) 100%)",
                          }}
                        >
                          <div className="flex items-center justify-between px-0.5 pb-1">
                            {isDumpster ? (
                              <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                            ) : (
                              <ColourSymbol colour={item.colour} className="h-3.5 w-3.5" />
                            )}
                            {isMatch && (
                              <span className="rounded bg-amber-300 px-1 font-mono text-[8px] font-black text-zinc-950">
                                ★
                              </span>
                            )}
                          </div>

                          <div
                            className="relative flex-1 rounded-[9px] border border-white/30 overflow-hidden flex items-center justify-center"
                            style={{
                              background: isDumpster
                                ? "linear-gradient(180deg, #ff2f55 0%, #991b1b 100%)"
                                : `linear-gradient(180deg, ${meta?.border ?? "#fff"} 0%, ${meta?.hex ?? "#333"} 100%)`,
                              boxShadow: `inset 0 2px 10px rgba(255,255,255,0.28), 0 0 14px ${
                                isDumpster ? "rgba(255,29,68,0.45)" : meta?.glow ?? "transparent"
                              }`,
                            }}
                          >
                            <div aria-hidden="true" className="absolute inset-[4px] rounded-[6px] border border-white/25 pointer-events-none" />
                            <div aria-hidden="true" className="absolute -inset-x-6 -top-8 h-20 rotate-[-14deg] bg-gradient-to-b from-white/24 to-transparent pointer-events-none" />
                            {isDumpster ? (
                              <Trash2 className="relative h-11 w-11 text-rose-100 drop-shadow" />
                            ) : (
                              <ColourSymbol colour={item.colour} className="relative h-11 w-11 text-white/95 drop-shadow-md" />
                            )}
                          </div>

                          <div className="pt-1.5 text-center border-t border-white/10 mt-1">
                            <span
                              className="block truncate font-display text-[13px] font-bold uppercase tracking-[0.12em]"
                              style={{ color: isDumpster ? "#fecdd3" : meta?.text }}
                            >
                              {isDumpster ? "Dumpster" : meta?.label}
                            </span>
                          </div>
                        </div>
                      </button>

                      {isSelected && (
                        <div
                          className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[22px] z-50 px-2 py-0.5 rounded-md border font-display text-[9px] font-bold tracking-[0.08em] uppercase whitespace-nowrap shadow-xl"
                          style={
                            isMatch
                              ? {
                                  background: "rgba(62,16,26,0.96)",
                                  borderColor: meta?.border,
                                  color: "#ffe4e6",
                                  boxShadow: `0 0 14px ${meta?.glow}`,
                                }
                              : {
                                  background: "rgba(24,24,32,0.96)",
                                  borderColor: "rgba(245,158,11,0.75)",
                                  color: "#fde68a",
                                }
                          }
                        >
                          {isDumpster ? "Dumpster" : isMatch ? `Match // ${meta?.label}` : `Pass // ${meta?.label}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Exact TargetColorPanel (Crew) / Hunt Status (Imposter) + Bottom-Right NEIGHBOR: OUT */}
        <div className="flex flex-col justify-between gap-1.5 lg:gap-3 min-h-0 overflow-hidden z-10">
          {isCrew && myColourMeta && !isDead ? (
            <section
              aria-label="Target Color Task"
              className="hud-panel relative shrink-0 rounded-2xl border p-2.5 lg:p-3.5 flex flex-col justify-between"
              style={{
                borderColor: `${myColourMeta.border}75`,
                boxShadow: `0 18px 40px rgba(0,0,0,0.65), 0 0 28px ${myColourMeta.glow}, inset 0 1px 0 rgba(255,255,255,0.08)`,
              }}
            >
              <div className="flex items-center justify-between gap-1 mb-1 lg:mb-2">
                <h2 className="font-display text-[13px] sm:text-[14px] lg:text-[18px] font-bold tracking-[0.06em] text-zinc-100 uppercase leading-none">
                  Target Color
                </h2>
                <span className="font-mono text-[8.5px] lg:text-[10.5px] font-semibold tracking-[0.08em] uppercase" style={{ color: myColourMeta.text }}>
                  {myColourMeta.label}
                </span>
              </div>

              <div
                className="relative rounded-xl p-[2px] mb-1.5 lg:mb-2.5"
                style={{
                  background: `linear-gradient(135deg, ${myColourMeta.border}, rgba(255,255,255,0.22), ${myColourMeta.hex})`,
                  boxShadow: `0 0 20px ${myColourMeta.glow}`,
                }}
              >
                <div
                  className="relative h-[34px] sm:h-[38px] lg:h-[58px] w-full rounded-[9px] border border-white/35 overflow-hidden flex items-center justify-center"
                  style={{
                    background: `linear-gradient(180deg, ${myColourMeta.border} 0%, ${myColourMeta.hex} 100%)`,
                    boxShadow: "inset 0 2px 10px rgba(255,255,255,0.28), inset 0 -6px 14px rgba(0,0,0,0.25)",
                  }}
                >
                  <div aria-hidden="true" className="absolute inset-x-2 top-1 h-2 rounded-full bg-gradient-to-b from-white/25 to-transparent" />
                  <ColourSymbol colour={self.assignedColour!} className="relative h-5 w-5 lg:h-7 lg:w-7 text-white drop-shadow" />
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <span className="font-display text-[12px] sm:text-[14px] lg:text-[17px] font-bold tracking-[0.05em] text-zinc-100 uppercase tabular-nums leading-none">
                    Progress: {myMatches} / {targetTotal}
                  </span>
                </div>
                <div className="flex gap-1 lg:gap-1.5">
                  {Array.from({ length: targetTotal }).map((_, i) => (
                    <div
                      key={i}
                      className="h-[6px] lg:h-[9px] flex-1 rounded-full border transition-all duration-300"
                      style={
                        i < myMatches
                          ? {
                              background: `linear-gradient(90deg, ${myColourMeta.border}, ${myColourMeta.hex})`,
                              borderColor: myColourMeta.border,
                              boxShadow: `0 0 8px ${myColourMeta.glow}`,
                            }
                          : {
                              background: "rgba(12,13,18,0.7)",
                              borderColor: "rgba(255,255,255,0.22)",
                            }
                      }
                    />
                  ))}
                </div>
              </div>

              <p className="mt-1 font-mono text-[7px] lg:text-[8.5px] tracking-[0.06em] text-zinc-400 uppercase truncate">
                Collect all {targetTotal} // Silence rule
              </p>
            </section>
          ) : isImposter ? (
            <section
              aria-label="Imposter Hunt Status"
              className="hud-panel relative shrink-0 rounded-2xl border border-rose-500/60 p-2.5 lg:p-3.5 flex flex-col justify-between glow-red"
            >
              <div className="flex items-center justify-between gap-1 mb-1 lg:mb-2">
                <h2 className="font-display text-[13px] sm:text-[14px] lg:text-[18px] font-bold tracking-[0.06em] text-rose-100 uppercase leading-none">
                  Imposter
                </h2>
                <Skull className="h-3.5 w-3.5 lg:h-4 lg:w-4 text-rose-400" />
              </div>

              <div className="relative rounded-xl p-[2px] mb-1.5 lg:mb-2.5" style={{ background: "linear-gradient(135deg, #ff748d, rgba(255,255,255,0.2), #991b1b)" }}>
                <div className="relative h-[34px] sm:h-[38px] lg:h-[58px] w-full rounded-[9px] border border-white/30 overflow-hidden flex items-center justify-center bg-gradient-to-b from-[#ff2f55] to-[#881337]">
                  <div aria-hidden="true" className="absolute inset-x-2 top-1 h-2 rounded-full bg-gradient-to-b from-white/25 to-transparent" />
                  <span className="font-display text-sm lg:text-lg font-bold tracking-[0.12em] uppercase text-white drop-shadow">
                    {room.curseActive ? "Chained" : room.canNormalKill ? "Kill Ready" : "Charging"}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <span className="font-display text-[12px] sm:text-[14px] lg:text-[17px] font-bold tracking-[0.05em] text-zinc-100 uppercase tabular-nums leading-none">
                    Crew Alive: {livingCrew.length} / {targetTotal}
                  </span>
                </div>
                <div className="flex gap-1 lg:gap-1.5">
                  {Array.from({ length: targetTotal }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-[6px] lg:h-[9px] flex-1 rounded-full border transition-all ${
                        i < livingCrew.length
                          ? "bg-gradient-to-r from-rose-400 to-rose-600 border-rose-300 shadow-[0_0_8px_rgba(255,29,68,0.65)]"
                          : "bg-[#0c0d12]/70 border-white/20"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <p className="mt-1 font-mono text-[7px] lg:text-[8.5px] tracking-[0.06em] text-rose-200/75 uppercase truncate">
                {dive ? "Dumpster Dive // Active" : "Hunt Crew // Silence rule"}
              </p>
            </section>
          ) : (
            <section className="hud-panel shrink-0 rounded-2xl border border-violet-400/50 p-2.5 lg:p-3.5 glow-purple">
              <div className="flex items-center justify-between mb-1.5">
                <h2 className="font-display text-[14px] lg:text-[18px] font-bold uppercase text-violet-100">
                  {isDead ? "Spectator" : "Friends Host"}
                </h2>
                <Shield className="h-3.5 w-3.5 lg:h-4 lg:w-4 text-violet-300" />
              </div>
              <p className="font-mono text-[8.5px] lg:text-[10px] text-violet-200/80 uppercase">
                {livingCrew.length} / {targetTotal} Crew Alive
              </p>
            </section>
          )}

          {/* Symmetrical Bottom-Right Neighbor OUT (Decision 1A: fixed right!) */}
          {!isImposter && (
            <button
              ref={outBoxRef}
              type="button"
              disabled={!self.isMyTurn || !selectedCardId || isDiveIntro}
              onClick={() => {
                if (selectedCardId && self.isMyTurn && !isDiveIntro) {
                  sfx.pass();
                  onPassCard(selectedCardId);
                  setSelectedCardId(null);
                }
              }}
              className={`group relative w-full text-left shrink-0 select-none transition-transform duration-150 ${
                drag?.nearOut
                  ? "scale-105 brightness-125"
                  : self.isMyTurn && !isDiveIntro
                  ? "opacity-100 cursor-pointer"
                  : "opacity-65 cursor-not-allowed"
              }`}
            >
              <div className="relative flex items-center justify-between px-2.5 pb-0.5">
                <span className="font-display text-[10px] lg:text-[12px] font-bold tracking-[0.08em] uppercase text-[#f5d07a]">
                  Neighbor: Out
                </span>
                <span className="font-mono text-[8px] text-amber-200/80 uppercase flex items-center gap-0.5">
                  {isClockwise ? <ArrowRight className="w-2.5 h-2.5" /> : <ArrowLeft className="w-2.5 h-2.5" />}
                </span>
              </div>
              <div
                className="relative p-[1.5px] clip-neighbor-out"
                style={{
                  background: "linear-gradient(135deg, rgba(251,191,36,0.95) 0%, rgba(217,119,6,0.45) 45%, rgba(251,191,36,0.88) 100%)",
                  boxShadow: "0 0 18px rgba(245,158,11,0.22)",
                }}
              >
                <div className="relative flex items-center gap-2 px-2.5 py-1.5 lg:px-3.5 lg:py-2.5 clip-neighbor-out bg-gradient-to-b from-[#23211b]/95 to-[#161517]/95 group-hover:from-[#2b271e]/95 transition-colors">
                  <div className="relative w-7 h-7 lg:w-10 lg:h-10 rounded-full overflow-hidden border border-white/25 bg-[#121318] shrink-0 flex items-center justify-center">
                    <img
                      src={avatarOutUrl}
                      alt="Outgoing neighbor"
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                    />
                    <User className="w-3.5 h-3.5 text-zinc-300 absolute -z-0" />
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="font-display text-[14px] lg:text-[18px] font-bold tracking-[0.04em] text-white truncate">
                      @{outNeighbour?.nickname ?? "—"}
                    </p>
                    <p className="font-mono text-[7px] lg:text-[8.5px] tracking-[0.04em] text-zinc-300/85 uppercase truncate">
                      {drag?.nearOut ? "Release to Pass!" : self.isMyTurn ? "Pass Target // Linked" : "Wait Turn"}
                    </p>
                  </div>
                  {self.isMyTurn && !isDiveIntro && (
                    <span className="h-2 w-2 lg:h-2.5 lg:w-2.5 shrink-0 rounded-full bg-amber-300 shadow-[0_0_10px_rgba(253,224,71,0.95)]" />
                  )}
                </div>
              </div>
              <span aria-hidden="true" className="pointer-events-none absolute top-[15px] lg:top-[18px] left-0 w-10 lg:w-12 h-[2px] bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 w-10 lg:w-12 h-[2px] bg-amber-300/85 shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
            </button>
          )}
        </div>
      </main>
      )}
    </div>
  );
}
