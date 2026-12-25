import { RotateCw } from "lucide-react";

/**
 * Gentle prompt shown only on narrow portrait mobile screens.
 * Dismissable so users on desktop sidebars can still inspect the layout.
 */
export function PortraitHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050507]/96 p-6 text-center backdrop-blur-md">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-purple-400/70 bg-purple-950/40 text-purple-300 glow-purple">
        <RotateCw className="h-8 w-8 animate-spin" style={{ animationDuration: "3.5s" }} />
      </div>
      <h2 className="mt-5 text-2xl font-black tracking-tight text-zinc-100">
        Rotate to Landscape
      </h2>
      <p className="mt-2 max-w-xs text-sm text-zinc-400">
        <strong className="text-zinc-200">Who Are You?</strong> is designed for sideways
        phone play so your cards and pass boxes fit side by side.
      </p>
      <button
        type="button"
        onClick={onDismiss}
        className="mt-6 rounded-xl border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-300 transition hover:border-purple-400 hover:text-white"
      >
        Continue Anyway
      </button>
    </div>
  );
}
