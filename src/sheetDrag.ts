// Gesty karty od dołu na telefonie (SPEC KA-T5–T8): karta idzie za palcem, po puszczeniu
// dociąga do stanu 1 (połowa), stanu 2 (85% ekranu) albo się zamyka. Liczy się też prędkość:
// zdecydowany ruch w dół zamyka kartę z każdego stanu, szybki ruch w górę ją rozwija.

import { useEffect, useRef, type RefObject } from "react";

export type SheetState = "half" | "full";

/** Wysokości stanów jako ułamek ekranu; te same wartości są w app.css (.sheetdock). */
export const SHEET_HALF = 0.5;
export const SHEET_FULL = 0.85;

const SNAP_MS = 240;
const EASE = `height ${SNAP_MS}ms cubic-bezier(.2, .8, .2, 1)`;

type Gesture = {
  y0: number; lastY: number; lastT: number; v: number; startH: number;
  fromBody: boolean; scrollTop: number; active: boolean; aborted: boolean;
};

export function useSheetDrag(
  el: RefObject<HTMLElement | null>,
  opts: { enabled: boolean; state: SheetState; onState: (s: SheetState) => void; onClose: () => void },
) {
  const o = useRef(opts);
  o.current = opts;
  const g = useRef<Gesture | null>(null);

  const start = (y: number, fromBody: boolean) => {
    const node = el.current;
    if (!node) return;
    const body = node.querySelector(".wn-sheet-body");
    g.current = {
      y0: y, lastY: y, lastT: performance.now(), v: 0, startH: node.getBoundingClientRect().height,
      fromBody, scrollTop: body?.scrollTop ?? 0, active: false, aborted: false,
    };
  };

  /** Zwraca true, gdy gest należy do karty (wtedy blokujemy przewijanie strony). */
  const move = (y: number): boolean => {
    const s = g.current, node = el.current;
    if (!s || !node || s.aborted) return false;
    const dy = y - s.y0;
    if (!s.active) {
      if (Math.abs(dy) < 6) return false;
      // W treści karty: przewijanie ma pierwszeństwo, dopóki treść nie jest na samej górze.
      if (s.fromBody && (s.scrollTop > 0 || (dy < 0 && o.current.state === "full"))) { s.aborted = true; return false; }
      s.active = true;
    }
    const now = performance.now();
    const dt = Math.max(1, now - s.lastT);
    s.v = 0.7 * ((y - s.lastY) / dt) + 0.3 * s.v; // px/ms, dodatnia w dół
    s.lastY = y; s.lastT = now;
    const full = window.innerHeight * SHEET_FULL;
    let h = s.startH - dy;
    if (h > full) h = full + (h - full) * 0.2; // lekki opór ponad stan 2
    node.style.transition = "none";
    node.style.height = `${Math.max(0, h)}px`;
    return true;
  };

  const end = (tapToggles: boolean) => {
    const s = g.current, node = el.current;
    g.current = null;
    if (!s || !node) return;
    const { state, onState, onClose } = o.current;
    if (!s.active) {
      if (tapToggles && !s.aborted) snap(node, state === "full" ? "half" : "full", onState);
      return;
    }
    const vh = window.innerHeight;
    const h = node.getBoundingClientRect().height;
    const half = vh * SHEET_HALF, full = vh * SHEET_FULL;
    let target: SheetState | "closed";
    if (s.v > 1.1) target = "closed";                          // zdecydowany ruch w dół
    else if (s.v < -0.4) target = "full";                      // szybki ruch w górę
    else if (s.v > 0.4) target = h > half * 1.05 ? "half" : "closed";
    else if (h < half * 0.6) target = "closed";
    else target = Math.abs(h - half) < Math.abs(h - full) ? "half" : "full";
    if (target === "closed") {
      node.style.transition = `height 180ms cubic-bezier(.4, 0, 1, 1)`;
      node.style.height = "0px";
      window.setTimeout(() => { node.style.transition = ""; node.style.height = ""; onClose(); }, 180);
    } else snap(node, target, onState);
  };

  useEffect(() => {
    const node = el.current;
    if (!node || !opts.enabled) return;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.target as Element;
      if (t.closest(".wn-sheet-menu")) return;
      start(e.touches[0].clientY, !!t.closest(".wn-sheet-body"));
    };
    const onMove = (e: TouchEvent) => { if (move(e.touches[0].clientY) && e.cancelable) e.preventDefault(); };
    const onEnd = (e: TouchEvent) => end(!!(e.target as Element).closest(".wn-sheet-grip"));
    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", onEnd);
    node.addEventListener("touchcancel", onEnd);
    return () => {
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", onEnd);
      node.removeEventListener("touchcancel", onEnd);
    };
  }, [el, opts.enabled]);

  /** Mysz (laptop, testy): uchwyt da się przeciągać tak samo jak palcem. */
  const gripMouse = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      start(e.clientY, false);
    },
    onPointerMove: (e: React.PointerEvent) => { if (e.pointerType === "mouse") move(e.clientY); },
    onPointerUp: (e: React.PointerEvent) => { if (e.pointerType === "mouse") end(true); },
  };
  return gripMouse;
}

/** Dociąga kartę do stanu: animuje wysokość, a po animacji oddaje ją klasom CSS. */
function snap(node: HTMLElement, target: SheetState, onState: (s: SheetState) => void) {
  const px = window.innerHeight * (target === "full" ? SHEET_FULL : SHEET_HALF);
  node.style.transition = EASE;
  node.style.height = `${px}px`;
  onState(target);
  window.setTimeout(() => { node.style.transition = ""; node.style.height = ""; }, SNAP_MS + 20);
}
