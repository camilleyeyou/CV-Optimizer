// Small interaction hooks used with styles/motion.css.
//
// Each hook only decorates a control that already works on its own. They do
// nothing when the user asks for reduced motion, and the pointer-driven ones
// (magnetic, tilt) do nothing on touch screens, where there is no hover.
import { useEffect, useLayoutEffect } from 'react';

const isBrowser = typeof window !== 'undefined';
const useIsoLayoutEffect = isBrowser ? useLayoutEffect : useEffect;

export function prefersReducedMotion() {
  return isBrowser && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function hasFinePointer() {
  return isBrowser && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/**
 * Magnetic: the element drifts a few pixels towards the pointer when the
 * pointer comes near, and springs back when it leaves.
 */
export function useMagnetic(ref, { strength = 0.28, radius = 70, max = 9 } = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !hasFinePointer()) return undefined;
    el.classList.add('magnetic');

    let frame = 0;
    const reset = () => {
      el.classList.remove('is-magnetized');
      el.style.setProperty('--mag-x', '0px');
      el.style.setProperty('--mag-y', '0px');
    };

    const onMove = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        // Only within the button's own box plus a margin around it.
        const outsideX = Math.abs(dx) - r.width / 2;
        const outsideY = Math.abs(dy) - r.height / 2;
        if (outsideX > radius || outsideY > radius) {
          if (el.classList.contains('is-magnetized')) reset();
          return;
        }
        el.classList.add('is-magnetized');
        el.style.setProperty('--mag-x', `${clamp(dx * strength, -max, max)}px`);
        el.style.setProperty('--mag-y', `${clamp(dy * strength, -max, max)}px`);
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', reset);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', reset);
      el.classList.remove('magnetic', 'is-magnetized');
    };
  }, [ref, strength, radius, max]);
}

/**
 * Tap pill glide: writes the selected item's box to CSS variables on a
 * .segmented container so a single pill can slide between items.
 * `selected` is whatever value changes when the selection changes.
 */
export function useGlidePill(ref, selected) {
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const place = (instant) => {
      const item = el.querySelector('[aria-selected="true"]');
      if (!item || !item.offsetWidth) return;
      if (instant) el.classList.add('pill-instant');
      el.style.setProperty('--pill-x', `${item.offsetLeft}px`);
      el.style.setProperty('--pill-y', `${item.offsetTop}px`);
      el.style.setProperty('--pill-w', `${item.offsetWidth}px`);
      el.style.setProperty('--pill-h', `${item.offsetHeight}px`);
      el.classList.add('has-pill');
      if (instant) {
        // Let the browser apply the jump before transitions come back.
        requestAnimationFrame(() => el.classList.remove('pill-instant'));
      }
    };

    place(!el.classList.contains('has-pill'));

    // Fonts loading, a resize, or the control appearing after being hidden
    // (the builder's switch is phone-only) all move the items.
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => place(true))
      : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [ref, selected]);
}

/**
 * Origin-aware menu: points the menu's transform-origin at the centre of the
 * button that opened it, so it grows out of that button.
 */
export function useOriginAware(menuRef, triggerRef, open) {
  useIsoLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;
    const m = menu.getBoundingClientRect();
    const t = trigger.getBoundingClientRect();
    const x = clamp(t.left + t.width / 2 - m.left, 0, m.width);
    const y = clamp(t.top + t.height / 2 - m.top, -t.height, m.height);
    menu.style.setProperty('--menu-origin', `${x}px ${y}px`);
  }, [menuRef, triggerRef, open]);
}

/**
 * Velocity tilt: leans the element in the direction the pointer is moving,
 * by how fast it is moving, and eases back to flat when the pointer stops.
 */
export function useVelocityTilt(ref, { maxDeg = 7, gain = 0.9 } = {}) {
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || !hasFinePointer()) return undefined;
    el.classList.add('velocity-tilt');

    let last = null;
    let tx = 0; // target, degrees
    let ty = 0;
    let cx = 0; // current
    let cy = 0;
    let frame = 0;

    const tick = () => {
      // Spring the target back towards flat, and the current towards target.
      tx *= 0.86;
      ty *= 0.86;
      cx += (tx - cx) * 0.22;
      cy += (ty - cy) * 0.22;
      el.style.setProperty('--tilt-x', `${cx.toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${cy.toFixed(2)}deg`);
      if (Math.abs(cx) > 0.02 || Math.abs(cy) > 0.02 || Math.abs(tx) > 0.02 || Math.abs(ty) > 0.02) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        el.style.setProperty('--tilt-x', '0deg');
        el.style.setProperty('--tilt-y', '0deg');
      }
    };

    const onMove = (e) => {
      const now = performance.now();
      if (last) {
        const dt = Math.max(8, now - last.t);
        const vx = (e.clientX - last.x) / dt; // px per ms
        const vy = (e.clientY - last.y) / dt;
        // Moving right leans the card right (rotateY +); moving down tips its
        // top away (rotateX -).
        ty = clamp(ty + vx * gain * 4, -maxDeg, maxDeg);
        tx = clamp(tx - vy * gain * 4, -maxDeg, maxDeg);
      }
      last = { x: e.clientX, y: e.clientY, t: now };
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const onLeave = () => {
      last = null;
      tx = 0;
      ty = 0;
      if (!frame) frame = requestAnimationFrame(tick);
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.classList.remove('velocity-tilt');
      el.style.removeProperty('--tilt-x');
      el.style.removeProperty('--tilt-y');
    };
  }, [ref, maxDeg, gain]);
}
