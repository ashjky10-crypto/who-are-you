const SOUND_KEY = "way_sound_muted";
const VIBRATE_KEY = "way_vibrate_off";

/**
 * Original procedural Web Audio API sound effects + safe Vibration API wrapper.
 * Separate mute and vibration preferences persisted in localStorage.
 * Silently no-ops vibration on browsers that don't support navigator.vibrate (e.g., iPhone Safari).
 */
class OriginalSoundAndHapticsEngine {
  private ctx: AudioContext | null = null;
  private soundMuted = false;
  private vibrationEnabled = true;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.soundMuted = localStorage.getItem(SOUND_KEY) === "1";
        this.vibrationEnabled = localStorage.getItem(VIBRATE_KEY) !== "1";
      } catch {
        // ignore storage restrictions
      }
    }
  }

  isSoundMuted(): boolean {
    return this.soundMuted;
  }

  isVibrationEnabled(): boolean {
    return this.vibrationEnabled;
  }

  /** Returns why vibration may be blocked (HTTP insecure origin or iOS Safari), or null if supported. */
  getVibrationBlockedReason(): string | null {
    if (typeof window === "undefined") return null;
    if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
      return "Your browser (e.g., iPhone Safari) does not support web vibration — visual cues stay on.";
    }
    const isLocal =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    if (!window.isSecureContext && !isLocal) {
      return "Android Chrome blocks vibration on plain http:// Wi-Fi links. Use the https:// Render link for real haptics!";
    }
    return null;
  }

  toggleSound(): boolean {
    this.soundMuted = !this.soundMuted;
    try {
      localStorage.setItem(SOUND_KEY, this.soundMuted ? "1" : "0");
    } catch {
      // ignore
    }
    return this.soundMuted;
  }

  toggleVibration(): boolean {
    this.vibrationEnabled = !this.vibrationEnabled;
    try {
      localStorage.setItem(VIBRATE_KEY, this.vibrationEnabled ? "0" : "1");
    } catch {
      // ignore
    }
    if (this.vibrationEnabled) this.buzz(40);
    return this.vibrationEnabled;
  }

  private buzz(pattern: number | number[]): void {
    if (!this.vibrationEnabled) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(pattern);
      }
    } catch {
      // Fail silently on unsupported devices (e.g., iPhone Safari)
    }
  }

  private ensure(): AudioContext | null {
    if (this.soundMuted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private beep(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol = 0.06,
    endFreq?: number,
    delay = 0
  ) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** Soft tone + short buzz when it becomes your turn */
  yourTurn() {
    this.beep(520, 0.11, "sine", 0.055, 680, 0);
    this.buzz(35);
  }

  /** Double thump heartbeat during final 5s of kill countdown */
  heartbeat() {
    this.beep(92, 0.11, "sine", 0.09, 54, 0);
    this.beep(82, 0.13, "sine", 0.075, 48, 0.18);
    this.buzz([40, 70, 55]);
  }

  pass() {
    this.beep(480, 0.09, "triangle", 0.045, 640);
  }

  /** Stronger buzz + uplifting chime when saved by Life */
  save() {
    this.beep(440, 0.16, "sine", 0.07, 660, 0);
    this.beep(660, 0.24, "sine", 0.07, 880, 0.14);
    this.buzz([90, 50, 140]);
  }

  curse() {
    this.beep(260, 0.45, "sawtooth", 0.05, 130, 0);
    this.beep(390, 0.35, "triangle", 0.05, 195, 0.1);
    this.buzz([70, 40, 70]);
  }

  /** Stronger buzz on normal kill */
  kill() {
    this.beep(160, 0.42, "sawtooth", 0.08, 48, 0);
    this.buzz([180, 60, 180]);
  }

  /** Strongest buzz on Impending Death shatter */
  shatter() {
    this.beep(980, 0.12, "square", 0.05, 180, 0);
    this.beep(140, 0.55, "sawtooth", 0.08, 42, 0.08);
    this.buzz([220, 60, 220, 60, 180]);
  }

  /** Stronger buzz for Quick Trade >N penalty */
  penalty() {
    this.beep(220, 0.16, "square", 0.05, 140, 0);
    this.buzz([140, 50, 140]);
  }

  swap() {
    this.beep(360, 0.12, "triangle", 0.05, 540, 0);
    this.beep(540, 0.14, "triangle", 0.05, 360, 0.12);
    this.buzz(45);
  }
}

export const sfx = new OriginalSoundAndHapticsEngine();
