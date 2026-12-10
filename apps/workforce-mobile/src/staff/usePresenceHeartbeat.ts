import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { sendPresence } from './api';

const INTERVAL = 60_000;
const TOUCH_WINDOW = 3 * 60_000;

/**
 * POST /doctor/presence every 60s, only while the app is active AND the
 * screen was touched in the last 3 minutes. Spread `onTouchStart` on a
 * View wrapping the screen.
 */
export function usePresenceHeartbeat(enabled = true) {
// eslint-disable-next-line react-hooks/purity
  const lastTouch = useRef(Date.now());
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { appState.current = s; });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const beat = () => {
      if (appState.current === 'active' && Date.now() - lastTouch.current < TOUCH_WINDOW) {
        sendPresence().catch(() => undefined);
      }
    };
    beat();
    const t = setInterval(beat, INTERVAL);
    return () => clearInterval(t);
  }, [enabled]);

  const onTouchStart = useCallback(() => { lastTouch.current = Date.now(); }, []);
  return { onTouchStart };
}
