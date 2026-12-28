import React from 'react';
import type { ReaderError } from '../types/reader.ts';

export interface ErrorBannerProps {
  error: ReaderError | null;
  advisoryMessage: string | null;
  storageWarning: string | null;
  showManualRulerAction: boolean;
  onEnableManualRuler: () => void;
  onDismissError: () => void;
  onDismissAdvisory: () => void;
  onDismissStorageWarning?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  error,
  advisoryMessage,
  storageWarning,
  showManualRulerAction,
  onEnableManualRuler,
  onDismissError,
  onDismissAdvisory,
  onDismissStorageWarning,
}) => {
  if (!error && !advisoryMessage && !storageWarning) return null;

  return (
    <div className="status-banners" role="region" aria-label="Document notices">
      {error && (
        <div className="banner banner-error" role="alert" data-testid="error-banner">
          <div>
            <strong>{error.title}:</strong> {error.message}
          </div>
          <button
            type="button"
            className="banner-btn"
            onClick={onDismissError}
            aria-label="Dismiss error message"
          >
            Dismiss
          </button>
        </div>
      )}

      {advisoryMessage && (
        <div className="banner banner-advisory" role="status" data-testid="advisory-banner">
          <span>{advisoryMessage}</span>
          <div className="banner-actions">
            {showManualRulerAction && (
              <button
                type="button"
                className="banner-btn"
                onClick={onEnableManualRuler}
              >
                Use Manual Ruler
              </button>
            )}
            <button
              type="button"
              className="banner-btn"
              onClick={onDismissAdvisory}
              aria-label="Dismiss page notice"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {storageWarning && (
        <div className="banner banner-storage" role="status" data-testid="storage-banner">
          <span>{storageWarning}</span>
          {onDismissStorageWarning && (
            <button
              type="button"
              className="banner-btn"
              onClick={onDismissStorageWarning}
              aria-label="Dismiss storage notice"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  );
};
