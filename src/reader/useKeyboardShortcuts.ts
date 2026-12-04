import { useEffect } from 'react';
import type { ClearLinesCount } from '../types/reader.ts';

export interface KeyboardShortcutHandlers {
  enabled: boolean;
  manualRulerEnabled: boolean;
  onNextLine: () => void;
  onPrevLine: () => void;
  onToggleFocus: () => void;
  onSetClearLines: (count: ClearLinesCount) => void;
  onShiftRevealChange: (revealed: boolean) => void;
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
      // Never hijack browser shortcuts (Cmd/Ctrl/Alt combinations)
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      if (event.key === 'Shift') {
        handlers.onShiftRevealChange(true);
        return;
      }

      // Never hijack typing in inputs, sliders, or selects
      if (isEditableTarget(event.target)) {
        return;
      }

      // Allow Space/Enter on focused buttons to trigger the button normally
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
        case 'f':
        case 'F': {
          event.preventDefault();
          handlers.onToggleFocus();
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
