import React from 'react';

export interface OnboardingHintProps {
  visible: boolean;
  onDismiss: () => void;
}

/**
 * Calm, dismissible 3-step first-run onboarding strip persisted in local storage.
 */
export const OnboardingHint: React.FC<OnboardingHintProps> = ({
  visible,
  onDismiss,
}) => {
  if (!visible) return null;

  const isTouchOrNarrow =
    typeof window !== 'undefined' &&
    (window.innerWidth < 768 ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches));

  return (
    <aside
      className="onboarding-strip"
      role="region"
      aria-label="Quick start guide"
      data-testid="onboarding-hint"
    >
      {isTouchOrNarrow ? (
        <ol className="onboarding-steps">
          <li>
            <strong>Tap</strong> any line to jump
          </li>
          <li>
            Use <kbd>↑</kbd> / <kbd>↓</kbd> to step
          </li>
          <li>
            Hold <kbd>Peek</kbd> to scan
          </li>
        </ol>
      ) : (
        <ol className="onboarding-steps">
          <li>
            <strong>1. Open</strong> a local PDF or sample
          </li>
          <li>
            <strong>2. Step</strong> lines with <kbd>↓</kbd> / <kbd>↑</kbd>
          </li>
          <li>
            <strong>3. Reveal</strong> full page anytime by holding <kbd>Shift</kbd>
          </li>
        </ol>
      )}
      <button
        type="button"
        className="banner-btn"
        onClick={onDismiss}
        aria-label="Dismiss quick start guide"
      >
        Got it
      </button>
    </aside>
  );
};
