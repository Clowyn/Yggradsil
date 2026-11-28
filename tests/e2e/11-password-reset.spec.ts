import { test, expect } from '@playwright/test';

test.describe('Password Reset Page & Recovery Flow', () => {
  test('Navigates from /login to /reset-password and sends recovery email with dynamic redirect_to', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let capturedRedirectTo: string | null = null;
    let capturedEmail: string | null = null;
    let recoverCallCount = 0;

    await page.route('**/auth/v1/recover**', async (route) => {
      recoverCallCount += 1;
      const reqUrl = new URL(route.request().url());
      capturedRedirectTo = reqUrl.searchParams.get('redirect_to');
      const postData = route.request().postDataJSON() as { email?: string } | null;
      capturedEmail = postData?.email ?? null;

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({}),
      });
    });

    await page.goto('/login');
    await page.waitForLoadState('domcontentloaded');

    const forgotLink = page.getByTestId('forgot-password-link');
    await expect(forgotLink).toBeVisible({ timeout: 10000 });
    await forgotLink.click();

    await expect(page).toHaveURL(/\/reset-password$/);

    await page.getByTestId('reset-email-input').fill('eldrin@yggdrasil.realm');
    await page.getByTestId('reset-request-submit').click();

    await expect(page.getByText('CHECK YOUR INBOX')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('eldrin@yggdrasil.realm')).toBeVisible();

    expect(recoverCallCount).toBe(1);
    expect(capturedRedirectTo).toBe('http://localhost:5173/reset-password');
    expect(capturedRedirectTo).not.toContain('localhost:3000');
    expect(capturedEmail).toBe('eldrin@yggdrasil.realm');
    expect(pageErrors).toEqual([]);
  });

  test('Expired recovery link hash on /reset-password displays error and cleans URL hash', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(
      '/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    );
    await page.waitForLoadState('domcontentloaded');

    await expect(page).toHaveURL(/\/reset-password$/, { timeout: 10000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('');

    const errorBanner = page.getByTestId('reset-error-message');
    await expect(errorBanner).toBeVisible({ timeout: 5000 });
    await expect(errorBanner).toContainText('süresi dolmuş');
    await expect(page.getByTestId('reset-email-input')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('Recovery link landing on root / auto-redirects to /reset-password update form', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/auth/v1/user', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-recovery-user',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'eldrin@yggdrasil.realm',
          email_confirmed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          user_metadata: { username: 'Eldrin', locale: 'en' },
        }),
      });
    });

    await page.route('**/rest/v1/profiles*', async (route) => {
      const accept = route.request().headers()['accept'] || '';
      const mockProfile = {
        id: 'mock-recovery-user',
        username: 'Eldrin',
        role: 'player',
        locale: 'en',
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
      '/#access_token=mock-rec-token&refresh_token=mock-rec-refresh&expires_in=3600&token_type=bearer&type=recovery'
    );
    await page.waitForLoadState('domcontentloaded');

    await expect(page).toHaveURL('http://localhost:5173/reset-password', { timeout: 10000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    await expect(page.getByTestId('reset-new-password-input')).toBeVisible({ timeout: 5000 });
    expect(pageErrors).toEqual([]);
  });

  test('Validates password mismatch, live strength meter, and updates password via PUT /auth/v1/user', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let putCallCount = 0;
    let updatedPassword: string | null = null;

    await page.route('**/auth/v1/user', async (route) => {
      if (route.request().method() === 'PUT') {
        putCallCount += 1;
        const body = route.request().postDataJSON() as { password?: string } | null;
        updatedPassword = body?.password ?? null;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-recovery-user',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'eldrin@yggdrasil.realm',
          email_confirmed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          user_metadata: { username: 'Eldrin', locale: 'en' },
        }),
      });
    });

    await page.route('**/rest/v1/profiles*', async (route) => {
      const accept = route.request().headers()['accept'] || '';
      const mockProfile = {
        id: 'mock-recovery-user',
        username: 'Eldrin',
        role: 'player',
        locale: 'en',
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
      '/reset-password#access_token=mock-rec-token&refresh_token=mock-rec-refresh&expires_in=3600&token_type=bearer&type=recovery'
    );
    await page.waitForLoadState('domcontentloaded');

    const newPwInput = page.getByTestId('reset-new-password-input');
    const confirmPwInput = page.getByTestId('reset-confirm-password-input');
    await expect(newPwInput).toBeVisible({ timeout: 10000 });

    // Mismatch check: client validation prevents PUT request
    await newPwInput.fill('ArcaneWard2026!');
    await confirmPwInput.fill('DifferentCipher123!');
    await page.getByTestId('reset-update-submit').click();

    await expect(page.getByTestId('reset-error-message')).toContainText('Passwords do not match');
    expect(putCallCount).toBe(0);

    // Matching strong password + live strength meter + successful submit
    await confirmPwInput.fill('ArcaneWard2026!');
    await expect(page.getByTestId('password-strength-label')).toContainText('Arcane Ward');

    await page.getByTestId('reset-update-submit').click();

    await expect(page.getByRole('heading', { name: 'CIPHER REFORGED' })).toBeVisible({
      timeout: 5000,
    });
    await expect(page.getByTestId('arcane-toast').first()).toContainText('updated successfully');

    expect(putCallCount).toBe(1);
    expect(updatedPassword).toBe('ArcaneWard2026!');

    // Navigate into realm cleanly without recovery loop
    await page.getByTestId('reset-enter-realm-btn').click();
    await expect(page).toHaveURL('http://localhost:5173/', { timeout: 10000 });
    expect(pageErrors).toEqual([]);
  });

  test('Verifies Supabase token_hash OTP recovery link via POST /auth/v1/verify and opens password forge', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let verifyCallCount = 0;

    await page.route('**/auth/v1/verify**', async (route) => {
      verifyCallCount += 1;
      const body = route.request().postDataJSON() as { token_hash?: string; type?: string } | null;
      expect(body?.token_hash).toBe('mock-otp-hash-999');
      expect(body?.type).toBe('recovery');

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          access_token: 'mock-verified-access-token',
          refresh_token: 'mock-verified-refresh-token',
          expires_in: 3600,
          token_type: 'bearer',
          user: {
            id: 'mock-otp-user',
            aud: 'authenticated',
            role: 'authenticated',
            email: 'eldrin@yggdrasil.realm',
            email_confirmed_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
            user_metadata: { username: 'Eldrin', locale: 'en' },
          },
        }),
      });
    });

    await page.route('**/rest/v1/profiles*', async (route) => {
      const accept = route.request().headers()['accept'] || '';
      const mockProfile = {
        id: 'mock-otp-user',
        username: 'Eldrin',
        role: 'player',
        locale: 'en',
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

    await page.goto('/reset-password?token_hash=mock-otp-hash-999&type=recovery');
    await page.waitForLoadState('domcontentloaded');

    await expect(page).toHaveURL('http://localhost:5173/reset-password', { timeout: 10000 });
    expect(await page.evaluate(() => window.location.search)).toBe('');
    await expect(page.getByTestId('reset-new-password-input')).toBeVisible({ timeout: 5000 });
    expect(verifyCallCount).toBe(1);
    expect(pageErrors).toEqual([]);
  });
});
