/** Labels contain only an equipment URL. Never follow a scanned arbitrary URL. */
export function equipmentIdFromCode(value: string, origin: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "Invalid code. Scan an InspectFlow equipment label or enter its asset ID below.",
    );
  }
  const match = /^\/equipment\/([a-zA-Z0-9_-]+)\/?$/.exec(url.pathname);
  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !match
  )
    throw new Error(
      "Scan an InspectFlow equipment label printed from this site.",
    );
  return match[1];
}

export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera permission denied. Allow camera access in your browser’s site settings, then try again, or enter the asset ID below.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No suitable camera found. Connect a camera or use the asset ID below.";
  if (name === "NotReadableError")
    return "Camera is busy. Close other apps using it and try again, or use the asset ID below.";
  return "Unable to start the camera. Try again or enter the asset ID below.";
}

/** A session owns even a stream that arrives after cancellation. */
export class CameraSession {
  private cancelled = false;
  private stream?: MediaStream;
  async start(getStream: () => Promise<MediaStream>) {
    const stream = await getStream();
    this.stream = stream;
    if (this.cancelled) {
      this.stop();
      return null;
    }
    return stream;
  }
  stop() {
    this.cancelled = true;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
  }
}

/** Prevent overlapping lookups and repeated frames from opening multiple pages. */
export class ScanGate {
  private busy = false;
  private last = "";
  private at = -Infinity;
  accept(value: string, now = Date.now(), cooldown = 2500) {
    if (this.busy || (value === this.last && now - this.at < cooldown))
      return false;
    this.busy = true;
    this.last = value;
    this.at = now;
    return true;
  }
  release() {
    this.busy = false;
  }
}
