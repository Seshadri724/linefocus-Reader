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

  return (
    <aside
      className="onboarding-strip"
      role="region"
      aria-label="Quick start guide"
      data-testid="onboarding-hint"
    >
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
