import { useEffect } from "react";

const POLL_INTERVAL_MS = 3000;

/** Calls `onTick` every few seconds while `isActive` and the page is visible. */
export function usePolling(isActive: boolean, onTick: () => void) {
  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) onTick();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isActive, onTick]);
}
