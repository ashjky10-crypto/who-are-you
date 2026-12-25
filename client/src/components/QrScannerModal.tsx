import { useEffect, useId, useRef, useState } from "react";
import { Camera, CameraOff, X } from "lucide-react";
import { isValidRoomCode, normalizeRoomCode } from "@who-are-you/shared";

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function extractRoomCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const parts = url.pathname.split("/").filter(Boolean);
    for (let i = 0; i < parts.length - 1; i++) {
      if (parts[i].toLowerCase() === "join") {
        const candidate = normalizeRoomCode(parts[i + 1]);
        if (isValidRoomCode(candidate)) return candidate;
      }
    }
    const last = normalizeRoomCode(parts[parts.length - 1] ?? "");
    if (isValidRoomCode(last)) return last;
  } catch {
    // Plain room code
  }
  const normalized = normalizeRoomCode(trimmed);
  return isValidRoomCode(normalized) ? normalized : null;
}

export function QrScannerModal({ open, onClose, onDetected }: QrScannerModalProps) {
  const rawId = useId();
  const containerId = `way-scanner-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    isScanning?: boolean;
  } | null>(null);
  const doneRef = useRef(false);

  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [errorTitle, setErrorTitle] = useState("");
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    doneRef.current = false;
    setStatus("starting");
    setErrorTitle("");
    setErrorDetail("");

    const cleanup = async () => {
      const inst = scannerRef.current;
      scannerRef.current = null;
      if (!inst) return;
      try {
        if (inst.isScanning) await inst.stop();
      } catch {
        // Ignore stop errors
      }
      try {
        inst.clear();
      } catch {
        // Ignore clear errors
      }
    };

    const start = async () => {
      const isLocal =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      if (!window.isSecureContext && !isLocal) {
        if (!cancelled) {
          setStatus("error");
          setErrorTitle("HTTPS Needed for In-App Scanner");
          setErrorDetail(
            "Mobile browsers block in-page camera access on plain http:// Wi-Fi links. Scan the QR code using your phone's built-in Camera app to jump straight into the room, OR paste/type the 6-character code!"
          );
        }
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setStatus("error");
          setErrorTitle("Camera Unavailable");
          setErrorDetail(
            "This browser doesn't expose camera access. Please enter the 6-character room code manually."
          );
        }
        return;
      }

      try {
        const probe = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        probe.getTracks().forEach((t) => t.stop());
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        setStatus("error");
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setErrorTitle("Camera Permission Denied");
          setErrorDetail(
            "Allow camera access in your browser settings and try again, or type the 6-character room code."
          );
        } else {
          setErrorTitle("Could Not Open Camera");
          setErrorDetail(
            "No usable camera was found or another app is using it. Enter the 6-character room code instead."
          );
        }
        return;
      }

      if (cancelled) return;

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;
        const scanner = new Html5Qrcode(containerId, { verbose: false });
        scannerRef.current = scanner as unknown as typeof scannerRef.current;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decodedText) => {
            if (doneRef.current || cancelled) return;
            const code = extractRoomCode(decodedText);
            if (!code) return;
            doneRef.current = true;
            void cleanup().then(() => onDetected(code));
          },
          () => {}
        );
        if (!cancelled) setStatus("scanning");
      } catch {
        if (!cancelled) {
          await cleanup();
          setStatus("error");
          setErrorTitle("Scanner Error");
          setErrorDetail(
            "Failed to start the rear camera scanner. Type the 6-character room code manually."
          );
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      void cleanup();
    };
  }, [open, containerId, onDetected]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-zinc-700 bg-[#09090f] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-amber-300" />
            <h3 className="text-sm font-black uppercase tracking-wider text-zinc-100">
              Scan QR Code
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          {status === "error" ? (
            <div className="rounded-2xl border border-red-500/40 bg-red-950/30 p-4 text-center">
              <CameraOff className="mx-auto h-9 w-9 text-red-400" />
              <p className="mt-2 text-sm font-black text-red-200">{errorTitle}</p>
              <p className="mt-1 text-xs text-zinc-300">{errorDetail}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 w-full rounded-xl bg-amber-400 py-2 text-xs font-black text-zinc-950"
              >
                Use Code Input
              </button>
            </div>
          ) : (
            <>
              <div className="relative min-h-[220px] overflow-hidden rounded-2xl border border-zinc-700 bg-black">
                <div id={containerId} className="w-full" />
                {status === "starting" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/90 text-xs text-zinc-400">
                    <Camera className="h-7 w-7 animate-pulse text-amber-300" />
                    <span className="mt-2 font-mono uppercase">Starting camera...</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="mt-3 w-full rounded-xl border border-zinc-700 bg-zinc-900 py-2 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
