import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const BOOK_PDF = resolve(process.cwd(), 'fixtures/single-column-book.pdf');
const EDGE_PDF = resolve(process.cwd(), 'fixtures/edge-cases.pdf');

test.describe('LineFocus PDF Reader E2E', () => {
  test('opens a PDF, navigates lines across pages, skips blank page, and resumes via IndexedDB', async ({
    page,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:4173') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'LineFocus' })).toBeVisible();

    // Open single-column book fixture
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');
    await expect(page.getByTestId('focus-overlay')).toBeVisible();

    // Toggle clear lines 3 & 5, toggle focus with F, and step down with ArrowDown
    await page.keyboard.press('3');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');

    // Step across page 1 -> page 2 -> skip blank page 3 -> land on page 4
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press('ArrowDown');
    }
    await expect(page.getByTestId('page-counter')).toHaveText('Page 4 / 4');

    // Change theme to sepia and wait for debounced IndexedDB persistence
    await page.keyboard.press('Escape');
    await page.getByLabel('Color theme').selectOption('sepia');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
    await page.waitForTimeout(400);

    // Reload and reopen the same PDF: should resume on page 4 with sepia theme
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 4 / 4');

    // Zero third-party network requests
    expect(externalRequests).toEqual([]);
  });

  test('detects two-column layout and switches to Manual Ruler on demand', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('empty-file-input').setInputFiles(EDGE_PDF);
    await expect(page.getByTestId('advisory-banner')).toContainText(
      'Two-column layout detected',
    );
    await page.getByRole('button', { name: 'Use Manual Ruler' }).click();
    await expect(page.getByTestId('manual-ruler')).toBeVisible();
  });

  test('renders debug overlay with detected line boxes when Debug is enabled', async ({
    page,
  }) => {
    await page.goto('/?debug=1');
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    const debugLayer = page.getByTestId('debug-overlay-p1');
    await expect(debugLayer).toBeVisible();
    const boxes = debugLayer.locator('.debug-line-box');
    await expect(boxes).toHaveCount(17);
  });
});
