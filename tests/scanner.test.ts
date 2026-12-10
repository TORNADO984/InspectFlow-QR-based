import { describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";
import sharp from "sharp";
import jsQR from "jsqr";
import {
  CameraSession,
  ScanGate,
  cameraError,
  equipmentIdFromCode,
} from "../src/lib/scanner";
const origin = "https://workshop.example";
describe("equipment QR decoding", () => {
  it("decodes an actual printed-label image with the browser decoder", async () => {
    const url = `${origin}/equipment/casset123`;
    const png = await QRCode.toBuffer(url, { width: 600 });
    const { data, info } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    expect(equipmentIdFromCode(decoded!.data, origin)).toBe("casset123");
  });
  it("allows only equipment detail URLs from this origin", () => {
    for (const bad of [
      "ASSET-1",
      "javascript:alert(1)",
      `${origin}/equipment/new/label`,
      "https://evil.example/equipment/id",
      `${origin}/equipment/id?next=evil`,
      `${origin}/equipment/id#fragment`,
      `${origin}/equipment/%2F..`,
      `${origin}/templates/id`,
      `https://user:pass@workshop.example/equipment/id`,
    ])
      expect(() => equipmentIdFromCode(bad, origin)).toThrow();
    expect(equipmentIdFromCode(`${origin}/equipment/id/`, origin)).toBe("id");
  });
});
describe("camera session ownership", () => {
  it("stops all tracks when cancelled after acquisition", async () => {
    const stop = vi.fn();
    const stream = {
      getTracks: () => [{ stop }, { stop }],
    } as unknown as MediaStream;
    const session = new CameraSession();
    expect(await session.start(async () => stream)).toBe(stream);
    session.stop();
    session.stop();
    expect(stop).toHaveBeenCalledTimes(2);
  });
  it("releases streams arriving after navigation or stop", async () => {
    const stop = vi.fn();
    const session = new CameraSession();
    let resolve!: (stream: MediaStream) => void;
    const pending = session.start(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    session.stop();
    resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    expect(await pending).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
  });
  it("gives actionable permission, camera availability, and busy errors", () => {
    for (const [name, text] of [
      ["NotAllowedError", "permission denied"],
      ["NotFoundError", "No suitable camera"],
      ["NotReadableError", "Camera is busy"],
    ]) {
      expect(cameraError(Object.assign(new Error(), { name }))).toContain(text);
    }
  });
  it("suppresses concurrent/repeated detections but permits retry after a failure", () => {
    const gate = new ScanGate();
    expect(gate.accept("a", 0)).toBe(true);
    expect(gate.accept("b", 1)).toBe(false);
    gate.release();
    expect(gate.accept("a", 2000)).toBe(false);
    expect(gate.accept("a", 2500)).toBe(true);
    expect(gate.accept("a", 10000)).toBe(false);
  });
});
