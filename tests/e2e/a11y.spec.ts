import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const BOOK_PDF = resolve(process.cwd(), 'fixtures/single-column-book.pdf');

test.describe('WCAG 2.2 AA Accessibility & Responsive Audit', () => {
  test('zero serious or critical axe violations on empty state and active reader', async ({
    page,
  }) => {
    await page.goto('/');
    const emptyScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    const emptySerious = emptyScan.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(emptySerious).toEqual([]);

    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');

    const readerScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
      .analyze();
    const readerSerious = readerScan.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical',
    );
    expect(readerSerious).toEqual([]);
  });

  test('works cleanly at 375px mobile width without horizontal overflow of controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.getByTestId('try-sample-btn').click();
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');
    await expect(page.getByTestId('focus-overlay')).toBeVisible();

    // Ensure document does not overflow horizontally and compact toolbar fits cleanly
    const layout = await page.evaluate(() => {
      const g = globalThis as unknown as {
        innerWidth: number;
        document: {
          documentElement: { scrollWidth: number };
          querySelector: (s: string) => { getBoundingClientRect: () => { width: number; height: number } } | null;
          querySelectorAll: (s: string) => ArrayLike<{
            textContent: string | null;
            id: string;
            getAttribute: (n: string) => string | null;
            getBoundingClientRect: () => { left: number; right: number; width: number; height: number };
          }>;
        };
      };
      const tb = g.document.querySelector('.reader-toolbar')?.getBoundingClientRect();
      const pg = g.document.querySelector('.pdf-page-shell')?.getBoundingClientRect();
      const offscreen: string[] = [];
      const controls = g.document.querySelectorAll('.reader-toolbar button, .reader-toolbar input, .reader-toolbar select');
      for (let i = 0; i < controls.length; i++) {
        const el = controls[i]!;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.right > g.innerWidth + 1 || r.left < -1) {
          offscreen.push(el.textContent?.trim() || el.getAttribute('aria-label') || el.id);
        }
      }
      return {
        docOverflow: g.document.documentElement.scrollWidth > g.innerWidth,
        toolbarH: tb ? Math.round(tb.height) : 0,
        pageW: pg ? Math.round(pg.width) : 0,
        offscreen,
      };
    });
    expect(layout.docOverflow).toBe(false);
    expect(layout.offscreen).toEqual([]);
    expect(layout.toolbarH).toBeLessThanOrEqual(80);
    expect(layout.pageW).toBeLessThanOrEqual(375);

    // Options bottom sheet must be reachable and open cleanly on mobile
    await page.getByRole('button', { name: 'Options' }).click();
    await expect(page.locator('#reader-options-popover')).toBeVisible();
  });
});
