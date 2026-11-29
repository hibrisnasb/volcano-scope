/**
 * Camera controls on the canvas: drag to turn (3D only), wheel / trackpad pinch / two-finger pinch / Zoom slider to
 * zoom (0.6-3x), double-click to reset.
 */
import type { App } from '../app';
import { byId } from './dom';

const MIN_ZOOM = 0.6,
  MAX_ZOOM = 3;

export function bindCameraInput(app: App): void {
  const cv = app.canvas,
    view = app.view,
    slider = byId<HTMLInputElement>('sZoom'),
    out = byId('vZoom');

  const setZoom = (z: number) => {
    view.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    slider.value = String(view.zoom);
    out.textContent = view.zoom.toFixed(2) + '×';
  };
  slider.addEventListener('input', () => setZoom(+slider.value));
  setZoom(1);

  const touches = new Map<number, { x: number; y: number }>();
  let drag: { x: number; y: number; az: number; el: number } | null = null;
  let pinch: { d: number; z: number } | null = null;
  const spread = () => {
    const [p, q] = [...touches.values()];
    return Math.hypot(p.x - q.x, p.y - q.y);
  };

  cv.addEventListener('pointerdown', e => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
    if (touches.size === 2) {
      pinch = { d: spread(), z: view.zoom };
      drag = null;
      return;
    }
    if (app.settings.view !== '3d') return;
    drag = { x: e.clientX, y: e.clientY, az: view.dragAz, el: view.dragEl };
  });
  cv.addEventListener('pointermove', e => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) {
      setZoom((pinch.z * spread()) / Math.max(1, pinch.d));
      return;
    }
    if (!drag) return;
    const w = app.stage.clientWidth;
    view.dragAz = drag.az - ((e.clientX - drag.x) / w) * 140;
    view.dragEl = Math.max(-22, Math.min(45, drag.el + ((e.clientY - drag.y) / w) * 90));
  });
  const lift = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    drag = null;
  };
  cv.addEventListener('pointerup', lift);
  cv.addEventListener('pointercancel', lift);
  cv.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      setZoom(view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); // ctrlKey = trackpad pinch
    },
    { passive: false },
  );
  cv.addEventListener('dblclick', () => {
    view.dragAz = 0;
    view.dragEl = 0;
    setZoom(1);
  });
}
