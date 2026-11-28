import { test, expect } from '@playwright/test';

test.describe('Auth Email Confirmation Redirect & Callback Handling', () => {
  test('Signup sends redirect_to matching active origin (never localhost:3000)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let capturedRedirectTo: string | null = null;
    let signupRequestCount = 0;

    await page.route('**/auth/v1/signup**', async (route) => {
      signupRequestCount += 1;
      const reqUrl = new URL(route.request().url());
      capturedRedirectTo = reqUrl.searchParams.get('redirect_to');

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-user-1',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'newadventurer@example.com',
          confirmation_sent_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          user_metadata: {
            username: 'Lyra',
            locale: 'en',
          },
        }),
      });
    });

    await page.goto('/login');
    await page.waitForLoadState('domcontentloaded');

    await page.getByRole('button', { name: /INSCRIBE YOUR NAME/i }).click();
    await page.getByPlaceholder('Eldrin the Wise').fill('Lyra');
    await page.getByPlaceholder('adventurer@yggdrasil.realm').fill('newadventurer@example.com');
    await page.getByPlaceholder('••••••••••••').fill('ArcaneCipher123!');

    await page.getByRole('button', { name: /SEAL YOUR OATH/i }).click();

    await expect(page.getByText(/Hesabınız oluşturuldu!/i)).toBeVisible({ timeout: 10000 });

    expect(signupRequestCount).toBe(1);
    expect(capturedRedirectTo).toBe('http://localhost:5173');
    expect(capturedRedirectTo).not.toContain('localhost:3000');
    expect(pageErrors).toEqual([]);
  });

  test('Expired/invalid email confirmation link shows error on /login and cleans hash', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(
      '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );
    await page.waitForLoadState('domcontentloaded');

    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('');

    const authError = page.getByTestId('auth-error-message');
    await expect(authError).toBeVisible({ timeout: 5000 });
    await expect(authError).toContainText('süresi dolmuş');
    expect(pageErrors).toEqual([]);
  });

  test('Successful email confirmation callback authenticates user and shows toast', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/auth/v1/user', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-user-1',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'newadventurer@example.com',
          email_confirmed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          user_metadata: {
            username: 'Lyra',
            locale: 'tr',
          },
        }),
      });
    });

    await page.route('**/rest/v1/profiles*', async (route) => {
      const accept = route.request().headers()['accept'] || '';
      const mockProfile = {
        id: 'mock-user-1',
        username: 'Lyra',
        role: 'player',
        locale: 'tr',
        avatar_url: null,
        created_at: new Date().toISOString(),
      };

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          accept.includes('application/vnd.pgrst.object+json') ? mockProfile : [mockProfile]
        ),
      });
    });

    await page.route('**/rest/v1/**', async (route) => {
      if (route.request().url().includes('/rest/v1/profiles')) {
        await route.fallback();
        return;
      }

      const accept = route.request().headers()['accept'] || '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(accept.includes('application/vnd.pgrst.object+json') ? null : []),
      });
    });

    await page.goto(
      '/#access_token=mock-access-token&refresh_token=mock-refresh-token&expires_in=3600&token_type=bearer&type=signup'
    );
    await page.waitForLoadState('domcontentloaded');

    await expect(page).toHaveURL('http://localhost:5173/', { timeout: 10000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('');

    const toast = page.getByTestId('arcane-toast').first();
    await expect(toast).toBeVisible({ timeout: 10000 });
    await expect(toast).toContainText('doğrulandı');
    expect(pageErrors).toEqual([]);
  });
});
