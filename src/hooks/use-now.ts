import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The current time (epoch ms), refreshed on an interval, so anything that
 * depends on the clock (past slots, hold countdowns, booking status) updates
 * on its own. Read the time from here instead of calling Date.now() while
 * rendering.
 */
/** The current time for event handlers. Screens read the ticking `useNow()` while rendering. */
export const timeNow = () => Date.now();

export function useNow(intervalMs = 20_000) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, intervalMs);
    // Timers pause while the app is in the background: catch up on return.
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      subscription?.remove();
    };
  }, [intervalMs]);

  return now;
}
