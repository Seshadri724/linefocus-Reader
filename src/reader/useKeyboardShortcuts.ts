import { useEffect } from 'react';
import type { ClearLinesCount } from '../types/reader.ts';

export interface KeyboardShortcutHandlers {
  enabled: boolean;
  manualRulerEnabled: boolean;
  onNextLine: () => void;
  onPrevLine: () => void;
  onNextParagraph: () => void;
  onPrevParagraph: () => void;
  onToggleFocus: () => void;
  onToggleManualRuler: () => void;
  onToggleMaskNextLine: () => void;
  onReturnToAnchor: () => void;
  onBookmarkLine: () => void;
  onTogglePacer: () => void;
  onOpenPalette: () => void;
  onSetClearLines: (count: ClearLinesCount) => void;
  onShiftRevealChange: (revealed: boolean) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onNudgeRuler: (deltaPx: number) => void;
  onResizeRuler: (deltaPx: number) => void;
  onShowChrome: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  useEffect(() => {
    if (!handlers.enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && (event.key === 'k' || event.key === 'K')) {
        event.preventDefault();
        handlers.onOpenPalette();
        return;
      }
      if (event.altKey && event.key === 'ArrowLeft' && !isEditableTarget(event.target)) {
        event.preventDefault();
        handlers.onReturnToAnchor();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === 'Shift') {
        handlers.onShiftRevealChange(true);
        return;
      }

      if (isEditableTarget(event.target)) {
        return;
      }

      if (
        event.key === ' ' &&
        event.target instanceof HTMLElement &&
        event.target.tagName === 'BUTTON'
      ) {
        return;
      }

      switch (event.key) {
        case 'ArrowDown':
        case ' ': {
          event.preventDefault();
          if (handlers.manualRulerEnabled) {
            handlers.onNudgeRuler(24);
          } else {
            handlers.onNextLine();
          }
          break;
        }
        case 'ArrowUp': {
          event.preventDefault();
          if (handlers.manualRulerEnabled) {
            handlers.onNudgeRuler(-24);
          } else {
            handlers.onPrevLine();
          }
          break;
        }
        case 'j':
        case 'J': {
          event.preventDefault();
          if (!handlers.manualRulerEnabled) {
            handlers.onNextParagraph();
          }
          break;
        }
        case 'k':
        case 'K': {
          event.preventDefault();
          if (!handlers.manualRulerEnabled) {
            handlers.onPrevParagraph();
          }
          break;
        }
        case 'f':
        case 'F': {
          event.preventDefault();
          handlers.onToggleFocus();
          break;
        }
        case 'p':
        case 'P': {
          event.preventDefault();
          handlers.onTogglePacer();
          break;
        }
        case 'b':
        case 'B': {
          event.preventDefault();
          handlers.onBookmarkLine();
          break;
        }
        case 'r':
        case 'R': {
          event.preventDefault();
          handlers.onToggleManualRuler();
          break;
        }
        case 'm':
        case 'M': {
          event.preventDefault();
          handlers.onToggleMaskNextLine();
          break;
        }
        case 'Backspace': {
          event.preventDefault();
          handlers.onReturnToAnchor();
          break;
        }
        case '1': {
          event.preventDefault();
          handlers.onSetClearLines(1);
          break;
        }
        case '3': {
          event.preventDefault();
          handlers.onSetClearLines(3);
          break;
        }
        case '5': {
          event.preventDefault();
          handlers.onSetClearLines(5);
          break;
        }
        case '+':
        case '=': {
          event.preventDefault();
          handlers.onZoomIn();
          break;
        }
        case '-': {
          event.preventDefault();
          handlers.onZoomOut();
          break;
        }
        case '0': {
          event.preventDefault();
          handlers.onZoomReset();
          break;
        }
        case '[': {
          if (handlers.manualRulerEnabled) {
            event.preventDefault();
            handlers.onResizeRuler(-10);
          }
          break;
        }
        case ']': {
          if (handlers.manualRulerEnabled) {
            event.preventDefault();
            handlers.onResizeRuler(10);
          }
          break;
        }
        case 'Escape': {
          handlers.onShowChrome();
          break;
        }
        default:
          break;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') {
        handlers.onShiftRevealChange(false);
      }
    };

    const onBlur = () => {
      handlers.onShiftRevealChange(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handlers]);
}
