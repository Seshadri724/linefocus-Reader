import { describe, expect, it } from 'vitest';
import {
  createInitialSessionState,
  sessionReducer,
} from '../../src/features/session/sessionReducer.ts';

describe('sessionReducer — manual ruler pinning and focus toggle', () => {
  it('preserves pinned manual ruler pages on other pages when toggling focus with F', () => {
    let state = createInitialSessionState();
    state = {
      ...state,
      activePage: 12,
      manualRulerEnabled: true,
      manualRulerPages: [5, 12],
      focusEnabled: true,
    };

    // Pressing F while on a pinned ruler page restores line focus ONLY for page 12
    const afterUnpinCurrent = sessionReducer(state, { type: 'TOGGLE_FOCUS' });
    expect(afterUnpinCurrent.manualRulerEnabled).toBe(false);
    expect(afterUnpinCurrent.focusEnabled).toBe(true);
    expect(afterUnpinCurrent.manualRulerPages).toEqual([5]);

    // Pressing F on a normal page toggles focus without wiping page 5's pin
    const afterToggleOff = sessionReducer(afterUnpinCurrent, { type: 'TOGGLE_FOCUS' });
    expect(afterToggleOff.focusEnabled).toBe(false);
    expect(afterToggleOff.manualRulerPages).toEqual([5]);

    // Navigating back to page 5 re-activates its pinned manual ruler
    const backOnPage5 = sessionReducer(afterToggleOff, {
      type: 'SET_POSITION',
      pageNumber: 5,
      lineIndex: 0,
    });
    expect(backOnPage5.manualRulerEnabled).toBe(true);
  });
});
