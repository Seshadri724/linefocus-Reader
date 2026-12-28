import React from 'react';
import type { ReturnAnchor } from '../types/reader.ts';

export interface AnchorReturnTabProps {
  anchor: ReturnAnchor | null;
  onReturn: () => void;
  onDismiss: () => void;
}

/**
 * "Finger-in-the-Book" dog-ear return tab.
 * Appears quietly after jumping to a footnote, figure, outline section, or
 * search result so you can snap straight back to your exact line in one tap
 * or with Backspace / Alt+Left.
 */
export const AnchorReturnTab: React.FC<AnchorReturnTabProps> = ({
  anchor,
  onReturn,
  onDismiss,
}) => {
  if (!anchor) return null;

  return (
    <div
      className="anchor-return-tab"
      role="status"
      aria-live="polite"
      data-testid="anchor-return-tab"
    >
      <button
        type="button"
        className="anchor-return-btn"
        onClick={onReturn}
        title="Snap back to your previous reading line (Backspace or Alt+←)"
      >
        <span className="anchor-return-icon" aria-hidden="true">
          ↩
        </span>
        <span className="anchor-return-text">
          Back to p.{anchor.pageNumber}, line {anchor.lineIndex + 1}
        </span>
        <kbd className="anchor-return-kbd">⌫</kbd>
      </button>
      <button
        type="button"
        className="anchor-dismiss-btn"
        onClick={onDismiss}
        aria-label="Dismiss return anchor"
      >
        ×
      </button>
    </div>
  );
};
