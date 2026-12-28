import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { OutlineNode } from '../types/layout.ts';
import type { LineBookmark } from '../types/reader.ts';

export interface CommandAction {
  id: string;
  label: string;
  group: 'Profile' | 'Action' | 'Outline' | 'Bookmark';
  hint?: string;
  run: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  outline: readonly OutlineNode[];
  bookmarks: readonly LineBookmark[];
  onClose: () => void;
  onApplyProfile: (profile: 'deep-study' | 'skim' | 'night') => void;
  onJumpToPage: (pageNumber: number) => void;
  onJumpToLine: (pageNumber: number, lineIndex: number) => void;
  onCropMargins: () => void;
  onTogglePacer: () => void;
  onToggleReadAloud: () => void;
  onToggleManualRuler: () => void;
  onToggleMaskNextLine: () => void;
  onToggleTactileAudio: () => void;
  onExportBookmarks: () => void;
}

function flattenOutline(nodes: readonly OutlineNode[], depth = 0): Array<{ title: string; pageNumber: number }> {
  const out: Array<{ title: string; pageNumber: number }> = [];
  for (const n of nodes) {
    if (n.pageNumber !== null) {
      out.push({ title: `${'  '.repeat(depth)}${n.title}`, pageNumber: n.pageNumber });
    }
    if (n.children.length > 0) {
      out.push(...flattenOutline(n.children, depth + 1));
    }
  }
  return out;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  outline,
  bookmarks,
  onClose,
  onApplyProfile,
  onJumpToPage,
  onJumpToLine,
  onCropMargins,
  onTogglePacer,
  onToggleReadAloud,
  onToggleManualRuler,
  onToggleMaskNextLine,
  onToggleTactileAudio,
  onExportBookmarks,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const base: CommandAction[] = [
      {
        id: 'profile-study',
        label: 'Profile: Deep Study (1 line, dim 72%, keep blocks)',
        group: 'Profile',
        run: () => onApplyProfile('deep-study'),
      },
      {
        id: 'profile-skim',
        label: 'Profile: Skim (3 lines, curtain mode, 320 WPM)',
        group: 'Profile',
        run: () => onApplyProfile('skim'),
      },
      {
        id: 'profile-night',
        label: 'Profile: Night Comfort (Dark theme, dim 78%, soft tint)',
        group: 'Profile',
        run: () => onApplyProfile('night'),
      },
      {
        id: 'act-crop',
        label: 'Smart Auto-Crop Blank Margins',
        group: 'Action',
        run: onCropMargins,
      },
      {
        id: 'act-pacer',
        label: 'Toggle WPM Auto-Pacer',
        group: 'Action',
        hint: 'P',
        run: onTogglePacer,
      },
      {
        id: 'act-speech',
        label: 'Toggle Local Read-Along (Web Speech)',
        group: 'Action',
        run: onToggleReadAloud,
      },
      {
        id: 'act-ruler',
        label: 'Toggle Manual Ruler for Current Page',
        group: 'Action',
        hint: 'R',
        run: onToggleManualRuler,
      },
      {
        id: 'act-mask-next',
        label: 'Toggle Active-Recall Mask Next Line',
        group: 'Action',
        hint: 'M',
        run: onToggleMaskNextLine,
      },
      {
        id: 'act-tactile-audio',
        label: 'Toggle Tactile Paper Micro-Tick Audio',
        group: 'Action',
        run: onToggleTactileAudio,
      },
    ];

    if (bookmarks.length > 0) {
      base.push({
        id: 'act-export-bm',
        label: `Export ${bookmarks.length} Bookmarks to Markdown (.md)`,
        group: 'Action',
        run: onExportBookmarks,
      });
    }

    for (const item of flattenOutline(outline)) {
      base.push({
        id: `outline-${item.pageNumber}-${item.title}`,
        label: item.title,
        group: 'Outline',
        hint: `P.${item.pageNumber}`,
        run: () => onJumpToPage(item.pageNumber),
      });
    }

    for (const bm of bookmarks) {
      base.push({
        id: `bm-${bm.id}`,
        label: bm.text.slice(0, 72),
        group: 'Bookmark',
        hint: `P.${bm.pageNumber}`,
        run: () => onJumpToLine(bm.pageNumber, bm.lineIndex),
      });
    }

    return base;
  }, [
    outline,
    bookmarks,
    onApplyProfile,
    onCropMargins,
    onTogglePacer,
    onToggleReadAloud,
    onToggleManualRuler,
    onToggleMaskNextLine,
    onToggleTactileAudio,
    onExportBookmarks,
    onJumpToPage,
    onJumpToLine,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      data-testid="command-palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="palette-sheet">
        <input
          ref={inputRef}
          type="search"
          className="palette-input"
          placeholder="Jump to section, bookmark, profile, or command…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelectedIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelectedIdx((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter' && filtered[selectedIdx]) {
              e.preventDefault();
              filtered[selectedIdx]!.run();
              onClose();
            }
          }}
        />
        <ul className="palette-list" role="listbox">
          {filtered.length === 0 && (
            <li className="palette-empty">No matching commands</li>
          )}
          {filtered.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={idx === selectedIdx}
                className={`palette-item ${idx === selectedIdx ? 'is-selected' : ''}`}
                onClick={() => {
                  item.run();
                  onClose();
                }}
              >
                <span className="palette-group">{item.group}</span>
                <span className="palette-label">{item.label}</span>
                {item.hint && <kbd className="palette-hint">{item.hint}</kbd>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
