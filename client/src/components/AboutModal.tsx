import { Sparkles, X } from "lucide-react";
import { GAME_CREATORS } from "@who-are-you/shared";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border-2 border-purple-400/50 bg-[#09090f] p-6 shadow-2xl glow-purple"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.26em] text-purple-300">
              <Sparkles className="h-3.5 w-3.5" /> Original Party Card Game
            </p>
            <h2 className="mt-1 text-2xl font-black text-zinc-100">About Who Are You?</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About"
            className="rounded-lg border border-zinc-700 p-1.5 text-zinc-400 hover:border-zinc-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-zinc-300">
          <strong className="text-zinc-100">Who Are You?</strong> is a fast, silent
          landscape social deduction card game played in real time on phones. Pass colour
          cards one at a time, guard your hand with Crew power-ups, and outlast a publicly
          known Imposter before the 20-second countdown strikes zero.
        </p>

        <div className="mt-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-amber-300">
            Created By
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2.5">
            {GAME_CREATORS.map((creator) => (
              <div
                key={creator.name}
                className="rounded-2xl border border-zinc-700/80 bg-zinc-900/70 p-3 text-center"
              >
                <p className="text-base font-black text-zinc-100">{creator.name}</p>
                <p className="mt-0.5 text-[10px] text-zinc-400">{creator.role}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-4 rounded-xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-[11px] text-zinc-400">
          Original art, rules, and branding. No accounts, no voice chat, no text chat —
          just phones and silence.
        </p>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-purple-500 px-5 py-2 text-xs font-black uppercase tracking-wider text-white transition hover:bg-purple-400"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
