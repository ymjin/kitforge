// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { MapController, MapProvider } from "../core/types.js";
import { Map } from "./Map.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fakeController(): MapController {
  return {
    native: {},
    setCenter: vi.fn(),
    getCenter: () => ({ lat: 0, lng: 0 }),
    setZoom: vi.fn(),
    getZoom: () => 1,
    fitBounds: vi.fn(),
    addMarker: vi.fn() as never,
    addPolygon: vi.fn() as never,
    addPolyline: vi.fn() as never,
    on: () => () => {},
    destroy: vi.fn(),
  };
}

async function render(provider: MapProvider, props: Partial<Parameters<typeof Map>[0]> = {}) {
  const el = document.createElement("div");
  const root = createRoot(el);
  await act(async () => {
    root.render(<Map provider={provider} center={{ lat: 37.5, lng: 127 }} zoom={16} {...props} />);
  });
  await act(async () => {});
  return root;
}

describe("<Map> (web)", () => {
  it("calls onReady with the controller when the SDK loads", async () => {
    const ctrl = fakeController();
    const provider: MapProvider = { id: "fake", load: () => Promise.resolve(), createMap: () => ctrl };
    const onReady = vi.fn();
    const onError = vi.fn();
    const root = await render(provider, { onReady, onError });
    expect(onReady).toHaveBeenCalledWith(ctrl);
    expect(onError).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("calls onError (not onReady) when the SDK script fails to load", async () => {
    const failure = new Error("Failed to load SDK script");
    const provider: MapProvider = { id: "fake", load: () => Promise.reject(failure), createMap: vi.fn() as never };
    const onReady = vi.fn();
    const onError = vi.fn();
    const root = await render(provider, { onReady, onError });
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onReady).not.toHaveBeenCalled();
    expect(provider.createMap).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("calls onError when createMap throws (e.g. invalid key)", async () => {
    const failure = new Error("auth failed");
    const provider: MapProvider = { id: "fake", load: () => Promise.resolve(), createMap: () => { throw failure; } };
    const onError = vi.fn();
    const root = await render(provider, { onError });
    expect(onError).toHaveBeenCalledWith(failure);
    act(() => root.unmount());
  });

  it("logs instead of leaving an unhandled rejection when onError is not given", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("offline");
    const provider: MapProvider = { id: "fake", load: () => Promise.reject(failure), createMap: vi.fn() as never };
    const root = await render(provider);
    expect(spy).toHaveBeenCalledWith(failure);
    spy.mockRestore();
    act(() => root.unmount());
  });
});
