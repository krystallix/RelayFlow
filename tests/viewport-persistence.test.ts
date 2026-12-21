import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  DEFAULT_CANVAS_VIEWPORT,
  VIEWPORT_STORAGE_KEY,
  loadSavedViewport,
  saveViewport,
} from "../src/utils/viewportPersistence";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("Canvas Viewport Persistence", () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const localStorage = createMemoryStorage();
    (globalThis as any).window = { localStorage };
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
  });

  it("returns default viewport when nothing is stored", () => {
    expect(loadSavedViewport()).toEqual(DEFAULT_CANVAS_VIEWPORT);
  });

  it("persists and restores zoomScale and panOffset across refresh", () => {
    saveViewport({ zoomScale: 1.25, panOffset: { x: -240, y: 85 } });
    expect(loadSavedViewport()).toEqual({
      zoomScale: 1.25,
      panOffset: { x: -240, y: 85 },
    });
  });

  it("clamps zoomScale within valid bounds when saving", () => {
    saveViewport({ zoomScale: 10, panOffset: { x: 50, y: 60 } });
    expect(loadSavedViewport().zoomScale).toBe(3);

    saveViewport({ zoomScale: 0.01, panOffset: { x: 50, y: 60 } });
    expect(loadSavedViewport().zoomScale).toBe(0.2);
  });

  it("falls back to default viewport when stored JSON is corrupt or invalid", () => {
    window.localStorage.setItem(VIEWPORT_STORAGE_KEY, "{not-json");
    expect(loadSavedViewport()).toEqual(DEFAULT_CANVAS_VIEWPORT);

    window.localStorage.setItem(
      VIEWPORT_STORAGE_KEY,
      JSON.stringify({ zoomScale: 99, panOffset: { x: 10, y: 20 } })
    );
    expect(loadSavedViewport()).toEqual(DEFAULT_CANVAS_VIEWPORT);

    window.localStorage.setItem(
      VIEWPORT_STORAGE_KEY,
      JSON.stringify({ zoomScale: 1, panOffset: { x: null, y: 20 } })
    );
    expect(loadSavedViewport()).toEqual(DEFAULT_CANVAS_VIEWPORT);
  });

  it("ignores non-finite values when saving", () => {
    saveViewport({ zoomScale: 1.1, panOffset: { x: 10, y: 20 } });
    saveViewport({ zoomScale: Number.NaN, panOffset: { x: 0, y: 0 } });
    expect(loadSavedViewport()).toEqual({
      zoomScale: 1.1,
      panOffset: { x: 10, y: 20 },
    });
  });
});
