import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Hides UI chrome calmly while the reader steps through lines via keyboard,
 * and restores it immediately on pointer movement, keyboard focus in chrome,
 * or Escape.
 */
export function useAutoHideChrome(hasDocument: boolean) {
  const [chromeVisible, setChromeVisible] = useState(true);
  const lastMousePos = useRef<{ x: number; y: number } | null>(null);

  const showChrome = useCallback(() => {
    setChromeVisible(true);
  }, []);

  const hideChromeForReading = useCallback(() => {
    if (hasDocument) {
      setChromeVisible(false);
    }
  }, [hasDocument]);

  useEffect(() => {
    if (!hasDocument) {
      setChromeVisible(true);
      return;
    }

    const onPointerMove = (event: PointerEvent) => {
      const prev = lastMousePos.current;
      if (
        !prev ||
        Math.hypot(event.clientX - prev.x, event.clientY - prev.y) >= 12
      ) {
        lastMousePos.current = { x: event.clientX, y: event.clientY };
        setChromeVisible(true);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [hasDocument]);

  return {
    chromeVisible,
    showChrome,
    hideChromeForReading,
  };
}
