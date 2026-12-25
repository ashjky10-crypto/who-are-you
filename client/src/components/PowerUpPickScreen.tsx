import { useEffect, useState } from "react";
import {
  ArrowRight,
  Eye,
  Flame,
  Heart,
  Minus,
  Plus,
  Repeat2,
  Shield,
  Shuffle,
  Skull,
  Trash2,
  Zap,
} from "lucide-react";
import {
  CREW_POWERUP_CATALOG,
  IMPOSTER_POWERUP_CATALOG,
  type ClientRoomView,
  type CrewPowerUpType,
  type ImposterPowerUpType,
} from "@who-are-you/shared";

interface PowerUpPickScreenProps {
  room: ClientRoomView;
  onSetCrewPowerUps: (powerUps: CrewPowerUpType[]) => void;
  onConfirmCrewPowerUps: () => void;
  onConfirmImposterPowerUps: (powerUps: ImposterPowerUpType[]) => void;
  onBackToLobby: () => void;
}

const CREW_TYPES: CrewPowerUpType[] = ["LIFE", "CURSE", "QUICK_TRADE"];
const IMP_TYPES: ImposterPowerUpType[] = [
  "IMPENDING_DEATH",
  "BLIND_OUT",
  "CHANGE_CARDS",
  "DUMPSTER_DIVE",
];

function CrewIcon({ type }: { type: CrewPowerUpType }) {
  if (type === "LIFE") return <Heart className="h-5 w-5 text-rose-300" />;
  if (type === "CURSE") return <Flame className="h-5 w-5 text-purple-300" />;
  return <Zap className="h-5 w-5 text-amber-300" />;
}

function ImpIcon({ type }: { type: ImposterPowerUpType }) {
  if (type === "IMPENDING_DEATH") return <Skull className="h-5 w-5 text-red-400" />;
  if (type === "BLIND_OUT") return <Shuffle className="h-5 w-5 text-orange-300" />;
  if (type === "CHANGE_CARDS") return <Repeat2 className="h-5 w-5 text-amber-300" />;
  return <Trash2 className="h-5 w-5 text-rose-300" />;
}

export function PowerUpPickScreen({
  room,
  onSetCrewPowerUps,
  onConfirmCrewPowerUps,
  onConfirmImposterPowerUps,
  onBackToLobby,
}: PowerUpPickScreenProps) {
  const isImposter = room.self.role === "IMPOSTER";
  const canEditCrew = room.self.role === "CREWMATE" || room.isRoomController;
  const imposterMember = room.members.find((m) => m.role === "IMPOSTER");

  const [impLocalPick, setImpLocalPick] = useState<ImposterPowerUpType[]>([]);
  const [peekMs, setPeekMs] = useState(0);

  // Smooth countdown bar for strictly 1-second Imposter Peek
  useEffect(() => {
    if (room.phase !== "IMPOSTER_PEEK" || !room.imposterPeekEndsAt) {
      setPeekMs(0);
      return;
    }
    const update = () => {
      setPeekMs(Math.max(0, (room.imposterPeekEndsAt ?? 0) - Date.now()));
    };
    update();
    const id = setInterval(update, 40);
    return () => clearInterval(id);
  }, [room.phase, room.imposterPeekEndsAt]);

  // ---------- 1. CREW PICKS TEAM POWER-UPS ----------
  if (room.phase === "CREW_PICK_POWERUPS") {
    const selected = room.crewSelectedPowerUps ?? [];
    const limit = room.powerUpLimits.crewLimit;

    const countOf = (t: CrewPowerUpType) => selected.filter((x) => x === t).length;
    const add = (t: CrewPowerUpType) => {
      if (selected.length >= limit) return;
      if (countOf(t) >= CREW_POWERUP_CATALOG[t].maxCount) return;
      onSetCrewPowerUps([...selected, t]);
    };
    const remove = (t: CrewPowerUpType) => {
      const idx = selected.lastIndexOf(t);
      if (idx === -1) return;
      const next = [...selected];
      next.splice(idx, 1);
      onSetCrewPowerUps(next);
    };

    return (
      <div className="mx-auto my-auto flex w-full max-w-4xl flex-col gap-3 rounded-3xl border-2 border-purple-400/55 bg-[#09090f]/95 p-4 sm:p-6 glow-purple">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-purple-300">
              Setup Step 1 of 3 • Imposter: {imposterMember?.nickname ?? "—"}
            </p>
            <h1 className="text-xl sm:text-2xl font-black text-zinc-100">
              {isImposter ? "Waiting for Crew Power-Ups" : "Crew: Choose Team Power-Ups"}
            </h1>
          </div>
          <span className="rounded-full border border-purple-400/60 bg-purple-950/50 px-3 py-1 font-mono text-xs font-black text-purple-200">
            {selected.length} / {limit} selected
          </span>
        </div>

        {isImposter ? (
          <div className="py-10 text-center">
            <Eye className="mx-auto h-10 w-10 text-red-400 animate-pulse" />
            <p className="mt-3 text-base font-bold text-zinc-200">
              Get ready — you&apos;ll see their choice for{" "}
              <span className="text-red-400">1 second</span>!
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              After that, you choose {room.powerUpLimits.imposterLimit} secret power-up(s).
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {CREW_TYPES.map((type) => {
                const meta = CREW_POWERUP_CATALOG[type];
                const cnt = countOf(type);
                const canAdd =
                  canEditCrew && selected.length < limit && cnt < meta.maxCount;
                return (
                  <div
                    key={type}
                    className={`flex flex-col justify-between rounded-2xl border-2 p-3.5 transition ${
                      cnt > 0
                        ? "border-purple-400 bg-purple-950/35 glow-purple"
                        : "border-zinc-800 bg-zinc-900/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <CrewIcon type={type} />
                        <span className="font-mono text-[10px] text-zinc-400">
                          max {meta.maxCount}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-black text-zinc-100">{meta.name}</h3>
                      <p className="mt-1 text-[11px] leading-snug text-zinc-400">
                        {meta.summary}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between rounded-xl border border-zinc-700/80 bg-black/60 px-2 py-1">
                      <button
                        type="button"
                        disabled={!canEditCrew || cnt === 0}
                        onClick={() => remove(type)}
                        className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="font-mono text-base font-black text-purple-200">
                        {cnt}
                      </span>
                      <button
                        type="button"
                        disabled={!canAdd}
                        onClick={() => add(type)}
                        className="rounded-lg p-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-30"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {room.isRoomController ? (
                <button
                  type="button"
                  onClick={onBackToLobby}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-300 hover:border-zinc-500"
                >
                  Back to Lobby
                </button>
              ) : (
                <span className="font-mono text-[10px] text-zinc-500">
                  Duplicates count towards the team total.
                </span>
              )}

              {canEditCrew && (
                <button
                  type="button"
                  onClick={onConfirmCrewPowerUps}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-500 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110"
                >
                  Lock Crew Power-Ups <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ---------- 2. STRICT 1-SECOND IMPOSTER PEEK ----------
  if (room.phase === "IMPOSTER_PEEK") {
    return (
      <div className="mx-auto my-auto flex w-full max-w-2xl flex-col items-center rounded-3xl border-2 border-red-500/80 bg-red-950/40 p-6 text-center glow-red">
        <Eye className="h-11 w-11 text-red-400 animate-pulse" />
        <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[0.26em] text-red-300">
          Setup Step 2 of 3 • {(peekMs / 1000).toFixed(2)}s left
        </p>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-red-950">
          <div
            className="h-full bg-red-400 transition-all duration-75"
            style={{ width: `${Math.min(100, (peekMs / 1000) * 100)}%` }}
          />
        </div>

        {isImposter ? (
          <div className="mt-4 w-full">
            <h2 className="text-xl font-black text-red-100">Crew&apos;s Chosen Power-Ups</h2>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {(room.crewSelectedPowerUps ?? []).length === 0 ? (
                <span className="rounded-xl border border-red-400/40 bg-black/60 px-4 py-2 text-sm font-bold text-zinc-300">
                  None selected!
                </span>
              ) : (
                (room.crewSelectedPowerUps ?? []).map((pw, idx) => (
                  <span
                    key={`${pw}_${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-purple-400 bg-purple-950/80 px-4 py-2 text-sm font-black text-purple-100"
                  >
                    <CrewIcon type={pw} />
                    {CREW_POWERUP_CATALOG[pw].name}
                  </span>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <h2 className="text-xl font-black text-zinc-100">
              {imposterMember?.nickname ?? "Imposter"} is peeking...
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Hides automatically after exactly 1 second.
            </p>
          </div>
        )}
      </div>
    );
  }

  // ---------- 3. IMPOSTER PICKS SECRET POWER-UPS ----------
  const impLimit = room.powerUpLimits.imposterLimit;
  const toggleImp = (t: ImposterPowerUpType) => {
    setImpLocalPick((prev) => {
      if (prev.includes(t)) return prev.filter((x) => x !== t);
      if (prev.length >= impLimit) return prev;
      return [...prev, t];
    });
  };

  return (
    <div className="mx-auto my-auto flex w-full max-w-4xl flex-col gap-3 rounded-3xl border-2 border-red-500/60 bg-[#09090f]/95 p-4 sm:p-6 glow-red">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
        <div>
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-red-300">
            Setup Step 3 of 3 • Secret Selection
          </p>
          <h1 className="text-xl sm:text-2xl font-black text-zinc-100">
            {isImposter
              ? "Imposter: Choose Your Secret Power-Ups"
              : `${imposterMember?.nickname ?? "Imposter"} is choosing secretly...`}
          </h1>
        </div>
        {isImposter && (
          <span className="rounded-full border border-red-400/60 bg-red-950/50 px-3 py-1 font-mono text-xs font-black text-red-200">
            {impLocalPick.length} / {impLimit} selected
          </span>
        )}
      </div>

      {!isImposter ? (
        <div className="py-10 text-center">
          <Shield className="mx-auto h-10 w-10 text-amber-300 animate-pulse" />
          <p className="mt-3 text-base font-bold text-zinc-200">
            You will never see the Imposter&apos;s chosen power-ups.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Colour cards deal automatically the moment they confirm!
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {IMP_TYPES.map((type) => {
              const meta = IMPOSTER_POWERUP_CATALOG[type];
              const active = impLocalPick.includes(type);
              const disabled = !active && impLocalPick.length >= impLimit;
              return (
                <button
                  key={type}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleImp(type)}
                  className={`flex flex-col items-start rounded-2xl border-2 p-3.5 text-left transition ${
                    active
                      ? "border-red-400 bg-red-950/50 glow-red"
                      : "border-zinc-800 bg-zinc-900/60 hover:border-red-500/45"
                  } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
                >
                  <div className="flex w-full items-center justify-between">
                    <ImpIcon type={type} />
                    <span className="rounded bg-black/50 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-red-200">
                      {active ? "Picked" : "1 card"}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-black text-zinc-100">{meta.name}</h3>
                  <p className="mt-1 text-[11px] leading-snug text-zinc-400">{meta.summary}</p>
                </button>
              );
            })}
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => onConfirmImposterPowerUps(impLocalPick)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 px-6 py-2.5 text-xs font-black uppercase tracking-wider text-white transition hover:brightness-110"
            >
              Confirm &amp; Deal Cards <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
