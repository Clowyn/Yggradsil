import { test, expect } from '@playwright/test';

test.describe('Browser Auto-Translate DOM Resilience & Native Turkish Auth', () => {
  test('Signup and Login/Register transitions survive Google Translate DOM <font> wrapping on mobile without NotFoundError', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/auth/v1/signup**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'mock-new-user-1',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'newplayer@example.com',
          confirmation_sent_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          user_metadata: {
            username: 'Valen',
            locale: 'en',
          },
        }),
      });
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/login');
    await page.waitForLoadState('domcontentloaded');

    await page.getByRole('button', { name: /INSCRIBE YOUR NAME/i }).click();
    await expect(page.getByRole('button', { name: /SEAL YOUR OATH/i })).toBeVisible();

    // Simulate iOS Chrome / Google Translate wrapping DOM text nodes inside nested <font> tags
    await page.evaluate(() => {
      const form = document.querySelector('form');
      if (!form) throw new Error('Missing registration form');

      const walker = document.createTreeWalker(form, NodeFilter.SHOW_TEXT);
      const textNodes: Text[] = [];
      let current: Node | null = walker.nextNode();
      while (current) {
        if (current.nodeType === Node.TEXT_NODE && (current.textContent ?? '').trim().length > 0) {
          textNodes.push(current as Text);
        }
        current = walker.nextNode();
      }

      for (const textNode of textNodes) {
        const parent = textNode.parentNode;
        if (!parent) continue;
        const outerFont = document.createElement('font');
        outerFont.style.verticalAlign = 'inherit';
        const innerFont = document.createElement('font');
        innerFont.style.verticalAlign = 'inherit';
        parent.replaceChild(outerFont, textNode);
        outerFont.appendChild(innerFont);
        innerFont.appendChild(textNode);
      }
    });

    await page.getByPlaceholder('Eldrin the Wise').fill('Valen');
    await page.getByPlaceholder('adventurer@yggdrasil.realm').fill('newplayer@example.com');
    await page.getByPlaceholder('••••••••••••').fill('ArcaneCipher123!');

    await page.locator('button[type="submit"]').click();

    await expect(page.getByText(/Hesabınız oluşturuldu!/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/The Arcane Weave Was Disrupted/i)).toHaveCount(0);
    await expect(page.getByText(/The object can not be found here\./i)).toHaveCount(0);

    // Toggle back to Login form
    await page.getByRole('button', { name: /Giriş Ekranına Geç/i }).click();
    await expect(page.getByRole('button', { name: /ENTER THE REALM/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Turkish browser locale (tr-TR) loads native Turkish auth forms with notranslate metadata and allows TR/EN toggle', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      locale: 'tr-TR',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login');
    await page.waitForLoadState('domcontentloaded');

    const docMeta = await page.evaluate(() => ({
      lang: document.documentElement.getAttribute('lang'),
      translate: document.documentElement.getAttribute('translate'),
      notranslateMeta: document
        .querySelector('meta[name="google"]')
        ?.getAttribute('content'),
    }));

    expect(docMeta.lang).toBe('tr');
    expect(docMeta.translate).toBe('no');
    expect(docMeta.notranslateMeta).toBe('notranslate');

    // Native Turkish Login & Register labels render automatically
    await expect(page.getByRole('button', { name: /DİYARA GİRİŞ YAP/i })).toBeVisible();
    await page.getByRole('button', { name: /ADINI YAZDIR \/ KAYIT OL/i }).click();
    await expect(page.getByRole('button', { name: /YEMİNİNİ MÜHÜRLE/i })).toBeVisible();

    // Switch back to English via login-locale-toggle
    await page.getByTestId('login-locale-toggle').click();
    await expect(page.getByRole('button', { name: /SEAL YOUR OATH/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
