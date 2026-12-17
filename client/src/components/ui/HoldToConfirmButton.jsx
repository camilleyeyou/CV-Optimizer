import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A button that has to be pressed and held to act, for deletions that cannot
 * be undone. A fill sweeps across while it is held; letting go early rewinds
 * it and nothing happens.
 *
 * Works with a mouse, a finger, or the keyboard (hold Space or Enter). Screen
 * readers activate buttons with a single click and cannot hold, so a click
 * that comes from assistive technology, not from a key or pointer we were
 * already tracking, confirms straight away. This button always sits inside a
 * dialog that has already asked "are you sure?", so that path still has a
 * confirmation in front of it.
 */
const HoldToConfirmButton = ({
  onConfirm,
  duration = 1100,
  className = 'btn btn-danger-solid',
  hint = 'Press and hold to confirm',
  disabled,
  loading,
  children,
  ...rest
}) => {
  const ref = useRef(null);
  const frame = useRef(0);
  const start = useRef(0);
  const progress = useRef(0);
  const active = useRef(false);
  const lastKeyUp = useRef(0);
  const [holding, setHolding] = useState(false);
  const hintId = useRef(`hold-hint-${Math.random().toString(36).slice(2, 8)}`).current;

  const setFill = (v) => {
    progress.current = v;
    ref.current?.style.setProperty('--hold', String(v));
  };

  const rewind = useCallback(() => {
    cancelAnimationFrame(frame.current);
    const from = progress.current;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 220);
      setFill(from * (1 - k));
      if (k < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, []);

  const begin = useCallback(() => {
    if (disabled || loading || active.current) return;
    active.current = true;
    setHolding(true);
    cancelAnimationFrame(frame.current);
    start.current = performance.now() - progress.current * duration;
    const step = (now) => {
      if (!active.current) return;
      const k = Math.min(1, (now - start.current) / duration);
      setFill(k);
      if (k >= 1) {
        active.current = false;
        setHolding(false);
        navigator.vibrate?.(12);
        onConfirm?.();
        setFill(0);
        return;
      }
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [disabled, loading, duration, onConfirm]);

  const cancel = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    setHolding(false);
    rewind();
  }, [rewind]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    begin();
  };

  const onKeyDown = (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      begin();
    }
  };

  const onKeyUp = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      lastKeyUp.current = performance.now();
      cancel();
    }
  };

  const onClick = (e) => {
    // detail is 0 for clicks that no pointer made. Ignore the one browsers
    // fire straight after a key we were already handling.
    const afterKey = performance.now() - lastKeyUp.current < 80;
    if (e.detail === 0 && !active.current && !afterKey && !disabled && !loading) {
      onConfirm?.();
    }
  };

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`${className} btn-hold ${holding ? 'is-holding' : ''}`}
        disabled={disabled}
        data-loading={loading || undefined}
        aria-describedby={hintId}
        onPointerDown={onPointerDown}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={cancel}
        onClick={onClick}
        onContextMenu={(e) => e.preventDefault()}
        {...rest}
      >
        {children}
      </button>
      <span id={hintId} className="sr-only">{hint}</span>
    </>
  );
};

export default HoldToConfirmButton;
