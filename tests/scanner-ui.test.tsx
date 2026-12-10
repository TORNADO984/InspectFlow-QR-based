// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import QrScanner from "../src/components/qr-scanner";
const { push, decode } = vi.hoisted(() => ({ push: vi.fn(), decode: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("jsqr", () => ({ default: decode }));
let getUserMedia: ReturnType<typeof vi.fn>;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("isSecureContext", true);
  getUserMedia = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("scanner screen", () => {
  function workingCamera() {
    const stop = vi.fn();
    getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(
      2,
    );
    vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(
      8,
    );
    vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(
      8,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({
        data: new Uint8ClampedArray(256),
        width: 8,
        height: 8,
      }),
    } as unknown as CanvasRenderingContext2D);
    return stop;
  }
  it("rejects invalid decoded camera frames without following a URL", async () => {
    const stop = workingCamera();
    decode.mockReturnValue({
      data: "https://untrusted.example/equipment/private",
    });
    const view = render(<QrScanner />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "printed from this site",
      ),
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    view.unmount();
    expect(stop).toHaveBeenCalledOnce();
  });
  it("authorizes decoded labels once despite repeated frames, then releases the camera and opens equipment", async () => {
    const stop = workingCamera();
    decode.mockReturnValue({
      data: `${window.location.origin}/equipment/asset-a`,
    });
    let resolve!: (v: unknown) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(<QrScanner />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await waitFor(() =>
      expect(decode.mock.calls.length).toBeGreaterThanOrEqual(3),
    );
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/app?equipmentId=asset-a",
      { headers: { "x-org-id": "" } },
    );
    expect(push).not.toHaveBeenCalled();
    await act(async () =>
      resolve({ ok: true, status: 200, json: async () => ({ id: "asset-a" }) }),
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledExactlyOnceWith("/equipment/asset-a");
  });
  it("offers manual lookup on insecure or unsupported browsers without requesting a camera", async () => {
    vi.stubGlobal("isSecureContext", false);
    render(<QrScanner />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    expect(screen.getByRole("status").textContent).toContain("needs HTTPS");
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Asset ID")).toBeDefined();
  });
  it("recovers from permission denial with a retry and manual fallback", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error(), { name: "NotAllowedError" }),
    );
    render(<QrScanner />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "permission denied",
      ),
    );
    expect(screen.getByRole("button", { name: "Start camera" })).toBeDefined();
    expect(screen.getByLabelText("Asset ID")).toBeDefined();
  });
  it("stops a camera arriving after the user cancels permission acquisition", async () => {
    const stop = vi.fn();
    let resolve!: (s: MediaStream) => void;
    getUserMedia.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(<QrScanner />);
    fireEvent.click(screen.getByRole("button", { name: "Start camera" }));
    fireEvent.click(screen.getByRole("button", { name: "Stop camera" }));
    await act(async () =>
      resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream),
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Start camera" })).toBeDefined();
  });
  it("reports missing assets and lets the user immediately retry the same manual ID", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        error: "Equipment not found in your active workspace.",
      }),
    });
    render(<QrScanner />);
    fireEvent.change(screen.getByLabelText("Asset ID"), {
      target: { value: "MISSING" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find equipment" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("not found"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Find equipment" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(push).not.toHaveBeenCalled();
  });
  it("rechecks workspace authorization before navigating and suppresses overlapping manual requests", async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    localStorage.setItem("inspectflow-org", "workshop-a");
    render(<QrScanner />);
    fireEvent.change(screen.getByLabelText("Asset ID"), {
      target: { value: "EQ-001" },
    });
    const button = screen.getByRole("button", { name: "Find equipment" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/app?assetId=EQ-001",
      { headers: { "x-org-id": "workshop-a" } },
    );
    expect(push).not.toHaveBeenCalled();
    await act(async () =>
      resolve({ ok: true, status: 200, json: async () => ({ id: "asset-a" }) }),
    );
    expect(push).toHaveBeenCalledExactlyOnceWith("/equipment/asset-a");
  });
  it("does not navigate if a lookup completes after leaving the scanner", async () => {
    let resolve!: (v: unknown) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const view = render(<QrScanner />);
    fireEvent.change(screen.getByLabelText("Asset ID"), {
      target: { value: "EQ-001" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Find equipment" }));
    view.unmount();
    await act(async () =>
      resolve({ ok: true, status: 200, json: async () => ({ id: "asset-a" }) }),
    );
    expect(push).not.toHaveBeenCalled();
  });
});
