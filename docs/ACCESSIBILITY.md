# Accessibility (WCAG 2.2 AA)

- **Full keyboard operation**: Every control is reachable via `Tab`, with high-contrast `:focus-visible` outlines.
- **Safe shortcuts**: Reading shortcuts (`↓`, `Space`, `↑`, `F`, `1`, `3`, `5`, `Shift`, `[`, `]`) automatically ignore text inputs, selects, focused buttons (`Space`), and standard browser modifier shortcuts (`Ctrl`, `Cmd`, `Alt`).
- **Themes & contrast**: Light, Sepia, Dark, and High-Contrast themes meet WCAG 2.2 AA (`>= 4.5:1` UI text contrast).
- **Reduced motion**: Honors `prefers-reduced-motion: reduce`, disabling all toolbar, focus-overlay, and smooth-scroll transitions.
- **Touch & mobile**: Coarse-pointer controls enforce `>= 44px × 44px` tap targets; viewport supports `pinch-zoom` and `100dvh` safe areas on iOS Safari.
- **Screen readers**: A polite `aria-live="polite"` region announces document opens, page turns, skipped blank pages, and focus/ruler toggles without spamming on every individual line step.
- **Automated audit**: `tests/e2e/a11y.spec.ts` runs `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag22aa`) in CI.
