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
  TURN_AUTO_PASS_MS,
  type ClientRoomView,
  type CrewPowerUpType,
  type PowerUpCard,
  type PowerUpType,
} from "@who-are-you/shared";
import { ColourSymbol } from "./ColourSymbol";
import { PowerUpOverlay } from "./PowerUpOverlay";
import { TacticalCircle } from "./TacticalCircle";
import { sfx } from "../lib/sound";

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

function formatPillTimer(ms: number): string {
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
  if (type === "CURSE") return <Flame className={`${className} text-purple-200`} />;
  if (type === "QUICK_TRADE") return <Zap className={`${className} text-amber-300`} />;
  if (type === "IMPENDING_DEATH") return <Skull className={`${className} text-red-400`} />;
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

  // Sync clock offset to eliminate phone vs PC clock skew
  const serverOffsetRef = useRef(0);
  useEffect(() => {
    serverOffsetRef.current = room.serverNow - Date.now();
  }, [room.serverNow]);

  // Track Fullscreen API state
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
      // Fail silently on browsers that restrict fullscreen (e.g. iPhone Safari)
    }
  };

  // Auto-expire notification dock banner smoothly
  useEffect(() => {
    const anim = room.activeAnimation;
    if (!anim) return;
    setExpiredNotifId(null);
    const serverNowEst = Date.now() + serverOffsetRef.current;
    const remaining = Math.max(0, Math.min(3000, anim.endsAt - serverNowEst));
    const tid = setTimeout(() => setExpiredNotifId(anim.id), remaining);
    return () => clearTimeout(tid);
  }, [room.activeAnimation]);

  // Sound + vibration + visual shake cues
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

  // Accurate 3, 2, 1 resume countdown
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

  // Short buzz + soft tone when it becomes YOUR turn
  useEffect(() => {
    if (room.phase === "PLAYING" && self.isMyTurn && !prevTurnRef.current) {
      sfx.yourTurn();
    }
    prevTurnRef.current = self.isMyTurn;
  }, [room.phase, self.isMyTurn]);

  // Stronger buzz on Quick Trade penalty
  useEffect(() => {
    if (self.penaltyPulseActive && !prevPenaltyRef.current) {
      sfx.penalty();
    }
    prevPenaltyRef.current = self.penaltyPulseActive;
  }, [self.penaltyPulseActive]);

  // Heartbeat in the last 5 seconds of the kill countdown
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

  // Clock-skew-corrected 4s turn countdown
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

  // Player identity glow around outer screen border
  const screenBorderStyle = self.penaltyPulseActive
    ? undefined
    : isCrew && myColourMeta && !isDead
    ? {
        boxShadow: `inset 0 0 0 3px ${myColourMeta.border}, inset 0 0 26px ${myColourMeta.glow}`,
      }
    : isImposter
    ? {
        boxShadow: `inset 0 0 0 3px rgba(248,113,113,0.9), inset 0 0 28px rgba(239,68,68,0.42)`,
      }
    : isHostSpectator
    ? {
        boxShadow: `inset 0 0 0 3px rgba(192,132,252,0.72), inset 0 0 22px rgba(168,85,247,0.28)`,
      }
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
          className={`hud-panel mx-auto my-auto w-full max-w-5xl border-2 p-4 sm:p-6 ${
            crewWon ? "border-amber-400/75 glow-amber" : "border-red-500/80 glow-red"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/90 pb-3">
            <div className="flex items-center gap-3">
              <Trophy className={`h-9 w-9 ${crewWon ? "text-amber-300" : "text-red-400"}`} />
              <div>
                <h1
                  className={`text-2xl sm:text-3xl font-black leading-none tracking-tight ${
                    crewWon ? "text-amber-200" : "text-red-300"
                  }`}
                >
                  {crewWon ? "CREW WIN!" : "IMPOSTER WINS!"}
                </h1>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-zinc-300">
                  // {room.winReason}
                </p>
              </div>
            </div>

            {recap && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="timer-pill inline-flex items-center gap-1 rounded-full px-3 py-1 text-amber-200">
                  <Clock className="h-3.5 w-3.5" /> {formatDuration(recap.durationMs)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-red-500/60 bg-red-950/50 px-3 py-1 text-red-200">
                  <Skull className="h-3.5 w-3.5" /> Imp: {recap.imposterNickname}
                </span>
              </div>
            )}
          </div>

          {recap && (
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {/* Crew Progress with segmented bars matching the HUD */}
              <div className="hud-chamfer-sm border border-zinc-700/70 bg-black/55 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                  Crew Progress
                </h2>
                <div className="mt-2 space-y-2">
                  {recap.crewProgress.map((c) => {
                    const meta = c.colour ? COLOUR_META[c.colour] : null;
                    return (
                      <div
                        key={c.memberId}
                        className="rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-2 text-xs"
                      >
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
                              <p
                                className={`truncate font-bold ${
                                  c.alive ? "text-zinc-100" : "text-zinc-400 line-through"
                                }`}
                              >
                                {c.nickname}
                              </p>
                              <p className="font-mono text-[8.5px] uppercase text-zinc-500">
                                {meta?.label ?? "—"} // {c.alive ? "Alive" : "At death"}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-xs font-black text-amber-200">
                            {c.progress}/{c.target}
                          </span>
                        </div>
                        <div className="mt-1.5 flex gap-1">
                          {Array.from({ length: Math.max(1, c.target) }).map((_, i) => (
                            <span
                              key={i}
                              className="h-1.5 flex-1 rounded-full transition"
                              style={{
                                backgroundColor:
                                  i < c.progress ? meta?.hex ?? "#fbbf24" : "rgba(63,63,70,0.5)",
                                boxShadow:
                                  i < c.progress ? `0 0 8px ${meta?.glow ?? "rgba(251,191,36,0.4)"}` : undefined,
                              }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Kills in Order */}
              <div className="hud-chamfer-sm border border-zinc-700/70 bg-black/55 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-[0.2em] text-red-300">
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
                          className="flex items-center justify-between rounded-lg border border-red-900/60 bg-red-950/30 px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[10px] font-black text-red-400">
                              #{k.order}
                            </span>
                            {k.colour && meta && (
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded"
                                style={{ backgroundColor: meta.hex }}
                              >
                                <ColourSymbol colour={k.colour} className="h-3 w-3" />
                              </span>
                            )}
                            <div className="min-w-0 leading-tight">
                              <p className="truncate font-bold text-red-100">{k.victimNickname}</p>
                              <p className="font-mono text-[8.5px] uppercase text-red-300/75">
                                {k.method === "IMPENDING_DEATH" ? "Impending Death" : "Kill"} //{" "}
                                {k.progressAtDeath}/{k.targetCount}
                              </p>
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-zinc-400">
                            {formatDuration(k.elapsedMs)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Power-Ups Used */}
              <div className="hud-chamfer-sm border border-zinc-700/70 bg-black/55 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-[0.2em] text-purple-300">
                  Power-Ups Used ({recap.powerUpsUsed.length})
                </h2>
                <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
                  {recap.powerUpsUsed.length === 0 ? (
                    <p className="font-mono text-xs text-zinc-500">// None triggered</p>
                  ) : (
                    recap.powerUpsUsed.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PowerUpGlyph type={p.powerUp} className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0 leading-tight">
                            <p className="truncate font-bold text-zinc-100">
                              {powerUpName(p.powerUp)}
                            </p>
                            <p className="truncate font-mono text-[8.5px] text-zinc-400">
                              {p.byNickname}
                              {p.targetNickname ? ` → ${p.targetNickname}` : ""}
                              {p.secondTargetNickname ? ` & ${p.secondTargetNickname}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="ml-1 shrink-0 font-mono text-[9px] text-zinc-500">
                          {formatDuration(p.elapsedMs)}
                        </span>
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
                className="hud-chamfer-sm inline-flex items-center gap-2 bg-gradient-to-r from-amber-400 to-orange-400 px-6 py-2.5 font-mono text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" /> Rematch (New Imposter)
              </button>
              <button
                type="button"
                onClick={onBackToLobby}
                className="hud-chamfer-sm border border-zinc-700 bg-zinc-900 px-5 py-2.5 font-mono text-xs font-bold uppercase text-zinc-200 hover:border-zinc-500"
              >
                Back to Lobby
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Neighbour lookup (Decision 1A: IN ALWAYS bottom-left, OUT ALWAYS bottom-right!)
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
    if (pw.powerUp === "LIFE") return { usable: false, reason: "AUTO-SAVES" };
    if (pw.powerUp === "CURSE") {
      if (room.curseActive) return { usable: false, reason: "ACTIVE" };
      if (room.killRemainingMs <= 0) return { usable: false, reason: "TOO LATE" };
      return { usable: true };
    }
    if (pw.powerUp === "QUICK_TRADE") {
      if (room.quickTradeActive) return { usable: false, reason: "ACTIVE" };
      if (room.dumpsterDive) return { usable: false, reason: "IN DIVE" };
      return { usable: true };
    }
    if (pw.powerUp === "IMPENDING_DEATH") {
      if (!room.canImpendingDeath) return { usable: false, reason: "AT 0:15" };
      return { usable: true };
    }
    if (pw.powerUp === "BLIND_OUT" || pw.powerUp === "CHANGE_CARDS") {
      if (room.curseActive) return { usable: false, reason: "CHAINED" };
      if (livingCrew.length < 2) return { usable: false, reason: "NEED 2" };
      return { usable: true };
    }
    if (room.curseActive) return { usable: false, reason: "CHAINED" };
    if (self.powerUps.some((p) => p.powerUp !== "DUMPSTER_DIVE")) {
      return { usable: false, reason: "USE OTHERS" };
    }
    if (room.dumpsterDive) return { usable: false, reason: "ACTIVE" };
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

  // Adaptive power-up dock logic:
  // - 0 personal power-ups (Crew/Host): show aggregate team remaining power-ups (Decision 2 Yes)
  // - 1 personal power-up: full-width single button
  // - 2 personal power-ups: split evenly down the middle (Slot 1 | Slot 2)
  // - Imposter 3–4 power-ups: first 2 in dock + clean overflow strip below
  const pw1 = self.powerUps[0] ?? null;
  const pw2 = self.powerUps[1] ?? null;
  const extraPwList = self.powerUps.slice(2);
  const hasUsablePowerUp = self.powerUps.some(
    (pw) => getPowerUpAvailability(pw).usable && !isDiveIntro && !isDead
  );

  // Non-interrupting notification guard:
  // Only morph the top-center dock into a notification bar when the player CANNOT
  // immediately use a power-up AND isn't opening a power-up confirmation modal!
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

  const killUrgent = room.killRemainingMs <= 5000 && !room.curseActive;

  // Render helper for a power-up slot button inside the chamfered dock
  const renderDockButton = (pw: PowerUpCard, fullWidth: boolean) => {
    const avail = getPowerUpAvailability(pw);
    const chained = room.curseActive && isImposter && pw.powerUp !== "IMPENDING_DEATH";
    const statusText = chained ? "// CHAINED" : avail.usable ? "// READY" : `// ${avail.reason ?? "LOCKED"}`;
    const isLethal = pw.powerUp === "IMPENDING_DEATH" && avail.usable;

    return (
      <button
        key={pw.id}
        type="button"
        disabled={!avail.usable || isDiveIntro || isDead}
        onClick={() => openPowerUpConfirm(pw)}
        className={`flex h-full min-w-0 items-center justify-center gap-2 overflow-hidden px-2.5 text-left transition ${
          fullWidth ? "w-full" : ""
        } ${
          isLethal
            ? "bg-red-600/55 text-white hover:bg-red-500/75 animate-pulse"
            : avail.usable
            ? "bg-purple-500/20 text-zinc-50 hover:bg-purple-500/35 active:scale-[0.99]"
            : "cursor-not-allowed opacity-65 text-zinc-300"
        }`}
      >
        {chained ? (
          <Lock className="h-4 w-4 shrink-0 text-purple-300" />
        ) : (
          <PowerUpGlyph type={pw.powerUp} className="h-4 w-4 shrink-0" />
        )}
        <div className="min-w-0 leading-tight">
          <p className="truncate font-mono text-[9.5px] sm:text-[10.5px] font-black uppercase tracking-wider">
            {powerUpName(pw.powerUp)}
          </p>
          <p
            className={`truncate font-mono text-[7.5px] font-bold tracking-wider ${
              isLethal
                ? "text-red-100"
                : avail.usable
                ? "text-cyan-300"
                : "text-zinc-400"
            }`}
          >
            {statusText}
          </p>
        </div>
      </button>
    );
  };

  // Symmetrical fixed-size Neighbor IN & OUT boxes (Decision 1A: IN left, OUT right always!)
  const inBox = (
    <div className="tactical-frame tactical-frame-amber flex h-[62px] w-[150px] sm:w-[196px] shrink-0 flex-col justify-between px-2.5 py-1.5 text-left">
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono text-[7.5px] font-black uppercase tracking-[0.14em] text-amber-300">
          NEIGHBOR: IN
        </span>
        {isClockwise ? (
          <ArrowRight className="h-3 w-3 text-amber-300/80" />
        ) : (
          <ArrowLeft className="h-3 w-3 text-amber-300/80" />
        )}
      </div>
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[11px] sm:text-xs font-black text-zinc-100">
            @{inNeighbour?.nickname ?? "—"}
          </p>
          <p className="font-mono text-[7px] font-bold uppercase tracking-wider text-amber-200/65">
            INCOMING // READY
          </p>
        </div>
        {self.lastIncoming ? (
          self.lastIncoming.kind === "DUMPSTER" ? (
            <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[7.5px] font-black uppercase text-white">
              DUMP
            </span>
          ) : self.lastIncoming.colour ? (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[7.5px] font-black uppercase text-white shadow"
              style={{ backgroundColor: COLOUR_META[self.lastIncoming.colour].hex }}
            >
              <ColourSymbol colour={self.lastIncoming.colour} className="h-2.5 w-2.5" />
            </span>
          ) : null
        ) : (
          <span className="shrink-0 font-mono text-[8px] text-zinc-500">—</span>
        )}
      </div>
    </div>
  );

  const outBox = (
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
      className={`tactical-frame tactical-frame-amber flex h-[62px] w-[150px] sm:w-[196px] shrink-0 flex-col justify-between px-2.5 py-1.5 text-left transition-all ${
        drag?.nearOut
          ? "scale-105 border-white shadow-[0_0_28px_rgba(253,224,71,0.9)]"
          : self.isMyTurn && !isDiveIntro
          ? "opacity-100"
          : "opacity-55"
      }`}
    >
      <div className="flex items-center justify-between gap-1 w-full">
        <span className="font-mono text-[7.5px] font-black uppercase tracking-[0.14em] text-amber-300">
          NEIGHBOR: OUT
        </span>
        {isClockwise ? (
          <ArrowRight className="h-3 w-3 text-amber-300" />
        ) : (
          <ArrowLeft className="h-3 w-3 text-amber-300" />
        )}
      </div>
      <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[11px] sm:text-xs font-black text-zinc-100">
            @{outNeighbour?.nickname ?? "—"}
          </p>
          <p className="font-mono text-[7px] font-bold uppercase tracking-wider text-amber-200/75">
            {drag?.nearOut ? "RELEASE TO PASS!" : self.isMyTurn ? "TAP / DRAG // LINKED" : "WAIT TURN"}
          </p>
        </div>
        {self.isMyTurn && !isDiveIntro && (
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-300 animate-ping" />
        )}
      </div>
    </button>
  );

  const handItems = isDiveActive
    ? self.dumpsterCards.map((d) => ({ id: d.id, kind: "DUMPSTER" as const }))
    : self.colourCards.map((c) => ({ id: c.id, kind: "COLOUR" as const, colour: c.colour }));

  const teamRemaining = room.crewTeamPowerUpsRemaining;
  const targetTotal = Math.max(1, room.roundCrewCount || 4);

  return (
    <div
      style={screenBorderStyle}
      className={`relative flex h-dvh w-full flex-col justify-between overflow-hidden px-2.5 py-2 sm:px-4 sm:py-2.5 gap-1.5 transition-shadow ${
        self.penaltyPulseActive ? "anim-penalty-border" : ""
      } ${hitShake ? "anim-hit-shake" : ""}`}
    >
      {/* Decision 3A: Full-screen flash ONLY for Kill, Impending Death, Life Save & Curse */}
      <PowerUpOverlay
        animation={room.activeAnimation}
        selfId={self.id}
        serverOffsetMs={serverOffsetRef.current}
      />

      {/* HTTP / iOS Vibration Info Toast */}
      {vibHint && (
        <div className="fixed left-1/2 top-16 z-50 w-[90%] max-w-md -translate-x-1/2 rounded-xl border border-purple-400/70 bg-zinc-950/95 px-3.5 py-2 text-center font-mono text-[10px] font-bold text-purple-100 shadow-2xl">
          {vibHint}
        </div>
      )}

      {/* === 0s KILL SEQUENCE ZOOM OVERLAY: PICK -> CRIMSON X -> SHRINK -> 3, 2, 1 === */}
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
                  className={`mb-2 font-mono text-xs font-black uppercase tracking-[0.22em] ${
                    ks.phase === "RESUME_COUNTDOWN"
                      ? "text-amber-300"
                      : ks.savedByLife
                      ? "text-emerald-300"
                      : "text-red-400 animate-pulse"
                  }`}
                >
                  {ks.phase === "WAITING_FOR_KILL"
                    ? isImposter
                      ? "TIME'S UP — TAP A CREWMATE TO KILL"
                      : "0:00 — CARDS PAUSED // IMPOSTER CHOOSING"
                    : ks.phase === "MARK_X"
                    ? ks.savedByLife
                      ? `${ks.targetNickname} — SAVED BY LIFE!`
                      : `${ks.targetNickname} ELIMINATED!`
                    : "CIRCLE TIGHTENING — RESUMING IN..."}
                </p>

                <div
                  className="relative transition-all duration-700 ease-in-out"
                  style={{ width: ringSize, height: ringSize }}
                >
                  <div
                    className={`absolute inset-4 rounded-full border-2 border-dashed transition-all duration-700 ${
                      ks.phase === "RESUME_COUNTDOWN"
                        ? "border-amber-400/75"
                        : "border-red-500/70 animate-pulse"
                    }`}
                  />

                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                    {ks.phase === "RESUME_COUNTDOWN" ? (
                      <span
                        key={resumeNum}
                        className="block font-mono text-7xl font-black text-amber-300 drop-shadow-[0_0_24px_rgba(251,191,36,0.75)] anim-count-pop"
                      >
                        {resumeNum}
                      </span>
                    ) : (
                      <Skull className="mx-auto h-11 w-11 text-red-500/85 anim-heartbeat" />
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
                        className={`hud-chamfer-sm absolute -translate-x-1/2 -translate-y-1/2 min-w-[78px] border-2 px-3 py-2 text-center font-mono text-xs font-black shadow-xl transition-all duration-500 ${
                          isMarked && !ks.savedByLife
                            ? "border-red-400 bg-red-950/90 text-red-100 scale-110 z-20"
                            : isMarked && ks.savedByLife
                            ? "border-emerald-400 bg-emerald-950/90 text-emerald-100 scale-110 z-20"
                            : clickable
                            ? "border-red-400/85 bg-zinc-900 text-zinc-100 hover:bg-red-600 hover:text-white hover:scale-105 cursor-pointer"
                            : "border-zinc-700 bg-zinc-900/95 text-zinc-200 cursor-default"
                        }`}
                      >
                        <span className="block truncate max-w-[76px]">{m.nickname}</span>
                        {isMarked && !ks.savedByLife && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <X className="h-14 w-14 stroke-[4.5] text-red-500 drop-shadow-[0_0_16px_rgba(239,68,68,0.95)] anim-x-slam" />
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
            className={`hud-panel w-full max-w-md border-2 p-5 shadow-2xl ${
              isImposter ? "border-red-500/80 glow-red" : "border-purple-400/80 glow-purple"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <div className="flex items-center gap-2">
                <PowerUpGlyph type={confirmPw.powerUp} className="h-5 w-5" />
                <h3 className="font-mono text-base font-black uppercase tracking-wider text-zinc-100">
                  Use {powerUpName(confirmPw.powerUp)}?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmPw(null)}
                className="rounded-lg border border-zinc-700 p-1 text-zinc-400 hover:text-white"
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
                        className={`hud-chamfer-sm border px-3 py-2 font-mono text-xs font-bold ${
                          target1 === m.id
                            ? "border-red-400 bg-red-600/40 text-white"
                            : "border-zinc-700 bg-zinc-900 text-zinc-300"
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
                            className={`hud-chamfer-sm border px-3 py-2 font-mono text-xs font-bold ${
                              target2 === m.id
                                ? "border-amber-300 bg-amber-400/25 text-amber-100"
                                : "border-zinc-700 bg-zinc-900 text-zinc-300"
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
                className="hud-chamfer-sm flex-1 border border-zinc-700 py-2.5 font-mono text-xs font-bold uppercase text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitConfirmedPowerUp}
                className={`hud-chamfer-sm flex-1 py-2.5 font-mono text-xs font-black uppercase tracking-wider text-white ${
                  isImposter ? "bg-red-600 hover:bg-red-500" : "bg-purple-600 hover:bg-purple-500"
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
            className="hud-panel w-full max-w-lg border-2 border-amber-400/70 p-5 glow-amber"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <h3 className="font-mono text-sm font-black uppercase tracking-wider text-amber-200">
                Host: Remove Crew Power-Up (Talking)
              </h3>
              <button
                type="button"
                onClick={() => setHostModalOpen(false)}
                className="rounded-lg border border-zinc-700 p-1 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-60 space-y-2 overflow-y-auto">
              {room.hostCrewPowerUps.map((entry) => (
                <div
                  key={entry.memberId}
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/80 px-3 py-2"
                >
                  <span className="text-xs font-black text-zinc-100">{entry.nickname}</span>
                  <div className="flex flex-wrap gap-1">
                    {entry.powerUps.length === 0 ? (
                      <span className="font-mono text-[10px] text-zinc-500">None</span>
                    ) : (
                      entry.powerUps.map((pw) => (
                        <button
                          key={pw.id}
                          type="button"
                          onClick={() => onHostRemovePowerUp(entry.memberId, pw.id)}
                          className="rounded border border-red-500/60 bg-red-950/60 px-2 py-1 font-mono text-[9.5px] font-bold uppercase text-red-200 hover:bg-red-600"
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

      {/* === TOP BAR: Utility Controls (L) | Pill Timer + Adaptive Power-Up Dock (C) | Target Color (R) === */}
      <div className="grid shrink-0 grid-cols-12 items-start gap-2">
        {/* TOP-LEFT: Role Badge + Audio/Vib/Fullscreen Toggles */}
        <div className="col-span-3 flex flex-col gap-1.5">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setSoundMuted(sfx.toggleSound())}
              className={`rounded-md border p-1.5 transition ${
                soundMuted
                  ? "border-zinc-700 bg-zinc-950 text-zinc-500"
                  : "border-amber-400/55 bg-amber-400/15 text-amber-200"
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
              className={`rounded-md border p-1.5 transition ${
                vibOn
                  ? "border-purple-400/55 bg-purple-400/15 text-purple-200"
                  : "border-zinc-700 bg-zinc-950 text-zinc-500"
              }`}
              title={vibOn ? "Turn vibration off" : "Turn vibration on"}
            >
              <Vibrate className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-md border border-zinc-700 bg-zinc-950 p-1.5 text-zinc-300 hover:border-amber-400"
              title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onOpenAbout}
              className="hidden sm:inline-flex rounded-md border border-zinc-700 bg-zinc-950 p-1.5 text-zinc-400 hover:border-purple-400"
              title="About"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
            {room.isRoomController && room.settings.mode === "FRIENDS" && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                className="rounded-md border border-amber-400/70 bg-amber-400/15 px-2 py-1 font-mono text-[8.5px] font-black uppercase text-amber-200"
              >
                Host
              </button>
            )}
          </div>
          <p className="hidden sm:block font-mono text-[8px] font-bold uppercase tracking-[0.16em] text-zinc-500">
            {isDead
              ? "SPECTATOR // NO TALKING"
              : isImposter
              ? "IMPOSTER // NO TALKING"
              : "SILENCE RULE // NO TALKING"}
          </p>
        </div>

        {/* TOP-CENTER: Metallic Pill Timer + Adaptive 0 / 1 / 2 Power-Up Dock (or Notification Bar) */}
        <div className="col-span-6 flex flex-col items-center gap-1">
          <div className="flex flex-col items-center leading-none">
            <div
              className={`timer-pill rounded-full px-5 py-1 font-mono text-lg sm:text-xl font-black tabular-nums tracking-wider ${
                room.curseActive
                  ? "border-purple-300 text-purple-200 glow-purple"
                  : killUrgent || killSec === 0
                  ? "border-red-400 text-red-300 glow-red animate-pulse"
                  : "text-zinc-50"
              }`}
            >
              {formatPillTimer(room.killRemainingMs)}
            </div>
            <span className="mt-0.5 font-mono text-[7px] font-bold uppercase tracking-[0.22em] text-zinc-400">
              {room.curseActive
                ? `CURSED // +${Math.ceil(room.curseRemainingMs / 1000)}s`
                : room.quickTradeActive
                ? `QUICK TRADE // ${Math.ceil(room.quickTradeRemainingMs / 1000)}s`
                : room.killCountdownFrozen
                ? "TIMER PAUSED"
                : killSec === 0
                ? "KILL WINDOW OPEN"
                : "TIME REMAINING"}
            </span>
          </div>

          {/* Adaptive Power-Up Dock: Morphs to Notification Bar ONLY when player has NO usable power-up! */}
          <div className="tactical-frame tactical-frame-dual h-[46px] w-full max-w-[400px] overflow-hidden">
            {showDockNotification && activeNotif ? (
              <div
                key={activeNotif.id}
                className={`anim-notif-in flex h-full w-full items-center justify-center gap-2 px-3 font-mono text-[9.5px] sm:text-[10.5px] font-black uppercase tracking-wider ${
                  activeNotif.type === "LIFE_SAVE"
                    ? "bg-emerald-950/90 text-emerald-200"
                    : activeNotif.type === "CURSE_WAVE"
                    ? "bg-purple-950/90 text-purple-100"
                    : activeNotif.type === "NORMAL_KILL" || activeNotif.type === "IMPENDING_DEATH"
                    ? "bg-red-950/90 text-red-100"
                    : activeNotif.type === "BLIND_OUT"
                    ? "bg-orange-950/90 text-orange-100"
                    : activeNotif.type === "CHANGE_CARDS"
                    ? "bg-fuchsia-950/90 text-fuchsia-100"
                    : "bg-amber-950/90 text-amber-100"
                }`}
              >
                {activeNotif.type === "LIFE_SAVE" ? (
                  <Heart className="h-3.5 w-3.5 shrink-0 fill-rose-400 text-rose-300" />
                ) : activeNotif.type === "CURSE_WAVE" ? (
                  <Flame className="h-3.5 w-3.5 shrink-0 text-purple-300" />
                ) : activeNotif.type === "CHANGE_CARDS" ? (
                  <Repeat2 className="h-3.5 w-3.5 shrink-0 text-fuchsia-300" />
                ) : activeNotif.type === "BLIND_OUT" ? (
                  <Shuffle className="h-3.5 w-3.5 shrink-0 text-orange-300" />
                ) : activeNotif.type === "QUICK_TRADE_OPEN" ? (
                  <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                ) : (
                  <Skull className="h-3.5 w-3.5 shrink-0 text-red-300" />
                )}
                <span className="truncate">{activeNotif.label}</span>
              </div>
            ) : self.powerUps.length === 0 ? (
              /* 0 personal power-ups -> show Team Remaining Power-Ups (Crew/Host ONLY — null for Imposter!) */
              <div className="flex h-full w-full items-center justify-center gap-2 px-2.5 overflow-hidden">
                {teamRemaining ? (
                  <>
                    <span className="shrink-0 font-mono text-[8px] font-black uppercase tracking-[0.14em] text-purple-200/80">
                      TEAM ({teamRemaining.total}):
                    </span>
                    {teamRemaining.total === 0 ? (
                      <span className="font-mono text-[9px] font-bold uppercase text-zinc-400">
                        NONE LEFT
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        {(Object.entries(teamRemaining.counts) as Array<[CrewPowerUpType, number]>).map(
                          ([type, count]) => (
                            <span
                              key={type}
                              className="inline-flex items-center gap-1 rounded border border-white/15 bg-black/45 px-1.5 py-0.5 font-mono text-[8.5px] font-black text-zinc-100"
                            >
                              <PowerUpGlyph type={type} className="h-3 w-3" />
                              <span>×{count}</span>
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    NO POWER-UPS LEFT
                  </span>
                )}
              </div>
            ) : self.powerUps.length === 1 && pw1 ? (
              /* 1 personal power-up -> FULL WIDTH single button! */
              renderDockButton(pw1, true)
            ) : (
              /* 2 personal power-ups -> split cleanly with central divider! */
              <div className="grid h-full w-full grid-cols-2 divide-x divide-purple-300/35 overflow-hidden">
                {pw1 && renderDockButton(pw1, false)}
                {pw2 && renderDockButton(pw2, false)}
              </div>
            )}
          </div>
        </div>

        {/* TOP-RIGHT: Target Color Panel + Segmented Progress Bar (exact Stitch style!) */}
        <div className="col-span-3 flex justify-end">
          {isCrew && myColourMeta && !isDead ? (
            <div
              className="tactical-frame w-full max-w-[208px] px-2.5 py-1.5"
              style={{
                borderColor: myColourMeta.border,
                boxShadow: `0 0 18px ${myColourMeta.glow}, inset 0 0 12px ${myColourMeta.glow}`,
              }}
            >
              <p className="font-mono text-[7.5px] font-black uppercase tracking-[0.18em] text-zinc-200">
                TARGET: {myColourMeta.label}
              </p>
              <div
                className="card-glass-pane mt-1 flex h-6 w-full items-center justify-center rounded-md border border-white/55"
                style={{ backgroundColor: myColourMeta.hex }}
              >
                <ColourSymbol colour={self.assignedColour!} className="h-4 w-4 drop-shadow" />
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[8px] font-black uppercase tracking-wider text-zinc-200">
                <span>PROGRESS</span>
                <span>
                  {myMatches} / {targetTotal}
                </span>
              </div>
              <div className="mt-0.5 flex gap-1">
                {Array.from({ length: targetTotal }).map((_, i) => (
                  <span
                    key={i}
                    className="h-1.5 flex-1 rounded-full transition-all duration-300"
                    style={{
                      backgroundColor:
                        i < myMatches ? myColourMeta.hex : "rgba(63,63,70,0.55)",
                      boxShadow: i < myMatches ? `0 0 8px ${myColourMeta.glow}` : undefined,
                    }}
                  />
                ))}
              </div>
            </div>
          ) : isImposter ? (
            <div className="tactical-frame tactical-frame-red w-full max-w-[200px] px-2.5 py-2 text-right">
              <div className="flex items-center justify-end gap-1.5">
                <Skull className="h-4 w-4 text-red-400" />
                <span className="font-mono text-[10px] font-black uppercase tracking-wider text-red-200">
                  IMPOSTER
                </span>
              </div>
              <p className="mt-1 font-mono text-[8px] font-bold uppercase text-red-300/80">
                {livingCrew.length} CREW ALIVE {dive ? "// DIVE" : ""}
              </p>
            </div>
          ) : (
            <div className="tactical-frame tactical-frame-purple w-full max-w-[200px] px-2.5 py-2 text-right">
              <div className="flex items-center justify-end gap-1.5">
                <Shield className="h-4 w-4 text-purple-300" />
                <span className="font-mono text-[10px] font-black uppercase tracking-wider text-purple-100">
                  {isDead ? "SPECTATOR" : "HOST"}
                </span>
              </div>
              <p className="mt-1 font-mono text-[8px] font-bold uppercase text-purple-200/75">
                {livingCrew.length} CREW ALIVE
              </p>
            </div>
          )}
        </div>
      </div>

      {/* === MAIN PLAYFIELD: Permanent Tactical Circle (Left) + Cards / Kill Targets (Right) === */}
      <div className="grid min-h-0 flex-1 grid-cols-12 items-center gap-2 sm:gap-3">
        {/* ALWAYS-ON REACTIVE CIRCLE (never disappears, text & animations change live!) */}
        <div className="col-span-5 sm:col-span-4 flex h-full min-h-0 items-center">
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
            className="h-full max-h-[255px] w-full"
          />
        </div>

        {/* RIGHT PLAYFIELD: Clean Tactical Cards (Crew) OR Kill Grid (Imposter) */}
        <div className="col-span-7 sm:col-span-8 flex h-full min-h-0 flex-col items-center justify-center gap-2">
          {isImposter ? (
            <>
              <div className="tactical-frame tactical-frame-red w-full max-w-[520px] p-3 sm:p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase tracking-[0.16em] text-red-200">
                    {room.curseActive ? (
                      <Lock className="h-3.5 w-3.5 text-purple-300" />
                    ) : (
                      <Skull className="h-3.5 w-3.5 text-red-400" />
                    )}
                    {room.curseActive
                      ? "CHAINED BY CURSE // IMPENDING DEATH ONLY"
                      : room.canNormalKill
                      ? "TAP A CREWMATE TO ELIMINATE"
                      : `KILL UNLOCKS IN ${killSec}s`}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {livingCrew.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!room.canNormalKill}
                      onClick={() => onKill(m.id)}
                      className="hud-chamfer-sm flex items-center justify-between border border-red-400/70 bg-black/70 px-3 py-3 font-mono text-xs font-black uppercase text-red-100 transition hover:bg-red-600 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <span className="truncate">{m.nickname}</span>
                      <Skull className="h-3.5 w-3.5 shrink-0 text-red-400" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Imposter 3rd / 4th overflow power-up strip (never duplicates dock slots 1–2!) */}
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
                        className={`hud-chamfer-sm inline-flex items-center gap-1.5 border px-3.5 py-2 font-mono text-[10px] font-black uppercase transition ${
                          avail.usable
                            ? "border-purple-400 bg-purple-950/75 text-purple-100 hover:bg-purple-800"
                            : "cursor-not-allowed border-zinc-800 bg-zinc-950 text-zinc-500 opacity-55"
                        }`}
                      >
                        <PowerUpGlyph type={pw.powerUp} className="h-3.5 w-3.5" />
                        <span>{powerUpName(pw.powerUp)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : isDead ? (
            <div className="hud-panel border-red-500/45 px-6 py-4 text-center">
              <p className="font-mono text-sm font-black uppercase tracking-wider text-red-300">
                Eliminated — Spectator Mode
              </p>
              <p className="mt-1 font-mono text-[10px] text-zinc-400">
                // Power-ups lost. Stay silent!
              </p>
            </div>
          ) : isHostSpectator ? (
            <div className="hud-panel border-purple-400/50 px-6 py-4 text-center">
              <p className="font-mono text-sm font-black uppercase tracking-wider text-purple-200">
                Friends Mode — Host Console
              </p>
              <p className="mt-1 font-mono text-[10px] text-zinc-400">
                // Tap &ldquo;Host&rdquo; top-left if someone speaks.
              </p>
            </div>
          ) : (
            <div
              className={`relative flex h-full w-full flex-col items-center justify-center transition-opacity duration-300 ${
                isDiveIntro ? "pointer-events-none opacity-25" : "opacity-100"
              }`}
            >
              {/* Status hint directly above cards */}
              <div className="mb-1.5 h-5 flex items-center justify-center">
                {room.quickTradeActive ? (
                  <span className="rounded-full border border-amber-300/80 bg-amber-950/75 px-3 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-amber-200">
                    {selectedCardId ? "TAP A NODE IN THE CIRCLE →" : "TAP A CARD TO SEND"}
                  </span>
                ) : isDiveActive && dive ? (
                  <span className="rounded-full border border-red-400 bg-red-950/80 px-3 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-red-200 animate-pulse">
                    PASS DUMPSTER → @{dive.targetNickname}
                  </span>
                ) : self.isMyTurn ? (
                  <span className="rounded-full border border-amber-300/70 bg-amber-400/15 px-3 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-amber-200">
                    YOUR TURN // TAP OR DRAG → @{outNeighbour?.nickname}
                  </span>
                ) : (
                  <span className="font-mono text-[8.5px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                    {room.lastPassNote ?? `WAITING ON @${room.currentTurnNickname ?? "—"}`}
                  </span>
                )}
              </div>

              {/* Clean Fanned Tactical Colour Cards (ZERO filler numbers/bars!) */}
              <div className="relative flex h-[142px] sm:h-[164px] w-full items-end justify-center">
                {handItems.map((item, idx) => {
                  const total = handItems.length;
                  const mid = (total - 1) / 2;
                  const spread = total <= 4 ? 8 : total <= 6 ? 6 : 4;
                  const angle = (idx - mid) * spread;
                  const offsetX = (idx - mid) * Math.min(54, 240 / Math.max(1, total));
                  const offsetY = Math.abs(idx - mid) * 4;
                  const isDragging = drag?.cardId === item.id;
                  const isSelected = selectedCardId === item.id;

                  const isDumpster = item.kind === "DUMPSTER";
                  const meta = !isDumpster ? COLOUR_META[item.colour] : null;
                  const isMatch = !isDumpster && item.colour === self.assignedColour;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onPointerDown={(e) => handleCardDown(e, item.id)}
                      onPointerMove={handleCardMove}
                      onPointerUp={() => handleCardUp(item.id)}
                      onPointerCancel={() => setDrag(null)}
                      style={{
                        borderColor: isDumpster
                          ? "#f87171"
                          : isSelected
                          ? "#ffffff"
                          : isMatch
                          ? meta?.border
                          : meta?.border,
                        boxShadow: isDumpster
                          ? "0 0 22px rgba(239,68,68,0.45), 0 8px 20px rgba(0,0,0,0.65)"
                          : isSelected || isMatch
                          ? `0 0 24px ${meta?.glow}, 0 8px 22px rgba(0,0,0,0.7)`
                          : "0 8px 18px rgba(0,0,0,0.6)",
                        transform: `translate(${offsetX + (isDragging ? drag.dx : 0)}px, ${
                          offsetY +
                          (isDragging ? drag.dy : isSelected ? -18 : self.isMyTurn ? -4 : 0)
                        }px) rotate(${isDragging ? 0 : angle}deg) scale(${isDragging ? 1.1 : 1})`,
                        zIndex: isDragging ? 40 : isSelected ? 30 : idx + 1,
                      }}
                      className={`absolute bottom-1 flex h-[126px] w-[86px] sm:h-[146px] sm:w-[98px] flex-col rounded-xl border-2 bg-gradient-to-b from-[#171722] to-[#0a0a10] p-1.5 text-left transition-transform touch-none ${
                        isDragging ? "duration-0 cursor-grabbing" : "duration-150"
                      } ${
                        self.isMyTurn || room.quickTradeActive
                          ? "cursor-grab"
                          : "opacity-85 cursor-default"
                      }`}
                    >
                      {/* Clean top row: symbol + optional match star only */}
                      <div className="flex items-center justify-between px-0.5 pb-1">
                        {isDumpster ? (
                          <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        ) : (
                          <ColourSymbol colour={item.colour} className="h-3.5 w-3.5" />
                        )}
                        {isMatch && (
                          <span className="rounded bg-amber-300 px-1 font-mono text-[7.5px] font-black text-zinc-950 shadow">
                            ★
                          </span>
                        )}
                      </div>

                      {/* Luminous beveled colour glass pane */}
                      <div
                        className="card-glass-pane flex flex-1 w-full items-center justify-center rounded-lg border border-white/35"
                        style={{
                          background: isDumpster
                            ? "linear-gradient(160deg, #ef4444, #7f1d1d)"
                            : meta?.hex,
                        }}
                      >
                        {isDumpster ? (
                          <Trash2 className="h-9 w-9 text-red-100 drop-shadow" />
                        ) : (
                          <ColourSymbol
                            colour={item.colour}
                            className="h-9 w-9 text-white/95 drop-shadow-md"
                          />
                        )}
                      </div>

                      {/* Single crisp bottom colour label */}
                      <div className="pt-1 text-center">
                        <span
                          className="block truncate font-mono text-[8.5px] font-black uppercase tracking-widest"
                          style={{ color: isDumpster ? "#fecaca" : meta?.text }}
                        >
                          {isDumpster ? "DUMPSTER" : meta?.label}
                        </span>
                      </div>

                      {/* Floating TARGET MATCH badge only when selected */}
                      {isSelected && isMatch && (
                        <span className="pointer-events-none absolute -bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/50 bg-red-600/95 px-2 py-0.5 font-mono text-[7px] font-black uppercase tracking-wider text-white shadow-lg">
                          TARGET MATCH
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === BOTTOM SYMMETRICAL BASELINE (Decision 1A: IN bottom-left, OUT bottom-right ALWAYS!) === */}
      {!isImposter && (
        <div
          className={`flex shrink-0 items-end justify-between gap-2 transition-opacity duration-300 ${
            isDiveIntro ? "pointer-events-none opacity-25" : "opacity-100"
          }`}
        >
          {inBox}
          <span className="hidden sm:inline-block pb-1 font-mono text-[8px] font-bold uppercase tracking-[0.2em] text-zinc-600">
            {isClockwise ? "FLOW: CLOCKWISE ↻" : "FLOW: ANTICLOCKWISE ↺"}
          </span>
          {outBox}
        </div>
      )}
    </div>
  );
}
