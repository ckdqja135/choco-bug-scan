import { panBy, W, zoomAt, type Cam } from './scan';

// Drag or swipe moves the probe, pinch or wheel zooms. Calls changed() after every camera move.
export function attachControls(canvas: HTMLCanvasElement, cam: Cam, changed: () => void) {
  const pointers = new Map<number, { x: number; y: number }>();

  // client position to scene pixels; the canvas is letterboxed by object-fit: contain
  const toScene = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    const k = Math.min(r.width / canvas.width, r.height / canvas.height);
    return {
      x: (e.clientX - r.left - (r.width - canvas.width * k) / 2) / k + (W - canvas.width) / 2,
      y: (e.clientY - r.top - (r.height - canvas.height * k) / 2) / k,
    };
  };

  const down = (e: PointerEvent) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, toScene(e));
  };

  const move = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = toScene(e);
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      // pinch: zoom by the change in finger distance around their midpoint, and follow the midpoint
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y);
      const d1 = Math.hypot(p.x - other.x, p.y - other.y);
      if (d0 > 0) zoomAt(cam, (p.x + other.x) / 2, (p.y + other.y) / 2, d1 / d0);
      panBy(cam, (p.x - prev.x) / 2, (p.y - prev.y) / 2);
    } else {
      panBy(cam, p.x - prev.x, p.y - prev.y);
    }
    pointers.set(e.pointerId, p);
    changed();
  };

  const up = (e: PointerEvent) => pointers.delete(e.pointerId);

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = toScene(e);
    // a trackpad pinch arrives as ctrl+wheel with small deltas
    zoomAt(cam, p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)));
    changed();
  };

  // iOS Safari zooms the whole page on a pinch through its own gesture events
  const noPageZoom = (e: Event) => e.preventDefault();

  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('gesturestart', noPageZoom);
  canvas.addEventListener('gesturechange', noPageZoom);
  return () => {
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', up);
    canvas.removeEventListener('wheel', wheel);
    canvas.removeEventListener('gesturestart', noPageZoom);
    canvas.removeEventListener('gesturechange', noPageZoom);
  };
}
