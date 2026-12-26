import React, { useRef, useState } from 'react';
import type { RecentBookMeta } from '../types/reader.ts';

export interface EmptyStateProps {
  recentBooks: readonly RecentBookMeta[];
  onOpenFile: (file: File) => void;
  onOpenSample: () => void;
  onOpenRecent: (book: RecentBookMeta) => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  recentBooks,
  onOpenFile,
  onOpenSample,
  onOpenRecent,
}) => {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <main className="empty-state-root">
      <div
        className={`dropzone-card ${dragging ? 'is-dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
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

        <div className="empty-cta-row">
          <button
            type="button"
            className="empty-open-btn"
            onClick={() => inputRef.current?.click()}
          >
            Choose a PDF file
          </button>
          <button
            type="button"
            className="toolbar-btn"
            data-testid="try-sample-btn"
            onClick={onOpenSample}
          >
            Try a sample PDF
          </button>
        </div>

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

        {recentBooks.length > 0 && (
          <section className="recent-shelf" aria-label="Continue reading">
            <h2 className="recent-shelf-title">Continue reading (stored locally)</h2>
            <ul className="recent-shelf-list">
              {recentBooks.map((book) => (
                <li key={book.fingerprint}>
                  <button
                    type="button"
                    className="recent-book-btn"
                    onClick={() => onOpenRecent(book)}
                  >
                    <span className="recent-book-name">{book.fileName}</span>
                    <span className="recent-book-meta">
                      Page {book.pageNumber} / {book.pageCount}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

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
            <dt>J / K</dt>
            <dd>Paragraph jump</dd>
          </div>
          <div>
            <dt>F / R</dt>
            <dd>Focus / Ruler</dd>
          </div>
          <div>
            <dt>1 / 3 / 5</dt>
            <dd>Clear lines</dd>
          </div>
          <div>
            <dt>Hold Shift</dt>
            <dd>Reveal full page</dd>
          </div>
        </dl>

        <p className="empty-privacy-note">
          Files never leave your device. No accounts, no tracking, works offline.
        </p>
      </div>
    </main>
  );
};
