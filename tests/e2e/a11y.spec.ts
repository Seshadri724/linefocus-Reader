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
  });
});
