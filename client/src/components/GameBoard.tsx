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
  KILL_COUNTDOWN_MS,
  TURN_AUTO_PASS_MS,
  type ClientRoomView,
  type PowerUpCard,
  type PowerUpType,
} from "@who-are-you/shared";
import { ColourSymbol } from "./ColourSymbol";
import { PowerUpOverlay } from "./PowerUpOverlay";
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
  if (type === "CHANGE_CARDS") return <Repeat2 className={`${className} text-amber-300`} />;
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

  const ks = room.killSequence;

  const outBoxRef = useRef<HTMLButtonElement | null>(null);
  const dragMovedRef = useRef(false);
  const lastAnimIdRef = useRef<string | null>(null);
  const prevTurnRef = useRef(false);
  const lastHeartbeatSecRef = useRef<number | null>(null);
  const prevPenaltyRef = useRef(false);

  // Sync clock offset to eliminate phone vs PC clock skew (fixes "17.0s" bug!)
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

  // Upgrade 4: Trigger sound + vibration + visual shake cues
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

  // Accurate clock-skew-corrected 4s turn countdown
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
  const otherLivingCrew = livingCrew.filter((m) => m.id !== self.id);
  const imposter = room.members.find((m) => m.role === "IMPOSTER");
  const myColourMeta = self.assignedColour ? COLOUR_META[self.assignedColour] : null;
  const myMatches = self.assignedColour
    ? self.colourCards.filter((c) => c.colour === self.assignedColour).length
    : 0;

  // Player screen border colour matching their identity!
  const screenBorderStyle = self.penaltyPulseActive
    ? undefined
    : isCrew && myColourMeta && !isDead
    ? {
        boxShadow: `inset 0 0 0 4px ${myColourMeta.border}, inset 0 0 26px ${myColourMeta.glow}`,
      }
    : isImposter
    ? {
        boxShadow: `inset 0 0 0 4px rgba(248,113,113,0.9), inset 0 0 28px rgba(239,68,68,0.45)`,
      }
    : isHostSpectator
    ? {
        boxShadow: `inset 0 0 0 3px rgba(192,132,252,0.7), inset 0 0 20px rgba(168,85,247,0.3)`,
      }
    : undefined;

  // ---------- UPGRADE 3: END-OF-GAME RECAP + UPGRADE 2: REMATCH ----------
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

        <div className="mx-auto my-auto w-full max-w-5xl rounded-3xl border-2 border-amber-400/70 bg-[#09090f]/95 p-4 sm:p-6 glow-amber">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center gap-3">
              <Trophy className={`h-9 w-9 ${crewWon ? "text-amber-300" : "text-red-400"}`} />
              <div>
                <h1
                  className={`text-2xl sm:text-3xl font-black leading-none ${
                    crewWon ? "text-amber-200" : "text-red-300"
                  }`}
                >
                  {crewWon ? "CREW WIN!" : "IMPOSTER WINS!"}
                </h1>
                <p className="mt-1 text-xs text-zinc-300">{room.winReason}</p>
              </div>
            </div>

            {recap && (
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-amber-200">
                  <Clock className="h-3.5 w-3.5" /> {formatDuration(recap.durationMs)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-red-500/50 bg-red-950/40 px-3 py-1 text-red-200">
                  <Skull className="h-3.5 w-3.5" /> Imp: {recap.imposterNickname}
                </span>
              </div>
            )}
          </div>

          {recap && (
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {/* Crewmate Progress (with exact shapes & progress at death!) */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-widest text-amber-300">
                  Crew Progress
                </h2>
                <div className="mt-2 space-y-1.5">
                  {recap.crewProgress.map((c) => {
                    const meta = c.colour ? COLOUR_META[c.colour] : null;
                    return (
                      <div
                        key={c.memberId}
                        className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {c.colour && meta && (
                            <span
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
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
                            <p className="font-mono text-[9px] text-zinc-500">
                              {meta?.label ?? "—"} {c.alive ? "• Alive" : "• At death"}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono font-black text-amber-200">
                          {c.progress}/{c.target}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Kills in Order */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-widest text-red-300">
                  Eliminations ({recap.kills.length})
                </h2>
                <div className="mt-2 space-y-1.5">
                  {recap.kills.length === 0 ? (
                    <p className="text-xs text-zinc-500">Nobody was killed!</p>
                  ) : (
                    recap.kills.map((k) => {
                      const meta = k.colour ? COLOUR_META[k.colour] : null;
                      return (
                        <div
                          key={`${k.order}_${k.victimId}`}
                          className="flex items-center justify-between rounded-xl border border-red-900/50 bg-red-950/25 px-2.5 py-1.5 text-xs"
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
                              <p className="font-mono text-[9px] text-red-300/75">
                                {k.method === "IMPENDING_DEATH" ? "Impending Death" : "Kill"} •{" "}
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
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3">
                <h2 className="font-mono text-[10px] font-black uppercase tracking-widest text-purple-300">
                  Power-Ups Used ({recap.powerUpsUsed.length})
                </h2>
                <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {recap.powerUpsUsed.length === 0 ? (
                    <p className="text-xs text-zinc-500">No power-ups were used.</p>
                  ) : (
                    recap.powerUpsUsed.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <PowerUpGlyph type={p.powerUp} className="h-3.5 w-3.5 shrink-0" />
                          <div className="min-w-0 leading-tight">
                            <p className="truncate font-bold text-zinc-100">
                              {powerUpName(p.powerUp)}
                            </p>
                            <p className="truncate font-mono text-[9px] text-zinc-400">
                              {p.byNickname}
                              {p.targetNickname ? ` → ${p.targetNickname}` : ""}
                              {p.secondTargetNickname ? ` & ${p.secondTargetNickname}` : ""}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-[9px] text-zinc-500 shrink-0 ml-1">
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
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" /> Rematch (New Imposter)
              </button>
              <button
                type="button"
                onClick={onBackToLobby}
                className="rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-xs font-bold text-zinc-200 hover:border-zinc-500"
              >
                Back to Lobby
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Neighbour lookup (swaps bottom corners with passing direction)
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
      if (room.dumpsterDive) return { usable: false, reason: "During Dive" };
      return { usable: true };
    }
    if (pw.powerUp === "IMPENDING_DEATH") {
      if (!room.canImpendingDeath) return { usable: false, reason: "At 15s" };
      return { usable: true };
    }
    if (pw.powerUp === "BLIND_OUT" || pw.powerUp === "CHANGE_CARDS") {
      if (room.curseActive) return { usable: false, reason: "Chained" };
      if (livingCrew.length < 2) return { usable: false, reason: "Need 2" };
      return { usable: true };
    }
    if (room.curseActive) return { usable: false, reason: "Chained" };
    if (self.powerUps.some((p) => p.powerUp !== "DUMPSTER_DIVE")) {
      return { usable: false, reason: "Use others first" };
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

  const inBox = (
    <div className="flex w-[138px] sm:w-[176px] flex-col justify-between rounded-2xl border-2 border-yellow-300/85 bg-gradient-to-br from-yellow-400 via-amber-300 to-yellow-400 px-2.5 py-2 text-zinc-950 glow-amber">
      <div className="flex items-center justify-between gap-1">
        <span className="rounded bg-zinc-950/15 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase">
          IN
        </span>
        <span className="truncate text-xs font-black">{inNeighbour?.nickname ?? "—"}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="font-mono text-[8px] font-bold uppercase text-zinc-900/70">Last</span>
        {self.lastIncoming ? (
          self.lastIncoming.kind === "DUMPSTER" ? (
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-black uppercase text-white">
              Dumpster
            </span>
          ) : self.lastIncoming.colour ? (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-black uppercase text-white shadow"
              style={{ backgroundColor: COLOUR_META[self.lastIncoming.colour].hex }}
            >
              <ColourSymbol colour={self.lastIncoming.colour} className="h-2.5 w-2.5" />
              {COLOUR_META[self.lastIncoming.colour].label}
            </span>
          ) : null
        ) : (
          <span className="font-mono text-[9px] text-zinc-800/60">—</span>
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
      className={`flex w-[138px] sm:w-[176px] flex-col justify-between rounded-2xl border-2 px-2.5 py-2 text-left text-zinc-950 transition-all ${
        drag?.nearOut
          ? "scale-105 border-white bg-yellow-200 shadow-[0_0_28px_rgba(253,224,71,0.9)]"
          : self.isMyTurn && !isDiveIntro
          ? "border-amber-100 bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-300 glow-amber"
          : "border-yellow-500/40 bg-yellow-500/35 opacity-60"
      }`}
    >
      <div className="flex items-center justify-between gap-1 w-full">
        <span className="rounded bg-zinc-950/15 px-1.5 py-0.5 font-mono text-[8px] font-black uppercase">
          OUT
        </span>
        <span className="truncate text-xs font-black">{outNeighbour?.nickname ?? "—"}</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-1 w-full">
        <span className="font-mono text-[8px] font-black uppercase">
          {drag?.nearOut ? "Release!" : self.isMyTurn ? "Tap / drag" : "Wait"}
        </span>
        {isClockwise ? <ArrowRight className="h-3.5 w-3.5" /> : <ArrowLeft className="h-3.5 w-3.5" />}
      </div>
    </button>
  );

  const handItems = isDiveActive
    ? self.dumpsterCards.map((d) => ({ id: d.id, kind: "DUMPSTER" as const }))
    : self.colourCards.map((c) => ({ id: c.id, kind: "COLOUR" as const, colour: c.colour }));

  return (
    <div
      style={screenBorderStyle}
      className={`relative flex h-dvh w-full flex-col justify-between overflow-hidden p-2.5 sm:p-3 gap-2 transition-shadow ${
        self.penaltyPulseActive ? "anim-penalty-border" : ""
      } ${hitShake ? "anim-hit-shake" : ""}`}
    >
      <PowerUpOverlay
          animation={room.activeAnimation}
          selfId={self.id}
          serverOffsetMs={serverOffsetRef.current}
        />

      {/* Friendly HTTP / iOS Vibration Info Toast */}
      {vibHint && (
        <div className="fixed left-1/2 top-16 z-50 w-[90%] max-w-md -translate-x-1/2 rounded-xl border border-purple-400/70 bg-zinc-950/95 px-3.5 py-2 text-center text-[11px] font-semibold text-purple-100 shadow-2xl">
          {vibHint}
        </div>
      )}

      {/* === ZOOMED-OUT KILL CIRCLE: WAITING -> CRIMSON X MARK -> SHRINK CIRCLE -> 3, 2, 1 === */}
      {ks && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#06060b]/94 p-4 backdrop-blur-md">
          {(() => {
            // Show all Crewmates during WAITING_FOR_KILL / MARK_X (including victim with giant X),
            // then ONLY living Crewmates during RESUME_COUNTDOWN so the circle visibly SHRINKS!
            const ringMembers = room.members
              .filter((m) => {
                if (!m.isPlaying || m.role !== "CREWMATE") return false;
                if (ks.phase === "RESUME_COUNTDOWN") return m.alive;
                return m.alive || m.id === ks.targetMemberId;
              })
              .sort((a, b) => a.seatIndex - b.seatIndex);

            const ringSize =
              ks.phase === "RESUME_COUNTDOWN"
                ? Math.max(190, Math.min(270, 150 + ringMembers.length * 22))
                : 290;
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
                      ? "Time's Up — Tap a Crewmate to Kill!"
                      : "0s! Cards Paused — Imposter Is Choosing..."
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
                  {/* Circle track shrinks smoothly */}
                  <div
                    className={`absolute inset-4 rounded-full border-2 border-dashed transition-all duration-700 ${
                      ks.phase === "RESUME_COUNTDOWN"
                        ? "border-amber-400/75"
                        : "border-red-500/70 animate-pulse"
                    }`}
                  />

                  {/* Centre readout: 3, 2, 1 OR waiting icon */}
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                    {ks.phase === "RESUME_COUNTDOWN" ? (
                      <span
                        key={resumeNum}
                        className="block font-mono text-7xl font-black text-amber-300 drop-shadow-[0_0_24px_rgba(251,191,36,0.75)] anim-count-pop"
                      >
                        {resumeNum}
                      </span>
                    ) : (
                      <Skull className="mx-auto h-11 w-11 text-red-500/80 anim-heartbeat" />
                    )}
                  </div>

                  {/* Positioned Players around the Ring */}
                  {ringMembers.map((m, idx) => {
                    const angle =
                      (idx / Math.max(1, ringMembers.length)) * Math.PI * 2 -
                      Math.PI / 2;
                    const x = 50 + Math.cos(angle) * radiusPct;
                    const y = 50 + Math.sin(angle) * radiusPct;
                    const isMarked =
                      ks.phase === "MARK_X" && ks.targetMemberId === m.id;
                    const clickable = isImposter && ks.phase === "WAITING_FOR_KILL";

                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={!clickable}
                        onClick={() => clickable && onKill(m.id)}
                        style={{ left: `${x}%`, top: `${y}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 min-w-[78px] rounded-2xl border-2 px-3 py-2 text-center text-xs font-black shadow-xl transition-all duration-500 ${
                          isMarked && !ks.savedByLife
                            ? "border-red-400 bg-red-950/90 text-red-100 scale-110 z-20"
                            : isMarked && ks.savedByLife
                            ? "border-emerald-400 bg-emerald-950/90 text-emerald-100 scale-110 z-20"
                            : clickable
                            ? "border-red-400/80 bg-zinc-900 text-zinc-100 hover:bg-red-600 hover:text-white hover:scale-105 cursor-pointer"
                            : "border-zinc-700 bg-zinc-900/95 text-zinc-200 cursor-default"
                        }`}
                      >
                        <span className="block truncate max-w-[76px]">{m.nickname}</span>

                        {/* Giant crimson X mark slammed onto victim! */}
                        {isMarked && !ks.savedByLife && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <X className="h-14 w-14 stroke-[4.5] text-red-500 drop-shadow-[0_0_16px_rgba(239,68,68,0.95)] anim-x-slam" />
                          </span>
                        )}

                        {isMarked && ks.savedByLife && (
                          <span className="pointer-events-none absolute -top-2 -right-2 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-black text-zinc-950">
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

      {/* POWER-UP CONFIRM MODAL */}
      {confirmPw && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setConfirmPw(null)}
        >
          <div
            className={`w-full max-w-md rounded-3xl border-2 bg-[#09090f] p-5 shadow-2xl ${
              isImposter ? "border-red-500/75 glow-red" : "border-purple-400/75 glow-purple"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <div className="flex items-center gap-2">
                <PowerUpGlyph type={confirmPw.powerUp} className="h-5 w-5" />
                <h3 className="text-lg font-black text-zinc-100">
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

            <p className="mt-2 text-xs text-zinc-300">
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
                  <p className="font-mono text-[10px] uppercase text-zinc-400">
                    {confirmPw.powerUp === "DUMPSTER_DIVE" ? "Pick target:" : "Target 1:"}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {livingCrew.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTarget1(m.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                          target1 === m.id
                            ? "border-red-400 bg-red-600/35 text-white"
                            : "border-zinc-700 bg-zinc-900 text-zinc-300"
                        }`}
                      >
                        {m.nickname}
                      </button>
                    ))}
                  </div>
                </div>
                {(confirmPw.powerUp === "BLIND_OUT" ||
                  confirmPw.powerUp === "CHANGE_CARDS") && (
                  <div>
                    <p className="font-mono text-[10px] uppercase text-zinc-400">Target 2:</p>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {livingCrew
                        .filter((m) => m.id !== target1)
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setTarget2(m.id)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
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
                className="flex-1 rounded-xl border border-zinc-700 py-2.5 text-xs font-bold text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitConfirmedPowerUp}
                className={`flex-1 rounded-xl py-2.5 text-xs font-black uppercase tracking-wider text-white ${
                  isImposter ? "bg-red-600 hover:bg-red-500" : "bg-purple-600 hover:bg-purple-500"
                }`}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FRIENDS-MODE HOST ANTI-TALKING DRAWER */}
      {hostModalOpen && room.hostCrewPowerUps && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setHostModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border-2 border-amber-400/60 bg-[#09090f] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <h3 className="text-base font-black text-amber-200">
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
                  className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2"
                >
                  <span className="text-xs font-black text-zinc-100">{entry.nickname}</span>
                  <div className="flex flex-wrap gap-1">
                    {entry.powerUps.length === 0 ? (
                      <span className="text-[10px] text-zinc-500">None</span>
                    ) : (
                      entry.powerUps.map((pw) => (
                        <button
                          key={pw.id}
                          type="button"
                          onClick={() => onHostRemovePowerUp(entry.memberId, pw.id)}
                          className="rounded-lg border border-red-500/60 bg-red-950/60 px-2 py-1 text-[10px] font-bold text-red-200 hover:bg-red-600"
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

      {/* === TOP ROW: Colour/Role | Purple Power-Up Slot (max 2 sections) | Timer + Toggles === */}
      <div className="grid shrink-0 grid-cols-12 gap-2 items-stretch">
        {/* TOP-LEFT */}
        <div
          className="col-span-4 flex items-center justify-between gap-2 rounded-2xl border-2 px-2.5 py-1.5 bg-[#09090f]/95"
          style={{
            borderColor: myColourMeta ? myColourMeta.border : isImposter ? "#f87171" : "#c084fc",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="h-9 w-9 shrink-0 rounded-xl border-2 border-white/60 flex items-center justify-center"
              style={{
                backgroundColor: myColourMeta
                  ? myColourMeta.hex
                  : isImposter
                  ? "#dc2626"
                  : "#7e22ce",
              }}
            >
              {isCrew && self.assignedColour ? (
                <ColourSymbol colour={self.assignedColour} className="h-5 w-5" />
              ) : isImposter ? (
                <Skull className="h-5 w-5 text-white" />
              ) : (
                <Shield className="h-5 w-5 text-white" />
              )}
            </div>
            <div className="min-w-0 leading-tight">
              <p className="font-mono text-[8px] font-bold uppercase tracking-wider text-zinc-400">
                {isDead ? "Spectator" : isCrew ? "Your Colour" : isImposter ? "Imposter" : "Host"}
              </p>
              <p className="truncate text-xs sm:text-sm font-black text-zinc-100">
                {isCrew && myColourMeta ? myColourMeta.label : isImposter ? "Hunt Crew" : "Watching"}
              </p>
            </div>
          </div>
          {isCrew && !isDead && (
            <span className="font-mono text-base sm:text-lg font-black text-zinc-100 shrink-0">
              {myMatches}/{room.roundCrewCount}
            </span>
          )}
        </div>

        {/* TOP-CENTRE: PURPLE POWER-UP SLOT (strictly clipped, max 2 sections, single source of truth!) */}
        <div className="col-span-4 flex flex-col overflow-hidden rounded-2xl border-2 border-purple-400/80 bg-gradient-to-b from-purple-950/90 to-fuchsia-950/80 glow-purple h-[62px]">
          <div className="shrink-0 border-b border-purple-400/35 bg-purple-950/90 px-2 py-0.5 text-center font-mono text-[8px] font-black uppercase tracking-[0.2em] text-purple-200">
            Power-Ups ({self.powerUps.length})
          </div>
          <div className="grid flex-1 min-h-0 grid-cols-2 divide-x divide-purple-400/35 overflow-hidden">
            {[pw1, pw2].map((pw, idx) => {
              if (!pw) {
                return (
                  <div key={idx} className="flex items-center justify-center overflow-hidden">
                    <span className="font-mono text-[9px] text-purple-300/40">Empty</span>
                  </div>
                );
              }
              const avail = getPowerUpAvailability(pw);
              const chained = room.curseActive && isImposter && pw.powerUp !== "IMPENDING_DEATH";
              return (
                <button
                  key={pw.id}
                  type="button"
                  disabled={!avail.usable || isDiveIntro || isDead}
                  onClick={() => openPowerUpConfirm(pw)}
                  title={avail.reason ?? `Tap to use ${powerUpName(pw.powerUp)}`}
                  className={`flex min-w-0 items-center justify-center gap-1 overflow-hidden px-1.5 text-[10px] font-black transition ${
                    avail.usable
                      ? pw.powerUp === "IMPENDING_DEATH"
                        ? "bg-red-600/60 text-white hover:bg-red-500 animate-pulse"
                        : "bg-purple-500/30 text-purple-50 hover:bg-purple-500/50"
                      : "opacity-45 cursor-not-allowed text-purple-200/75"
                  }`}
                >
                  {chained ? (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-purple-300" />
                  ) : (
                    <PowerUpGlyph type={pw.powerUp} className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span className="truncate">{powerUpName(pw.powerUp)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* TOP-RIGHT: KILL TIMER + SEPARATE MUTE, VIBRATION & FULLSCREEN TOGGLES */}
        <div
          className={`col-span-4 flex items-center justify-between gap-1.5 rounded-2xl border-2 px-2.5 py-1.5 bg-[#09090f]/95 ${
            room.curseActive
              ? "border-purple-400 glow-purple"
              : killUrgent
              ? "border-red-500 glow-red"
              : "border-zinc-700/80"
          }`}
        >
          <div className="min-w-0 leading-tight">
            <p className="font-mono text-[8px] font-bold uppercase text-zinc-400">
              {room.curseActive
                ? "CURSED"
                : room.quickTradeActive
                ? `QT ${Math.ceil(room.quickTradeRemainingMs / 1000)}s`
                : room.killCountdownFrozen
                ? "PAUSED"
                : killSec === 0
                ? "KILL!"
                : "TIMER"}
            </p>
            <p
              className={`font-mono text-xl sm:text-2xl font-black tabular-nums leading-none ${
                room.curseActive
                  ? "text-purple-300"
                  : killUrgent || killSec === 0
                  ? "text-red-400 animate-pulse"
                  : "text-amber-300"
              }`}
            >
              {killSec}s
            </p>
            <div className="h-1 w-14 sm:w-20 overflow-hidden rounded-full bg-zinc-800 mt-0.5">
              <div
                className={`h-full transition-all duration-200 ${
                  room.curseActive ? "bg-purple-400" : killUrgent ? "bg-red-500" : "bg-amber-400"
                }`}
                style={{ width: `${Math.min(100, (room.killRemainingMs / KILL_COUNTDOWN_MS) * 100)}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSoundMuted(sfx.toggleSound())}
              className={`rounded-lg border p-1.5 transition ${
                soundMuted
                  ? "border-zinc-700 bg-zinc-900 text-zinc-500"
                  : "border-amber-400/50 bg-amber-400/15 text-amber-200"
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
              className={`rounded-lg border p-1.5 transition ${
                vibOn
                  ? "border-purple-400/50 bg-purple-400/15 text-purple-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-500"
              }`}
              title={vibOn ? "Turn vibration off" : "Turn vibration on"}
            >
              <Vibrate className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-300 hover:border-amber-400"
              title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            </button>
            {room.isRoomController && room.settings.mode === "FRIENDS" && (
              <button
                type="button"
                onClick={() => setHostModalOpen(true)}
                className="rounded-lg border border-amber-400/60 bg-amber-400/15 px-1.5 py-1 font-mono text-[8px] font-black uppercase text-amber-200"
              >
                Host
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAbout}
              className="hidden sm:inline-flex rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-zinc-400 hover:border-purple-400"
              title="About"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* === CENTRE AREA === */}
      <div className="relative flex flex-1 min-h-0 flex-col items-center justify-center gap-2 overflow-hidden">
        {/* DUMPSTER DIVE INTRO ZOOM-OUT RING */}
        {isDiveIntro && dive && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#06060b]/92 backdrop-blur-sm">
            <div className="relative h-[200px] w-[280px] sm:h-[220px] sm:w-[320px]">
              <div className="absolute inset-5 rounded-full border-2 border-dashed border-red-500/60 animate-pulse" />
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                <Trash2 className="mx-auto h-7 w-7 text-red-400" />
                <p className="font-mono text-[10px] font-black uppercase text-red-300">
                  Dumpster Dive!
                </p>
              </div>
              {livingCrew.map((m, idx) => {
                const a = (idx / Math.max(1, livingCrew.length)) * Math.PI * 2 - Math.PI / 2;
                const x = 50 + Math.cos(a) * 42;
                const y = 50 + Math.sin(a) * 40;
                const isTarget = m.id === dive.targetMemberId;
                return (
                  <div
                    key={m.id}
                    style={{ left: `${x}%`, top: `${y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 px-2.5 py-1 text-[10px] font-black ${
                      isTarget
                        ? "border-red-400 bg-red-600 text-white anim-holder-red z-10"
                        : "border-zinc-700 bg-zinc-900 text-zinc-200"
                    }`}
                  >
                    {m.nickname}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DE-CLUSTERED IMPOSTER SCREEN (NO DUPLICATE POWER-UPS, NO YELLOW PASS BOXES!) */}
        {isImposter ? (
          <div className="flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-3 px-2">
            <div className="w-full rounded-3xl border-2 border-red-500/55 bg-red-950/20 p-4 sm:p-5 glow-red">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-black uppercase tracking-widest text-red-200">
                  {room.curseActive ? (
                    <Lock className="h-4 w-4 text-purple-300" />
                  ) : (
                    <Skull className="h-4 w-4 text-red-400" />
                  )}
                  {room.curseActive
                    ? "Chained by Curse — Only Impending Death works!"
                    : room.canNormalKill
                    ? "Tap a Crewmate to Eliminate"
                    : `Kill unlocks in ${killSec}s`}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {livingCrew.length} Crew Alive {dive ? "• Dive Active!" : ""}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {livingCrew.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!room.canNormalKill}
                    onClick={() => onKill(m.id)}
                    className="flex items-center justify-between rounded-2xl border-2 border-red-400/65 bg-black/75 px-4 py-3.5 text-sm font-black text-red-100 transition hover:bg-red-600 hover:text-white active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <span className="truncate">{m.nickname}</span>
                    <Skull className="h-4 w-4 shrink-0 text-red-400" />
                  </button>
                ))}
              </div>
            </div>

            {/* Only render 3rd+ overflow power-up here so slots 1 & 2 never duplicate! */}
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
                      className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-4 py-2 text-xs font-black transition ${
                        avail.usable
                          ? "border-purple-400 bg-purple-950/70 text-purple-100 hover:bg-purple-800"
                          : "border-zinc-800 bg-zinc-950 text-zinc-500 opacity-50 cursor-not-allowed"
                      }`}
                    >
                      <PowerUpGlyph type={pw.powerUp} />
                      <span>{powerUpName(pw.powerUp)}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <p className="font-mono text-[10px] text-zinc-500">
              {room.lastPassNote ?? "Tap a power-up in the purple slot above to activate."}
            </p>
          </div>
        ) : room.quickTradeActive && isCrew && !isDead ? (
          <div className="w-full max-w-2xl rounded-2xl border-2 border-amber-300/80 bg-amber-950/30 p-3 text-center glow-amber">
            <p className="font-mono text-[10px] font-black uppercase tracking-widest text-amber-200">
              Quick Trade ({Math.ceil(room.quickTradeRemainingMs / 1000)}s) —{" "}
              {selectedCardId ? "Tap a Crewmate to send!" : "Tap a card below first!"}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {otherLivingCrew.map((m) => (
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
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-amber-300/70 bg-black/80 px-3.5 py-2 text-xs font-black text-amber-100 hover:bg-amber-400 hover:text-zinc-950 disabled:opacity-40"
                >
                  <Zap className="h-3 w-3" /> {m.nickname} ({m.colourCardCount})
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {isDead ? (
              <div className="rounded-2xl border border-red-500/40 bg-red-950/30 px-5 py-3 text-center">
                <p className="font-black text-red-300">Eliminated — Spectator Mode</p>
                <p className="text-[11px] text-zinc-400">Your power-ups were lost. Stay silent!</p>
              </div>
            ) : isDiveActive && dive ? (
              <div className="rounded-full border border-red-400 bg-red-950/70 px-4 py-1 font-mono text-xs font-black uppercase text-red-200 animate-pulse">
                Dumpster Dive — Pass all 6 to {dive.targetNickname}!
              </div>
            ) : self.isMyTurn ? (
              <div className="rounded-full border border-amber-300/80 bg-amber-400/20 px-4 py-1 font-mono text-xs font-black uppercase tracking-widest text-amber-200 animate-pulse">
                Your Turn ({(turnMsLeft / 1000).toFixed(1)}s) → {outNeighbour?.nickname}
              </div>
            ) : (
              <div className="rounded-full border border-zinc-800 bg-zinc-950/85 px-4 py-1 font-mono text-[11px] font-bold text-zinc-300">
                {room.lastPassNote ?? `Turn: ${room.currentTurnNickname ?? "—"}`}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-1.5">
              {livingCrew.map((m) => (
                <span
                  key={m.id}
                  className={`rounded-xl border px-2.5 py-0.5 text-[10px] font-bold ${
                    dive?.targetMemberId === m.id
                      ? "border-red-400 bg-red-600/40 text-red-100"
                      : m.id === room.currentTurnMemberId
                      ? "border-amber-300 bg-amber-400/20 text-amber-200"
                      : "border-zinc-800 bg-zinc-950/70 text-zinc-400"
                  }`}
                >
                  {m.nickname}
                  {dive && m.dumpsterCardCount > 0 ? ` • ${m.dumpsterCardCount}D` : ""}
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      {/* === BOTTOM ROW (ONLY shown for Crewmates / passing — NOT Imposter!) === */}
      {!isImposter && (
        <div
          className={`flex shrink-0 items-end justify-between gap-2 pb-0.5 transition-opacity duration-500 ${
            isDiveIntro ? "opacity-20 pointer-events-none" : "opacity-100"
          }`}
        >
          {isClockwise ? inBox : outBox}

          <div className="relative flex h-[126px] flex-1 min-w-0 items-end justify-center">
            {isCrew && !isDead ? (
              handItems.map((item, idx) => {
                const total = handItems.length;
                const mid = (total - 1) / 2;
                const spread = total <= 4 ? 9 : total <= 6 ? 6.5 : 4.5;
                const angle = (idx - mid) * spread;
                const offsetX = (idx - mid) * Math.min(54, 270 / Math.max(1, total));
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
                      background: isDumpster
                        ? "linear-gradient(155deg, rgba(185,28,28,0.65), rgba(24,24,27,0.95))"
                        : meta?.bg,
                      borderColor: isDumpster
                        ? "#f87171"
                        : isSelected
                        ? "#ffffff"
                        : isMatch
                        ? "#fde047"
                        : meta?.border,
                      transform: `translate(${offsetX + (isDragging ? drag.dx : 0)}px, ${
                        offsetY + (isDragging ? drag.dy : isSelected ? -16 : self.isMyTurn ? -4 : 0)
                      }px) rotate(${isDragging ? 0 : angle}deg) scale(${isDragging ? 1.12 : 1})`,
                      zIndex: isDragging ? 40 : isSelected ? 30 : idx + 1,
                    }}
                    className={`absolute bottom-1 flex h-[112px] w-[76px] sm:h-[122px] sm:w-[84px] flex-col justify-between rounded-2xl border-2 p-2 text-left transition-transform touch-none ${
                      isDragging ? "duration-0 cursor-grabbing" : "duration-150"
                    } ${
                      self.isMyTurn || room.quickTradeActive ? "cursor-grab" : "opacity-80 cursor-default"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      {isDumpster ? (
                        <Trash2 className="h-3.5 w-3.5 text-red-300" />
                      ) : (
                        <ColourSymbol colour={item.colour} className="h-3.5 w-3.5" />
                      )}
                      {isMatch && (
                        <span className="rounded bg-yellow-300 px-1 text-[8px] font-black text-zinc-950">
                          ★
                        </span>
                      )}
                    </div>
                    <div className="my-auto flex items-center justify-center">
                      {isDumpster ? (
                        <Trash2 className="h-9 w-9 text-red-400" />
                      ) : (
                        <ColourSymbol colour={item.colour} className="h-9 w-9 drop-shadow" />
                      )}
                    </div>
                    <span
                      className="truncate font-mono text-[8px] font-black uppercase tracking-tight"
                      style={{ color: isDumpster ? "#fecaca" : meta?.text }}
                    >
                      {isDumpster ? "Dumpster" : meta?.label}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-950/90 px-4 py-3 text-center text-[11px] text-zinc-400">
                {isDead ? "Watching as spectator..." : "Friends Host — monitoring game."}
              </div>
            )}
          </div>

          {isClockwise ? outBox : inBox}
        </div>
      )}
    </div>
  );
}
