"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode, Camera, Search } from "lucide-react";
import {
  CameraSession,
  ScanGate,
  cameraError,
  equipmentIdFromCode,
} from "@/lib/scanner";

export default function QrScanner() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const session = useRef<CameraSession | null>(null);
  const gate = useRef(new ScanGate());
  const stopLoop = useRef<(() => void) | null>(null);
  const alive = useRef(true);
  const [state, setState] = useState<"idle" | "starting" | "scanning">("idle");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [assetId, setAssetId] = useState("");

  function stop() {
    stopLoop.current?.();
    session.current?.stop();
    session.current = null;
    if (video.current) video.current.srcObject = null;
  }
  useEffect(() => {
    alive.current = true;
    const hide = () => {
      if (document.hidden) {
        stop();
        setState("idle");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      alive.current = false;
      stop();
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);

  async function lookup(value: string, manual = false) {
    if (!gate.current.accept(value, Date.now(), manual ? 0 : 2500)) return;
    setBusy(true);
    setMessage("");
    try {
      const id = manual
        ? null
        : equipmentIdFromCode(value, window.location.origin);
      const query = new URLSearchParams(
        manual ? { assetId: value.trim() } : { equipmentId: id! },
      );
      const org = localStorage.getItem("inspectflow-org") ?? "";
      const response = await fetch(`/api/app?${query}`, {
        headers: { "x-org-id": org },
      });
      if (!alive.current) return;
      if (response.status === 401) {
        stop();
        window.location.assign(id ? `/equipment/${id}` : "/scan");
        return;
      }
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      stop();
      setState("idle");
      setMessage("Equipment found. Opening…");
      router.push(`/equipment/${body.id}`);
      // Keep the gate locked until unmount, including during navigation.
      return;
    } catch (error) {
      if (alive.current)
        setMessage(
          error instanceof Error ? error.message : "Lookup failed. Try again.",
        );
      gate.current.release();
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function start() {
    stop();
    setMessage("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage(
        "Camera scanning needs HTTPS and a browser with camera support. Use the asset ID below, or open this site over HTTPS in Safari or Chrome.",
      );
      return;
    }
    setState("starting");
    const current = new CameraSession();
    session.current = current;
    try {
      const [stream, { default: decode }] = await Promise.all([
        current.start(() =>
          navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
            },
          }),
        ),
        import("jsqr"),
      ]);
      if (!stream || session.current !== current || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play();
      if (session.current !== current) return;
      setState("scanning");
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unavailable");
      let cancelled = false;
      let timer: ReturnType<typeof setTimeout>;
      stopLoop.current = () => {
        cancelled = true;
        clearTimeout(timer);
      };
      const frame = () => {
        if (cancelled) return;
        try {
          const v = video.current;
          if (v && v.readyState >= 2 && v.videoWidth) {
            canvas.width = Math.min(v.videoWidth, 800);
            canvas.height = Math.round(
              (v.videoHeight * canvas.width) / v.videoWidth,
            );
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const result = decode(pixels.data, pixels.width, pixels.height);
            if (result) void lookup(result.data);
          }
          timer = setTimeout(frame, 200);
        } catch {
          stop();
          setState("idle");
          setMessage(
            "Camera preview could not be read. Try again or enter the asset ID below.",
          );
        }
      };
      frame();
    } catch (error) {
      current.stop();
      if (session.current === current && alive.current) {
        stop();
        setState("idle");
        setMessage(cameraError(error));
      }
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ONE SCAN AWAY</span>
          <h1>Find it. Check it. Keep it running.</h1>
          <p>
            Scan an InspectFlow label to open equipment in your active
            workspace.
          </p>
        </div>
      </div>
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <div className="scanner-grid">
        <section className="panel">
          <div className="panel-title">
            <h2>
              <QrCode size={20} /> Scan QR
            </h2>
            <span className="badge">
              {state === "scanning" ? "Camera on" : "Camera off"}
            </span>
          </div>
          <div className="camera-stage">
            <video
              ref={video}
              muted
              playsInline
              aria-label="Live camera preview"
              hidden={state !== "scanning"}
            />
            {state !== "scanning" && (
              <div className="camera-idle">
                <QrCode size={64} />
                <h3>
                  {state === "starting"
                    ? "Waiting for camera access…"
                    : "Your equipment, one scan away"}
                </h3>
                <p>
                  Use the rear camera and hold the whole QR label inside the
                  frame.
                </p>
              </div>
            )}
          </div>
          <div className="actions">
            {state === "idle" ? (
              <button
                className="button"
                disabled={busy}
                onClick={() => void start()}
              >
                <Camera size={18} /> Start camera
              </button>
            ) : (
              <button
                className="button secondary"
                onClick={() => {
                  stop();
                  setState("idle");
                }}
              >
                Stop camera
              </button>
            )}
          </div>
          <p className="scanner-hint">
            Camera frames stay on this device. Sign-in and workspace permissions
            still apply.
          </p>
        </section>
        <section className="panel">
          <div className="panel-title">
            <h2>Have the asset ID?</h2>
          </div>
          <p>
            Enter the exact asset ID printed on the label. This also works
            without camera access.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void lookup(assetId, true);
            }}
          >
            <label className="field">
              <span>Asset ID</span>
              <input
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                required
                maxLength={200}
                placeholder="e.g. DRILL-001"
                autoCapitalize="none"
              />
            </label>
            <button className="button" disabled={busy || !assetId.trim()}>
              <Search size={17} />
              {busy ? "Finding equipment…" : "Find equipment"}
            </button>
          </form>
          <div className="scanner-help">
            <ShieldNote />
          </div>
        </section>
      </div>
    </>
  );
}

function ShieldNote() {
  return (
    <>
      <h3>Keep your printed labels</h3>
      <p>
        Your phone’s Camera app can still open the same equipment link. If an
        asset is unavailable, check that you have selected the correct
        workspace.
      </p>
    </>
  );
}
