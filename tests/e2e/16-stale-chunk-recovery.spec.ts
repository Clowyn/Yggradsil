import { test, expect } from '@playwright/test';

test.describe('Stale Lazy Chunk Recovery (text/html MIME error)', () => {
  test('Stale chunk text/html MIME error automatically reloads once and renders page without ErrorBoundary', async ({
    page,
  }) => {
    let attempt = 0;

    await page.route('**/src/pages/LoginPage.tsx*', async (route) => {
      attempt += 1;
      if (attempt === 1) {
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><html><body>Stale SPA shell</body></html>',
        });
        return;
      }
      await route.continue();
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    // First attempt hits text/html MIME error -> triggers automatic window.location.reload() -> second attempt loads cleanly
    await expect(page.getByRole('button', { name: /ENTER THE REALM/i })).toBeVisible({
      timeout: 15000,
    });
    expect(attempt).toBe(2);

    const reloadStamp = await page.evaluate(() =>
      window.sessionStorage.getItem('yggdrasil_chunk_reload_ts')
    );
    expect(reloadStamp).not.toBeNull();
    await expect(page.getByText(/The Arcane Weave Was Disrupted/i)).toHaveCount(0);
    await expect(page.getByText(/Yeni Sürüm Tespit Edildi/i)).toHaveCount(0);
  });

  test('Repeated stale chunk error within reload cooldown falls back cleanly to ErrorBoundary without infinite loop', async ({
    page,
  }) => {
    let requestCount = 0;

    await page.addInitScript(() => {
      window.sessionStorage.setItem('yggdrasil_chunk_reload_ts', String(Date.now()));
    });

    await page.route('**/src/pages/LoginPage.tsx*', async (route) => {
      requestCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><html><body>Stale SPA shell</body></html>',
      });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');

    await expect(page.getByText(/Yeni Sürüm Tespit Edildi/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Uygulamaya yeni bir güncelleme yüklendiği için/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Yeniden Uyumla \/ Reload/i })).toBeVisible();

    // Must not loop reloads infinitely while within cooldown window
    expect(requestCount).toBeLessThanOrEqual(2);
  });
});
