import { useEffect, useRef } from 'react';

/** Call function immediately, and then every intervalMs. Don't call if window is hidden. */
export function usePolling(fn: () => Promise<void> | void, intervalMs: number, deps: unknown[]): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let stopped = false;

    const tick = async () => {
      timer = undefined;
      if (stopped || document.hidden) return;
      running = true;
      try {
        await fnRef.current();
      } catch {
        // Calling functions should trap errors. Continue polling.
      } finally {
        running = false;
        if (!stopped && !document.hidden) timer = setTimeout(tick, intervalMs);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
      } else if (!running && timer === undefined) {
        void tick();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void tick();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, ...deps]);
}
