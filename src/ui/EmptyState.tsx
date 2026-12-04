import React, { useRef, useState } from 'react';

export interface EmptyStateProps {
  onOpenFile: (file: File) => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ onOpenFile }) => {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <main className="empty-state-root">
      <div
        className={`dropzone-card ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) onOpenFile(file);
        }}
      >
        <h1 className="empty-title">LineFocus</h1>
        <p className="empty-subtitle">
          A quiet, local-first PDF reader that keeps the active line sharp and
          gently dims the surrounding page so you stay oriented without losing
          the ability to look back.
        </p>

        <button
          type="button"
          className="empty-open-btn"
          onClick={() => inputRef.current?.click()}
        >
          Choose a PDF file
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          data-testid="empty-file-input"
          aria-label="Open a local PDF document"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onOpenFile(file);
            e.target.value = '';
          }}
        />
        <p className="empty-drop-hint">or drag and drop a PDF anywhere here</p>

        <dl className="shortcuts-grid" aria-label="Keyboard shortcuts">
          <div>
            <dt>↓ / Space</dt>
            <dd>Next line</dd>
          </div>
          <div>
            <dt>↑</dt>
            <dd>Previous line</dd>
          </div>
          <div>
            <dt>F</dt>
            <dd>Focus on / off</dd>
          </div>
          <div>
            <dt>1 / 3 / 5</dt>
            <dd>Clear lines</dd>
          </div>
          <div>
            <dt>Hold Shift</dt>
            <dd>Reveal full page</dd>
          </div>
          <div>
            <dt>Click line</dt>
            <dd>Jump directly</dd>
          </div>
        </dl>

        <p className="empty-privacy-note">
          Files never leave your device. No accounts, no tracking, works offline.
        </p>
      </div>
    </main>
  );
};
