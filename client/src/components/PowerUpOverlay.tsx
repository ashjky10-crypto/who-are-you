import { useEffect, useState } from "react";
import { Flame, Heart, Lock, Repeat2, Shuffle, Skull, Zap } from "lucide-react";
import type { ActiveAnimation } from "@who-are-you/shared";

interface PowerUpOverlayProps {
  animation: ActiveAnimation | null;
  selfId: string;
  serverOffsetMs?: number;
}

export function PowerUpOverlay({
  animation,
  selfId,
  serverOffsetMs = 0,
}: PowerUpOverlayProps) {
  const [expiredId, setExpiredId] = useState<string | null>(null);

  // Client-side failsafe timer: ALWAYS dismisses the overlay on time even after game ends!
  useEffect(() => {
    if (!animation) return;
    setExpiredId(null);
    const serverNowEst = Date.now() + serverOffsetMs;
    const remaining = Math.max(0, Math.min(3000, animation.endsAt - serverNowEst));
    const tid = setTimeout(() => {
      setExpiredId(animation.id);
    }, remaining);
    return () => clearTimeout(tid);
  }, [animation, serverOffsetMs]);

  if (!animation || expiredId === animation.id) return null;
  const isTarget = animation.targetMemberId === selfId;

  if (animation.type === "NORMAL_KILL") {
    return (
      <div
        className={`pointer-events-none fixed inset-0 z-50 flex items-center justify-center transition ${
          isTarget ? "bg-red-700/80" : "bg-red-950/55"
        }`}
      >
        <div className="rounded-3xl border-2 border-red-300 bg-black/80 px-8 py-5 text-center shadow-2xl">
          <Skull className="mx-auto h-12 w-12 text-red-400 anim-heartbeat" />
          <p className="mt-2 text-2xl font-black text-red-200">{animation.label}</p>
        </div>
      </div>
    );
  }

  if (animation.type === "LIFE_SAVE") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px]">
        <svg className="absolute inset-0 h-full w-full opacity-55" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M50 0 L46 28 L55 52 L42 78 L49 100" stroke="#ef4444" strokeWidth="0.7" fill="none" />
          <path d="M0 40 L28 48 L55 52 L80 35 L100 38" stroke="#f87171" strokeWidth="0.5" fill="none" />
          <path d="M22 0 L32 30 L55 52 L74 84 L92 100" stroke="#ef4444" strokeWidth="0.4" fill="none" />
        </svg>
        <div className="relative rounded-3xl border-2 border-emerald-400 bg-zinc-950/95 px-8 py-6 text-center shadow-2xl">
          <Heart className="mx-auto h-14 w-14 fill-rose-500 text-rose-400 anim-heartbeat" />
          <p className="mt-2 text-3xl font-black tracking-tight text-emerald-300">Saved!</p>
          <p className="mt-0.5 text-xs font-bold text-zinc-300">{animation.label}</p>
        </div>
      </div>
    );
  }

  if (animation.type === "CURSE_WAVE") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-purple-950/45">
        <div className="absolute h-52 w-52 rounded-full border-8 border-purple-400/90 anim-purple-wave" />
        <div className="relative rounded-3xl border-2 border-purple-300 bg-zinc-950/95 px-8 py-5 text-center glow-purple">
          <div className="flex items-center justify-center gap-2 text-purple-300">
            <Flame className="h-10 w-10" />
            <Lock className="h-8 w-8" />
          </div>
          <p className="mt-2 text-2xl font-black text-purple-100">{animation.label}</p>
          <p className="mt-0.5 text-xs text-purple-200/80">
            Impending Death stays lit!
          </p>
        </div>
      </div>
    );
  }

  if (animation.type === "QUICK_TRADE_OPEN") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px]">
        <div className="rounded-3xl border-2 border-amber-300 bg-zinc-950/95 px-8 py-5 text-center glow-amber">
          <Zap className="mx-auto h-12 w-12 text-amber-300 animate-pulse" />
          <p className="mt-2 text-2xl font-black text-amber-200">{animation.label}</p>
          <p className="mt-0.5 text-xs text-zinc-300">Drag cards onto any Crewmate!</p>
        </div>
      </div>
    );
  }

  if (animation.type === "IMPENDING_DEATH") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/90">
        {isTarget && (
          <svg className="absolute inset-0 h-full w-full opacity-85" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M50 50 L10 0 M50 50 L95 10 M50 50 L100 68 M50 50 L72 100 M50 50 L18 96 M50 50 L0 44" stroke="#fca5a5" strokeWidth="0.9" fill="none" />
          </svg>
        )}
        <div className="relative rounded-3xl border-2 border-red-400 bg-red-950/90 px-8 py-6 text-center glow-red">
          <Skull className="mx-auto h-14 w-14 text-red-300 anim-heartbeat" />
          <p className="mt-2 text-2xl font-black text-red-100">{animation.label}</p>
          <p className="mt-0.5 text-xs text-red-200/80">Unstoppable strike!</p>
        </div>
      </div>
    );
  }

  if (animation.type === "BLIND_OUT") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm">
        <div className="relative flex h-36 w-56 items-center justify-center">
          <div className="absolute h-24 w-16 rounded-xl border-2 border-orange-300 bg-gradient-to-br from-orange-950 to-zinc-900 anim-spin-center flex items-center justify-center">
            <Shuffle className="h-6 w-6 text-orange-300" />
          </div>
        </div>
        <p className="text-xl font-black text-orange-200">{animation.label}</p>
        <p className="text-xs text-zinc-300">2 random colour cards mixed &amp; returned!</p>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="relative flex h-36 w-72 items-center justify-center">
        <div className="absolute h-24 w-16 rounded-xl border-2 border-amber-300 bg-zinc-900 anim-swap-l flex items-center justify-center">
          <Repeat2 className="h-6 w-6 text-amber-300" />
        </div>
        <div className="absolute h-24 w-16 rounded-xl border-2 border-purple-300 bg-zinc-900 anim-swap-r flex items-center justify-center">
          <Repeat2 className="h-6 w-6 text-purple-300" />
        </div>
      </div>
      <p className="text-xl font-black text-amber-200">{animation.label}</p>
      <p className="text-xs text-zinc-300">Entire colour hands swapped!</p>
    </div>
  );
}
