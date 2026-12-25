import { useEffect, useState } from 'react';

/**
 * Visibility-aware clock hook that pauses updates while the document/WebView
 * is backgrounded (document.hidden === true) to reduce idle CPU wakeups and
 * battery drain on Android devices.
 *
 * When `tickSeconds` is false, updates align cleanly to minute boundaries
 * instead of polling every 10–15 seconds.
 */
export function useVisibilityClock(options: {
  enabled?: boolean;
  tickSeconds?: boolean;
}): Date {
  const { enabled = true, tickSeconds = false } = options;
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;

    let timerId: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const clearTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNext = () => {
      clearTimer();
      if (disposed || document.hidden) return;

      const current = new Date();
      setNow(current);

      const delayMs = tickSeconds
        ? 1000 - current.getMilliseconds()
        : 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds()) + 50;

      timerId = setTimeout(scheduleNext, Math.max(250, delayMs));
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimer();
      } else {
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, tickSeconds]);

  return now;
}
