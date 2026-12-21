export interface CanvasViewport {
  zoomScale: number;
  panOffset: { x: number; y: number };
}

export const VIEWPORT_STORAGE_KEY = "relayflow_canvas_viewport_v1";

export const DEFAULT_CANVAS_VIEWPORT: CanvasViewport = {
  zoomScale: 0.85,
  panOffset: { x: 100, y: 15 },
};

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;

export function loadSavedViewport(): CanvasViewport {
  if (typeof window === "undefined") return DEFAULT_CANVAS_VIEWPORT;
  try {
    const raw = window.localStorage.getItem(VIEWPORT_STORAGE_KEY);
    if (!raw) return DEFAULT_CANVAS_VIEWPORT;
    const parsed = JSON.parse(raw);
    const zoom = parsed?.zoomScale;
    const panX = parsed?.panOffset?.x;
    const panY = parsed?.panOffset?.y;
    if (
      typeof zoom === "number" &&
      Number.isFinite(zoom) &&
      zoom >= MIN_ZOOM &&
      zoom <= MAX_ZOOM &&
      typeof panX === "number" &&
      Number.isFinite(panX) &&
      typeof panY === "number" &&
      Number.isFinite(panY)
    ) {
      return {
        zoomScale: zoom,
        panOffset: { x: panX, y: panY },
      };
    }
  } catch {
    // Ignore storage read / JSON parse errors
  }
  return DEFAULT_CANVAS_VIEWPORT;
}

export function saveViewport(viewport: CanvasViewport): void {
  if (typeof window === "undefined") return;
  const { zoomScale, panOffset } = viewport;
  if (
    !Number.isFinite(zoomScale) ||
    !Number.isFinite(panOffset.x) ||
    !Number.isFinite(panOffset.y)
  ) {
    return;
  }
  try {
    window.localStorage.setItem(
      VIEWPORT_STORAGE_KEY,
      JSON.stringify({
        zoomScale: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoomScale)),
        panOffset: { x: panOffset.x, y: panOffset.y },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}
