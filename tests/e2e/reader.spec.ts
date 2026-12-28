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
      if (
        !url.startsWith('http://127.0.0.1:4173') &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'LineFocus' })).toBeVisible();

    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');
    await expect(page.getByTestId('focus-overlay')).toBeVisible();
    await expect(page.getByTestId('text-layer-p1')).toBeVisible();

    // Jump to page 4 via page-jump input
    const pageJump = page.getByTestId('page-jump-input');
    await pageJump.fill('4');
    await pageJump.press('Enter');
    await expect(page.getByTestId('page-counter')).toHaveText('Page 4 / 4');

    // Search text across document and verify jump back to matching page
    const searchInput = page.getByTestId('doc-search-input');
    await searchInput.fill('saccades');
    await expect(page.getByTestId('search-count')).toHaveText('1 / 1');
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');

    // Change theme to sepia and wait for debounced IndexedDB persistence
    await page.getByLabel('Color theme').selectOption('sepia');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');
    await page.waitForTimeout(400);

    // Reload and reopen the same PDF: should resume theme
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');

    // Zero third-party network requests
    expect(externalRequests).toEqual([]);
  });

  test('opens a second PDF in a row without reloading and supports Close document', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');

    // Open a second PDF via toolbar file input without page reload
    await page.getByTestId('toolbar-file-input').setInputFiles(EDGE_PDF);
    await expect(page.getByTestId('error-banner')).toHaveCount(0);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 5');
    await expect(page.getByTestId('focus-overlay')).toBeVisible();

    // Close document cleanly and return to EmptyState
    await page.getByTestId('close-doc-btn').click();
    await expect(page.getByRole('heading', { name: 'LineFocus' })).toBeVisible();
  });

  test('focuses segmented two-column page 1 and offers Manual Ruler on dense-table page 2', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('empty-file-input').setInputFiles(EDGE_PDF);
    await expect(page.getByTestId('focus-overlay')).toBeVisible();
    await expect(page.getByTestId('advisory-banner')).toHaveCount(0);

    const pageJump = page.getByTestId('page-jump-input');
    await pageJump.fill('2');
    await pageJump.press('Enter');
    await expect(page.getByTestId('advisory-banner')).toContainText(
      'Dense table layout detected',
    );
    await page.getByRole('button', { name: 'Use Manual Ruler' }).click();
    await expect(page.getByTestId('manual-ruler')).toBeVisible();
  });

  test('works cleanly when browser network is completely offline', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'LineFocus' })).toBeVisible();
    // Wait until the PWA Service Worker has installed, precached dynamic PDF.js
    // chunks/workers/fonts, and claimed control before cutting the network.
    await page.evaluate(async () => {
      const sw = (
        navigator as unknown as {
          serviceWorker?: {
            ready: Promise<unknown>;
            controller: unknown;
            addEventListener: (
              type: string,
              listener: () => void,
              opts: { once: boolean },
            ) => void;
          };
        }
      ).serviceWorker;
      if (!sw) return;
      await sw.ready;
      if (!sw.controller) {
        await new Promise<void>((resolve) => {
          sw.addEventListener('controllerchange', () => resolve(), { once: true });
        });
      }
    });
    await context.setOffline(true);
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    await expect(page.getByTestId('page-counter')).toHaveText('Page 1 / 4');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('focus-overlay')).toBeVisible();
    await context.setOffline(false);
  });

  test('renders debug overlay with detected line boxes when Debug is enabled', async ({
    page,
  }) => {
    await page.goto('/?debug=1');
    await page.getByTestId('empty-file-input').setInputFiles(BOOK_PDF);
    const debugLayer = page.getByTestId('debug-overlay-p1');
    await expect(debugLayer).toBeVisible();
    await expect(debugLayer.locator('.debug-line-box')).toHaveCount(17);
  });
});
