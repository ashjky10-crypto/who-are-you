import { useEffect, useState } from "react";
import { Flame, Heart, Lock, Skull } from "lucide-react";
import type { ActiveAnimation } from "@who-are-you/shared";

interface PowerUpOverlayProps {
  animation: ActiveAnimation | null;
  selfId: string;
  serverOffsetMs?: number;
}

/**
 * Decision 3A (Smart Split):
 * Full-screen dramatic overlays play ONLY for high-impact events:
 * NORMAL_KILL, IMPENDING_DEATH, LIFE_SAVE, CURSE_WAVE.
 *
 * CHANGE_CARDS, BLIND_OUT, and QUICK_TRADE_OPEN animate directly inside
 * the always-on TacticalCircle (+ notification dock when safe) so players'
 * cards remain unobstructed!
 */
export function PowerUpOverlay({
  animation,
  selfId,
  serverOffsetMs = 0,
}: PowerUpOverlayProps) {
  const [expiredId, setExpiredId] = useState<string | null>(null);

  // Client-side failsafe timer: ALWAYS dismisses overlay on time even after game ends!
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

  // Handled directly inside the always-on TacticalCircle (non-blocking!)
  if (
    animation.type === "CHANGE_CARDS" ||
    animation.type === "BLIND_OUT" ||
    animation.type === "QUICK_TRADE_OPEN"
  ) {
    return null;
  }

  const isTarget = animation.targetMemberId === selfId;

  if (animation.type === "NORMAL_KILL") {
    return (
      <div
        className={`pointer-events-none fixed inset-0 z-50 flex items-center justify-center transition ${
          isTarget ? "bg-red-700/80" : "bg-red-950/55"
        }`}
      >
        <div className="hud-panel border-2 border-red-400 px-8 py-5 text-center glow-red">
          <Skull className="mx-auto h-12 w-12 text-red-400 anim-heartbeat" />
          <p className="mt-2 font-mono text-xl sm:text-2xl font-black uppercase tracking-wide text-red-100">
            {animation.label}
          </p>
        </div>
      </div>
    );
  }

  if (animation.type === "LIFE_SAVE") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/68 backdrop-blur-[2px]">
        <svg className="absolute inset-0 h-full w-full opacity-55" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M50 0 L46 28 L55 52 L42 78 L49 100" stroke="#ef4444" strokeWidth="0.7" fill="none" />
          <path d="M0 40 L28 48 L55 52 L80 35 L100 38" stroke="#f87171" strokeWidth="0.5" fill="none" />
          <path d="M22 0 L32 30 L55 52 L74 84 L92 100" stroke="#ef4444" strokeWidth="0.4" fill="none" />
        </svg>
        <div className="hud-panel relative border-2 border-emerald-400 px-8 py-6 text-center glow-emerald">
          <Heart className="mx-auto h-14 w-14 fill-rose-500 text-rose-400 anim-heartbeat" />
          <p className="mt-2 text-3xl font-black tracking-tight text-emerald-300">Saved!</p>
          <p className="mt-0.5 font-mono text-xs font-bold uppercase text-zinc-300">{animation.label}</p>
        </div>
      </div>
    );
  }

  if (animation.type === "CURSE_WAVE") {
    return (
      <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-purple-950/42">
        <div className="absolute h-52 w-52 rounded-full border-8 border-purple-400/90 anim-purple-wave" />
        <div className="hud-panel relative border-2 border-purple-300 px-8 py-5 text-center glow-purple">
          <div className="flex items-center justify-center gap-2 text-purple-300">
            <Flame className="h-10 w-10" />
            <Lock className="h-8 w-8" />
          </div>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-black uppercase text-purple-100">
            {animation.label}
          </p>
          <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-purple-200/80">
            // Impending Death stays lit
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/88">
      {isTarget && (
        <svg className="absolute inset-0 h-full w-full opacity-85" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d="M50 50 L10 0 M50 50 L95 10 M50 50 L100 68 M50 50 L72 100 M50 50 L18 96 M50 50 L0 44" stroke="#fca5a5" strokeWidth="0.9" fill="none" />
        </svg>
      )}
      <div className="hud-panel relative border-2 border-red-400 px-8 py-6 text-center glow-red">
        <Skull className="mx-auto h-14 w-14 text-red-300 anim-heartbeat" />
        <p className="mt-2 font-mono text-xl sm:text-2xl font-black uppercase text-red-100">
          {animation.label}
        </p>
        <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-red-200/80">
          // Unstoppable strike
        </p>
      </div>
    </div>
  );
}
