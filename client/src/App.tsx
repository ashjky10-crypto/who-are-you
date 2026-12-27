import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  Bot,
  Camera,
  Check,
  Copy,
  Crown,
  Info,
  LogOut,
  Play,
  RotateCcw,
  RotateCw,
  Skull,
  Trash2,
  UserPlus,
  Users,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  QUICK_TRADE_OPTIONS,
  normalizeRoomCode,
  type ActionAck,
  type ClientRoomView,
  type CrewPowerUpType,
  type GameMode,
  type ImposterPowerUpType,
  type JoinAck,
  type RoomSettings,
} from "@who-are-you/shared";
import {
  clearSession,
  getSocket,
  loadSavedNickname,
  loadSession,
  saveNickname,
  saveSession,
} from "./lib/socket";
import { AboutModal } from "./components/AboutModal";
import { GameBoard } from "./components/GameBoard";
import { PortraitHint } from "./components/PortraitHint";
import { PowerUpPickScreen } from "./components/PowerUpPickScreen";
import { QrScannerModal } from "./components/QrScannerModal";

function requestFullscreenSafe(): void {
  try {
    if (
      typeof document !== "undefined" &&
      !document.fullscreenElement &&
      typeof document.documentElement.requestFullscreen === "function"
    ) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  } catch {
    // Fail silently on browsers that don't support fullscreen (e.g., iOS Safari)
  }
}

function getInitialJoinCode(): string {
  const match = window.location.pathname.match(/^\/join\/([a-zA-Z0-9]{1,6})/);
  return match ? normalizeRoomCode(match[1]) : "";
}

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback (required on plain http:// LAN IPs)
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function App() {
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<ClientRoomView | null>(null);
  const [token, setToken] = useState<string>("");
  const [nickname, setNickname] = useState<string>(() => loadSavedNickname());
  const [createMode, setCreateMode] = useState<GameMode>("ONLINE");
  const [joinCode, setJoinCode] = useState<string>(() => getInitialJoinCode());
  const [scannedNotice, setScannedNotice] = useState<string | null>(null);
  const [lanIp, setLanIp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Auto-dismiss error toast after 3.5s so Imposter/Crew alerts NEVER stay stuck on screen!
  useEffect(() => {
    if (!error) return;
    const tid = setTimeout(() => setError(null), 3500);
    return () => clearTimeout(tid);
  }, [error]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissPortrait, setDismissPortrait] = useState(false);

  const isDirectJoinRoute = window.location.pathname.startsWith("/join/");

  // Fetch LAN IP in dev so QR codes generated on localhost work on real phones over Wi-Fi!
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data: { lanIp?: string | null }) => {
        if (data?.lanIp) setLanIp(data.lanIp);
      })
      .catch(() => {});
  }, []);

  // Check viewport orientation for gentle landscape hint
  useEffect(() => {
    const check = () => {
      const mobilePortrait = window.innerWidth < 680 && window.innerHeight > window.innerWidth;
      setIsPortrait(mobilePortrait);
    };
    check();
    window.addEventListener("resize", check);
    window.addEventListener("orientationchange", check);
    return () => {
      window.removeEventListener("resize", check);
      window.removeEventListener("orientationchange", check);
    };
  }, []);

  // Connect Socket.IO & auto-reconnect saved session if phone refreshed/locked
  useEffect(() => {
    const socket = getSocket();

    const tryReconnect = () => {
      const saved = loadSession();
      if (!saved) return;
      socket.emit(
        "lobby:join",
        {
          code: saved.code,
          nickname: saved.nickname,
          token: saved.token,
        },
        (ack: JoinAck) => {
          if (ack.ok && ack.room && ack.token && ack.code && ack.memberId) {
            setToken(ack.token);
            setRoom(ack.room);
            saveSession({
              code: ack.code,
              token: ack.token,
              memberId: ack.memberId,
              nickname: saved.nickname,
            });
            if (window.location.pathname !== `/lobby/${ack.code}`) {
              window.history.replaceState(null, "", `/lobby/${ack.code}`);
            }
          } else if (!ack.ok && ack.error?.includes("not found")) {
            clearSession();
          }
        }
      );
    };

    const onConnect = () => {
      setConnected(true);
      tryReconnect();
    };
    const onDisconnect = () => setConnected(false);
    const onRoomState = (next: ClientRoomView) => setRoom(next);
    const onKicked = (payload: { message?: string }) => {
      clearSession();
      setRoom(null);
      setToken("");
      setError(payload?.message ?? "You were removed from the lobby.");
      window.history.replaceState(null, "", "/");
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room:state", onRoomState);
    socket.on("room:kicked", onKicked);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room:state", onRoomState);
      socket.off("room:kicked", onKicked);
    };
  }, []);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nickname.trim();
    if (!clean) {
      setError("Enter a nickname to create a room.");
      return;
    }
    setError(null);
    setBusy(true);
    saveNickname(clean);
    getSocket().emit(
      "lobby:create",
      { nickname: clean, mode: createMode },
      (ack: JoinAck) => {
        setBusy(false);
        if (!ack.ok || !ack.room || !ack.token || !ack.code || !ack.memberId) {
          setError(ack.error ?? "Failed to create room.");
          return;
        }
        setToken(ack.token);
        setRoom(ack.room);
        saveSession({
          code: ack.code,
          token: ack.token,
          memberId: ack.memberId,
          nickname: clean,
        });
        window.history.replaceState(null, "", `/lobby/${ack.code}`);
      }
    );
  };

  const handleJoinRoom = useCallback((codeOverride?: string) => {
    const cleanName = nickname.trim();
    const cleanCode = normalizeRoomCode(codeOverride ?? joinCode);
    if (!cleanName) {
      setError("Enter your nickname first.");
      return;
    }
    if (cleanCode.length !== 6) {
      setError("Enter a valid 6-character room code.");
      return;
    }
    setError(null);
    setBusy(true);
    requestFullscreenSafe();
    saveNickname(cleanName);
    getSocket().emit(
      "lobby:join",
      { code: cleanCode, nickname: cleanName },
      (ack: JoinAck) => {
        setBusy(false);
        if (!ack.ok || !ack.room || !ack.token || !ack.code || !ack.memberId) {
          setError(ack.error ?? "Could not join room.");
          return;
        }
        setToken(ack.token);
        setRoom(ack.room);
        saveSession({
          code: ack.code,
          token: ack.token,
          memberId: ack.memberId,
          nickname: cleanName,
        });
        window.history.replaceState(null, "", `/lobby/${ack.code}`);
      }
    );
  }, [nickname, joinCode]);

  const handleQrDetected = useCallback(
    (code: string) => {
      setScannerOpen(false);
      setJoinCode(code);
      setError(null);
      window.history.replaceState(null, "", `/join/${code}`);
      if (nickname.trim()) {
        handleJoinRoom(code);
      } else {
        setScannedNotice(`Room ${code} scanned! Enter your nickname to jump straight in.`);
      }
    },
    [nickname, handleJoinRoom]
  );

  const emitSettings = (patch: Partial<RoomSettings>) => {
    if (!room || !token) return;
    getSocket().emit(
      "lobby:update_settings",
      { code: room.code, token, patch },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not update settings.");
        else setError(null);
      }
    );
  };

  const handleAddBot = () => {
    if (!room || !token) return;
    getSocket().emit("lobby:add_bot", { code: room.code, token }, (ack: ActionAck) => {
      if (!ack.ok) setError(ack.error ?? "Cannot add bot.");
      else setError(null);
    });
  };

  const handleRemoveMember = (targetMemberId: string) => {
    if (!room || !token) return;
    getSocket().emit(
      "lobby:remove_member",
      { code: room.code, token, targetMemberId },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Cannot remove player.");
      }
    );
  };

  const handleStart = () => {
    if (!room || !token) return;
    requestFullscreenSafe();
    getSocket().emit("lobby:start", { code: room.code, token }, (ack: ActionAck) => {
      if (!ack.ok) setError(ack.error ?? "Cannot start game.");
      else setError(null);
    });
  };

  const handleBackToLobby = () => {
    if (!room || !token) return;
    getSocket().emit("lobby:back", { code: room.code, token }, (ack: ActionAck) => {
      if (!ack.ok) setError(ack.error ?? "Cannot return to lobby.");
    });
  };

  const handleRematch = () => {
    if (!room || !token) return;
    getSocket().emit("lobby:rematch", { code: room.code, token }, (ack: ActionAck) => {
      if (!ack.ok) setError(ack.error ?? "Could not start rematch.");
      else setError(null);
    });
  };

  const handleSetCrewPowerUps = (powerUps: CrewPowerUpType[]) => {
    if (!room || !token) return;
    getSocket().emit(
      "game:set_crew_powerups",
      { code: room.code, token, powerUps },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not update Crew power-ups.");
        else setError(null);
      }
    );
  };

  const handleConfirmCrewPowerUps = () => {
    if (!room || !token) return;
    getSocket().emit(
      "game:confirm_crew_powerups",
      { code: room.code, token },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not lock Crew power-ups.");
        else setError(null);
      }
    );
  };

  const handleConfirmImposterPowerUps = (powerUps: ImposterPowerUpType[]) => {
    if (!room || !token) return;
    getSocket().emit(
      "game:confirm_imposter_powerups",
      { code: room.code, token, powerUps },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not lock Imposter power-ups.");
        else setError(null);
      }
    );
  };

  const handlePassCard = (cardId: string, targetMemberId?: string) => {
    if (!room || !token) return;
    getSocket().emit(
      "game:pass_card",
      { code: room.code, token, cardId, targetMemberId },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not pass card.");
        else setError(null);
      }
    );
  };

  const handleKill = (targetMemberId: string) => {
    if (!room || !token) return;
    getSocket().emit(
      "game:kill",
      { code: room.code, token, targetMemberId },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Kill failed.");
        else setError(null);
      }
    );
  };

  const handleUsePowerUp = (
    powerUpId: string,
    targetMemberId?: string,
    secondTargetMemberId?: string
  ) => {
    if (!room || !token) return;
    getSocket().emit(
      "game:use_powerup",
      { code: room.code, token, powerUpId, targetMemberId, secondTargetMemberId },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not use power-up.");
        else setError(null);
      }
    );
  };

  const handleHostRemovePowerUp = (targetMemberId: string, powerUpId: string) => {
    if (!room || !token) return;
    getSocket().emit(
      "host:remove_powerup",
      { code: room.code, token, targetMemberId, powerUpId },
      (ack: ActionAck) => {
        if (!ack.ok) setError(ack.error ?? "Could not remove power-up.");
        else setError(null);
      }
    );
  };

  const handleLeave = () => {
    clearSession();
    setRoom(null);
    setToken("");
    setError(null);
    window.history.replaceState(null, "", "/");
  };

  const getJoinBaseUrl = useCallback(() => {
    const { protocol, hostname, port, origin } = window.location;
    const isLocalHost = hostname === "localhost" || hostname === "127.0.0.1";
    if (isLocalHost && lanIp) {
      return `${protocol}//${lanIp}${port ? `:${port}` : ""}`;
    }
    return origin;
  }, [lanIp]);

  const copyRoomCode = async () => {
    if (!room) return;
    const ok = await copyTextReliable(room.code);
    if (ok) {
      setCopied("code");
      setTimeout(() => setCopied(null), 1600);
    } else {
      window.prompt("Copy this room code:", room.code);
    }
  };

  const copyJoinLink = async () => {
    if (!room) return;
    const link = `${getJoinBaseUrl()}/join/${room.code}`;
    const ok = await copyTextReliable(link);
    if (ok) {
      setCopied("link");
      setTimeout(() => setCopied(null), 1800);
    } else {
      window.prompt("Copy this join link:", link);
    }
  };

  // ---------- Stage 2: Power-Up Selection & 1s Peek ----------
  if (
    room &&
    (room.phase === "CREW_PICK_POWERUPS" ||
      room.phase === "IMPOSTER_PEEK" ||
      room.phase === "IMPOSTER_PICK_POWERUPS")
  ) {
    return (
      <div className="flex min-h-dvh flex-col justify-between p-3 sm:p-5 gap-2">
        {isPortrait && !dismissPortrait && (
          <PortraitHint onDismiss={() => setDismissPortrait(true)} />
        )}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-black uppercase tracking-[0.22em] text-purple-300">
              Room {room.code}
            </span>
            <span className="rounded-full border border-red-500/40 bg-red-950/40 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-red-300 inline-flex items-center gap-1">
              <VolumeX className="h-3 w-3" /> No talking
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-300 hover:border-purple-400"
            >
              <Info className="h-3.5 w-3.5" /> About
            </button>
            <button
              type="button"
              onClick={handleLeave}
              className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-400 hover:text-red-300"
            >
              Leave
            </button>
          </div>
        </header>

        {error && (
          <button
            type="button"
            onClick={() => setError(null)}
            className="mx-auto w-full max-w-4xl rounded-xl border border-red-500/50 bg-red-950/75 px-3 py-1.5 text-center text-xs font-semibold text-red-200 hover:bg-red-900/75 transition"
          >
            {error} <span className="ml-2 opacity-60">✕</span>
          </button>
        )}

        <PowerUpPickScreen
          room={room}
          onSetCrewPowerUps={handleSetCrewPowerUps}
          onConfirmCrewPowerUps={handleConfirmCrewPowerUps}
          onConfirmImposterPowerUps={handleConfirmImposterPowerUps}
          onBackToLobby={handleBackToLobby}
        />

        <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      </div>
    );
  }

  // ---------- Stage 2: Landscape GameBoard (Playing & Ended) ----------
  if (room && (room.phase === "PLAYING" || room.phase === "ENDED")) {
    return (
      <>
        {isPortrait && !dismissPortrait && (
          <PortraitHint onDismiss={() => setDismissPortrait(true)} />
        )}
        {error && (
          <button
            type="button"
            onClick={() => setError(null)}
            className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-xl border border-red-500/60 bg-red-950/95 px-4 py-1.5 text-xs font-bold text-red-200 shadow-2xl hover:bg-red-900/95 transition"
          >
            {error} <span className="ml-2 opacity-70">✕</span>
          </button>
        )}
        <GameBoard
          room={room}
          onPassCard={handlePassCard}
          onKill={handleKill}
          onUsePowerUp={handleUsePowerUp}
          onHostRemovePowerUp={handleHostRemovePowerUp}
          onRematch={handleRematch}
          onBackToLobby={handleBackToLobby}
          onOpenAbout={() => setAboutOpen(true)}
        />
        <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      </>
    );
  }

  // ---------- LOBBY SCREEN (Landscape 3-Column) ----------
  if (room) {
    const joinUrl = `${getJoinBaseUrl()}/join/${room.code}`;
    const playingMembers = room.members.filter((m) => m.isPlaying);

    return (
      <div className="flex min-h-dvh flex-col p-2.5 sm:p-4 gap-2.5">
        {isPortrait && !dismissPortrait && (
          <PortraitHint onDismiss={() => setDismissPortrait(true)} />
        )}

        {/* Compact Top Bar */}
        <header className="hud-chamfer-sm flex shrink-0 flex-wrap items-center justify-between gap-2 border border-zinc-700/80 bg-[#0d0d14]/92 px-3.5 py-2 shadow-lg">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-black tracking-tight text-zinc-100">
              Who Are You?
            </span>
            <span className="rounded-full border border-purple-400/50 bg-purple-950/50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-purple-200">
              {room.settings.mode === "FRIENDS" ? "Friends Mode (Human Host)" : "Online Mode (Auto Host)"}
            </span>
            <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-950/40 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-red-300">
              <VolumeX className="h-3 w-3" /> No talking
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                connected
                  ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                  : "border-amber-500/40 bg-amber-950/40 text-amber-300"
              }`}
            >
              {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connected ? "Live" : "Reconnecting"}
            </span>
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-300 hover:border-purple-400"
            >
              About
            </button>
            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-400 hover:border-red-400 hover:text-red-300"
            >
              <LogOut className="h-3 w-3" /> Leave
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-red-500/50 bg-red-950/70 px-3 py-1.5 text-center text-xs font-semibold text-red-200">
            {error}
          </div>
        )}

        {/* Landscape 3-Panel Grid */}
        <main className="grid flex-1 min-h-0 gap-2.5 md:grid-cols-12">
          {/* LEFT: QR + Room Code + Limits */}
          <section className="hud-panel flex flex-col items-center justify-between border-2 border-amber-400/55 p-3.5 glow-amber md:col-span-3">
            <div className="text-center">
              <p className="font-mono text-[9px] font-bold uppercase tracking-[0.26em] text-amber-300">
                Room Code
              </p>
              <button
                type="button"
                onClick={copyRoomCode}
                title="Click to copy room code"
                className="mt-1 inline-flex items-center gap-2 rounded-xl border border-amber-400/50 bg-black px-3.5 py-1.5 font-mono text-2xl font-black tracking-[0.2em] text-amber-300 transition hover:border-amber-200"
              >
                {room.code}
                {copied === "code" ? (
                  <Check className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4 text-amber-400/75" />
                )}
              </button>
              <div className="mt-1.5 flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={copyRoomCode}
                  className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200 hover:bg-amber-400/20"
                >
                  {copied === "code" ? "Code Copied!" : "Copy Code"}
                </button>
                <button
                  type="button"
                  onClick={copyJoinLink}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-zinc-200 hover:border-amber-400/50"
                >
                  {copied === "link" ? "Link Copied!" : "Copy Link"}
                </button>
              </div>
            </div>

            <div className="my-2 flex flex-col items-center">
              <div className="rounded-2xl bg-white p-2 shadow-xl">
                <QRCodeSVG value={joinUrl} size={122} level="M" includeMargin={false} />
              </div>
              <p className="mt-1 max-w-[190px] truncate font-mono text-[8px] text-zinc-500">
                {joinUrl}
              </p>
            </div>

            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between rounded-xl border border-purple-400/35 bg-purple-950/30 px-2.5 py-1.5 text-[10px]">
                <span className="font-mono uppercase text-purple-200">Crew Limit</span>
                <span className="font-mono font-black text-purple-100">
                  {room.powerUpLimits.crewLimit} cards
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-red-500/35 bg-red-950/30 px-2.5 py-1.5 text-[10px]">
                <span className="font-mono uppercase text-red-200">Imposter Limit</span>
                <span className="font-mono font-black text-red-100">
                  {room.powerUpLimits.imposterLimit} cards
                </span>
              </div>
              <p className="flex items-center justify-center gap-1 rounded-lg bg-red-950/40 py-1 font-mono text-[9px] font-bold uppercase text-red-300">
                <VolumeX className="h-3 w-3" /> No talking in the room
              </p>
            </div>
          </section>

          {/* CENTRE: Player List */}
          <section className="hud-panel flex flex-col border-2 border-purple-400/55 p-3.5 glow-purple md:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-purple-300" />
                <h2 className="text-sm font-black text-zinc-100">
                  Lobby ({room.members.length}/{room.maxMembers})
                </h2>
                <span className="font-mono text-[10px] text-zinc-400">
                  {room.playingCount} playing
                </span>
              </div>

              {room.isRoomController && room.devBotsEnabled && (
                <button
                  type="button"
                  onClick={handleAddBot}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/50 bg-cyan-950/40 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-cyan-200 hover:bg-cyan-900/50"
                  title="Development testing only — disabled in production builds"
                >
                  <UserPlus className="h-3 w-3" /> Dev Bot
                </button>
              )}
            </div>

            <div className="mt-2.5 grid flex-1 content-start gap-1.5 overflow-y-auto sm:grid-cols-2">
              {room.members.map((m) => {
                const isSelf = m.id === room.selfId;
                const isChosenImp =
                  room.settings.imposterPickMode === "HOST_PICK" &&
                  room.settings.chosenImposterId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between rounded-xl border px-2.5 py-2 transition ${
                      isChosenImp
                        ? "border-red-400/70 bg-red-950/35"
                        : isSelf
                        ? "border-amber-400/60 bg-amber-950/20"
                        : "border-zinc-800 bg-zinc-900/70"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          m.connected ? "bg-emerald-400" : "bg-amber-500 animate-pulse"
                        }`}
                      />
                      <div className="min-w-0 leading-tight">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-bold text-zinc-100">
                            {m.nickname}
                          </span>
                          {m.isHost && <Crown className="h-3 w-3 shrink-0 text-amber-300" />}
                          {m.isBot && (
                            <span className="inline-flex items-center rounded bg-cyan-500/20 px-1 py-0.2 font-mono text-[8px] font-bold text-cyan-200">
                              <Bot className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[9px] uppercase text-zinc-500">
                          {!m.isPlaying
                            ? "Host (not playing)"
                            : isChosenImp
                            ? "Picked Imposter"
                            : `Seat #${m.seatIndex + 1}`}
                          {!m.connected ? " • Offline" : ""}
                        </span>
                      </div>
                    </div>

                    {room.isRoomController && !m.isHost && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id)}
                        className="rounded-lg p-1 text-zinc-500 hover:bg-red-950/60 hover:text-red-300"
                        title="Remove"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {room.isRoomController ? (
              <div className="mt-2.5 border-t border-zinc-800 pt-2.5">
                <button
                  type="button"
                  disabled={!room.canStart}
                  onClick={handleStart}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 py-2.5 text-xs font-black uppercase tracking-wider text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {room.canStart
                    ? "Start Game (4+ Crew + 1 Imposter)"
                    : room.startBlockedReason ?? "Waiting for players"}
                </button>
              </div>
            ) : (
              <p className="mt-2.5 border-t border-zinc-800 pt-2 text-center font-mono text-[10px] text-zinc-400">
                Waiting for the Host to start…
              </p>
            )}
          </section>

          {/* RIGHT: Host Settings */}
          <section className="hud-panel flex flex-col justify-between border-2 border-zinc-700/80 p-3.5 md:col-span-4">
            <div className="space-y-2.5 overflow-y-auto">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
                <h2 className="font-mono text-[11px] font-black uppercase tracking-widest text-zinc-200">
                  Room Settings
                </h2>
                {!room.isRoomController && (
                  <span className="font-mono text-[9px] text-zinc-500">Read-only</span>
                )}
              </div>

              {/* Mode */}
              <div>
                <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  Mode
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(["ONLINE", "FRIENDS"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!room.isRoomController}
                      onClick={() => emitSettings({ mode })}
                      className={`rounded-lg border px-2 py-1.5 text-[10px] font-bold transition disabled:opacity-60 ${
                        room.settings.mode === mode
                          ? "border-purple-400 bg-purple-500/25 text-purple-100"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {mode === "ONLINE" ? "Online (App Host)" : "Friends (Human Host)"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pass Direction */}
              <div>
                <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  Passing Direction
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!room.isRoomController}
                    onClick={() => emitSettings({ passDirection: "CLOCKWISE" })}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-bold disabled:opacity-60 ${
                      room.settings.passDirection === "CLOCKWISE"
                        ? "border-amber-300 bg-amber-400/20 text-amber-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    <RotateCw className="h-3 w-3" /> Clockwise
                  </button>
                  <button
                    type="button"
                    disabled={!room.isRoomController}
                    onClick={() => emitSettings({ passDirection: "ANTICLOCKWISE" })}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-bold disabled:opacity-60 ${
                      room.settings.passDirection === "ANTICLOCKWISE"
                        ? "border-amber-300 bg-amber-400/20 text-amber-200"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" /> Anticlockwise
                  </button>
                </div>
              </div>

              {/* Quick Trade Duration */}
              <div>
                <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  Quick Trade Duration
                </p>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {QUICK_TRADE_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!room.isRoomController}
                      onClick={() => emitSettings({ quickTradeSeconds: sec })}
                      className={`rounded-lg border py-1.5 font-mono text-[10px] font-bold disabled:opacity-60 ${
                        room.settings.quickTradeSeconds === sec
                          ? "border-amber-300 bg-amber-400/20 text-amber-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* On Death Colour Option */}
              <div>
                <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  On Crewmate Death
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "REMOVE_COLOUR", label: "Remove colour" },
                      { id: "LEAVE_AS_JUNK", label: "Leave as junk" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!room.isRoomController}
                      onClick={() => emitSettings({ deathColourRule: opt.id })}
                      className={`rounded-lg border px-2 py-1.5 text-[10px] font-bold disabled:opacity-60 ${
                        room.settings.deathColourRule === opt.id
                          ? "border-amber-300 bg-amber-400/20 text-amber-200"
                          : "border-zinc-800 bg-zinc-900 text-zinc-400"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Power-Up Limit Adjustments (±1) */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="font-mono text-[9px] uppercase text-zinc-400">Crew Limit Δ</p>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {([-1, 0, 1] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!room.isRoomController}
                        onClick={() => emitSettings({ crewPowerUpLimitDelta: d })}
                        className={`rounded border py-1 font-mono text-[10px] font-bold disabled:opacity-60 ${
                          room.settings.crewPowerUpLimitDelta === d
                            ? "border-purple-400 bg-purple-500/25 text-purple-100"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400"
                        }`}
                      >
                        {d > 0 ? "+1" : d}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-mono text-[9px] uppercase text-zinc-400">Imp Limit Δ</p>
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {([-1, 0, 1] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!room.isRoomController}
                        onClick={() => emitSettings({ imposterPowerUpLimitDelta: d })}
                        className={`rounded border py-1 font-mono text-[10px] font-bold disabled:opacity-60 ${
                          room.settings.imposterPowerUpLimitDelta === d
                            ? "border-red-400 bg-red-500/25 text-red-100"
                            : "border-zinc-800 bg-zinc-900 text-zinc-400"
                        }`}
                      >
                        {d > 0 ? "+1" : d}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Imposter Selection */}
              <div>
                <p className="font-mono text-[9px] uppercase tracking-wider text-zinc-400">
                  Imposter Selection (Public Role)
                </p>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!room.isRoomController}
                    onClick={() =>
                      emitSettings({ imposterPickMode: "RANDOM", chosenImposterId: null })
                    }
                    className={`rounded-lg border py-1.5 text-[10px] font-bold disabled:opacity-60 ${
                      room.settings.imposterPickMode === "RANDOM"
                        ? "border-red-400 bg-red-500/25 text-red-100"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    Random
                  </button>
                  <button
                    type="button"
                    disabled={!room.isRoomController}
                    onClick={() =>
                      emitSettings({
                        imposterPickMode: "HOST_PICK",
                        chosenImposterId:
                          room.settings.chosenImposterId ?? playingMembers[0]?.id ?? null,
                      })
                    }
                    className={`rounded-lg border py-1.5 text-[10px] font-bold disabled:opacity-60 ${
                      room.settings.imposterPickMode === "HOST_PICK"
                        ? "border-red-400 bg-red-500/25 text-red-100"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400"
                    }`}
                  >
                    Host Picks
                  </button>
                </div>
                {room.settings.imposterPickMode === "HOST_PICK" && (
                  <select
                    disabled={!room.isRoomController}
                    value={room.settings.chosenImposterId ?? ""}
                    onChange={(e) =>
                      emitSettings({ chosenImposterId: e.target.value || null })
                    }
                    className="mt-1.5 w-full rounded-lg border border-red-400/50 bg-black px-2.5 py-1.5 text-xs font-bold text-red-100 outline-none"
                  >
                    <option value="">Choose player...</option>
                    {playingMembers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nickname}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </section>
        </main>

        <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      </div>
    );
  }

  // ---------- HOME SCREEN (Landscape Entry) ----------
  return (
    <div className="flex min-h-dvh flex-col justify-between p-4 sm:p-6">
      {isPortrait && !dismissPortrait && (
        <PortraitHint onDismiss={() => setDismissPortrait(true)} />
      )}

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-400/60 bg-purple-950/50 text-purple-300 glow-purple">
            <Skull className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-black tracking-tight text-zinc-100">
              Who Are You?
            </h1>
            <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-zinc-400">
              Landscape Party Card Game
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-950/35 px-3 py-1 font-mono text-[10px] font-bold uppercase text-red-300">
            <VolumeX className="h-3 w-3" /> No talking
          </span>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-200 hover:border-purple-400"
          >
            <Info className="h-3.5 w-3.5 text-purple-300" /> About
          </button>
        </div>
      </header>

      <main className="mx-auto my-auto grid w-full max-w-5xl gap-5 py-4 md:grid-cols-12 items-stretch">
        {/* Direct QR Join landing: focus straight on Join Room */}
        {isDirectJoinRoute && joinCode ? (
          <div className="hud-panel md:col-span-6 md:col-start-4 flex flex-col justify-between border-2 border-amber-400/75 p-6 glow-amber">
            <div>
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-amber-300">
                  Joining Room
                </p>
                <span className="rounded-lg border border-amber-400/50 bg-black px-2.5 py-0.5 font-mono text-sm font-black tracking-[0.2em] text-amber-300">
                  {joinCode}
                </span>
              </div>
              <h2 className="mt-2 text-2xl font-black text-zinc-100">Enter Your Nickname</h2>
              <p className="mt-1 text-xs text-zinc-400">
                No account needed — jump straight into the lobby!
              </p>

              <input
                type="text"
                autoFocus
                maxLength={16}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleJoinRoom(joinCode);
                }}
                placeholder="Your nickname..."
                className="mt-4 w-full rounded-xl border border-zinc-700 bg-black px-3.5 py-3 text-base font-bold text-zinc-100 outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="button"
              disabled={busy || !connected}
              onClick={() => handleJoinRoom(joinCode)}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 py-3.5 text-sm font-black uppercase tracking-wider text-zinc-950 transition hover:brightness-110 disabled:opacity-45"
            >
              {busy ? "Joining..." : `Join Room ${joinCode}`} <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setJoinCode("");
                window.history.replaceState(null, "", "/");
              }}
              className="mt-3 text-center text-xs text-zinc-500 hover:text-zinc-300"
            >
              ← Back to Create / Join
            </button>
          </div>
        ) : (
        <>
        {/* Create Room */}
        <form
          onSubmit={handleCreateRoom}
          className="hud-panel flex flex-col justify-between border-2 border-purple-400/60 p-5 sm:p-6 glow-purple md:col-span-6"
        >
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-purple-300">
              Start a Table
            </p>
            <h2 className="mt-1 text-2xl font-black text-zinc-100">Create Room</h2>

            <div className="mt-4">
              <label className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Your Nickname
              </label>
              <input
                type="text"
                maxLength={16}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="No account needed..."
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-black px-3.5 py-2.5 text-sm font-bold text-zinc-100 outline-none focus:border-purple-400"
              />
            </div>

            <div className="mt-3.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Game Mode
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCreateMode("ONLINE")}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    createMode === "ONLINE"
                      ? "border-purple-400 bg-purple-500/20 text-purple-100"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-400"
                  }`}
                >
                  <p className="text-xs font-black">Online Mode</p>
                  <p className="mt-0.5 text-[10px] opacity-80">
                    App is Host • max 10 players
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode("FRIENDS")}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    createMode === "FRIENDS"
                      ? "border-amber-300 bg-amber-400/15 text-amber-100"
                      : "border-zinc-800 bg-zinc-900/70 text-zinc-400"
                  }`}
                >
                  <p className="text-xs font-black">Friends Mode</p>
                  <p className="mt-0.5 text-[10px] opacity-80">
                    You Host • max 11 in lobby
                  </p>
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !connected}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-500 to-fuchsia-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:brightness-110 disabled:opacity-45"
          >
            Create Lobby <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Join Room */}
        <div className="hud-panel flex flex-col justify-between border-2 border-amber-400/60 p-5 sm:p-6 glow-amber md:col-span-6">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-amber-300">
              Use Your Phone
            </p>
            <h2 className="mt-1 text-2xl font-black text-zinc-100">Join Room</h2>

            <div className="mt-4">
              <label className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Your Nickname
              </label>
              <input
                type="text"
                maxLength={16}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Guest nickname..."
                className="mt-1 w-full rounded-xl border border-zinc-700 bg-black px-3.5 py-2.5 text-sm font-bold text-zinc-100 outline-none focus:border-amber-400"
              />
            </div>

            <div className="mt-3.5">
              <label className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                6-Character Code or QR Scan
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  placeholder="ABC234"
                  className="flex-1 rounded-xl border border-zinc-700 bg-black px-3.5 py-2.5 font-mono text-lg font-black uppercase tracking-[0.24em] text-amber-300 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-400/15 px-3.5 text-xs font-black uppercase text-amber-200 hover:bg-amber-400/25"
                >
                  <Camera className="h-4 w-4" /> Scan
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy || !connected}
            onClick={() => handleJoinRoom()}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 py-3 text-sm font-black uppercase tracking-wider text-zinc-950 transition hover:brightness-110 disabled:opacity-45"
          >
            Join Lobby <ArrowRight className="h-4 w-4" />
          </button>
          {scannedNotice && (
            <p className="mt-2 text-center font-mono text-[10px] font-bold text-emerald-300">
              {scannedNotice}
            </p>
          )}
        </div>
        </>
        )}
      </main>

      {error && (
        <div className="mx-auto w-full max-w-5xl rounded-xl border border-red-500/50 bg-red-950/70 px-4 py-2 text-center text-xs font-semibold text-red-200">
          {error}
        </div>
      )}

      <footer className="mx-auto flex w-full max-w-5xl items-center justify-between pt-2 text-[10px] font-mono text-zinc-500">
        <span>4–9 Crewmates + 1 public Imposter • Zero chat</span>
        <span className="inline-flex items-center gap-1">
          {connected ? (
            <>
              <Wifi className="h-3 w-3 text-emerald-400" /> Server online
            </>
          ) : (
            <>
              <WifiOff className="h-3 w-3 text-amber-400" /> Connecting...
            </>
          )}
        </span>
      </footer>

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleQrDetected}
      />
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
