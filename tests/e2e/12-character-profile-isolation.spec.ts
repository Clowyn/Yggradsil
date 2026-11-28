import { test, expect, type Page } from '@playwright/test';

interface MockUserConfig {
  id: string;
  email: string;
  username: string;
  role: 'player' | 'gm' | 'admin';
  locale?: 'en' | 'tr';
}

interface MockCharacterRow {
  id: string;
  profile_id: string;
  campaign_id: string;
  name: string;
  level: number;
  xp_total: number;
  xp_available: number;
  avatar_url: string | null;
  race_id: string;
  subclass_id: string;
  race?: { id: string; key: string; name: string; tier?: { id: string; key: string; name_en: string; name_tr: string; sort_order: number } };
  subclass?: {
    id: string;
    key: string;
    name_en: string;
    name_tr: string;
    category?: { id: string; key: string; name_en: string; name_tr: string; sort_order: number };
  };
  profile?: { id: string; username: string; role: string; locale: string };
}

const AUTH_STORAGE_KEY = 'sb-cpyiinhfcgeqxubzhacw-auth-token';

const FOREIGN_CHARACTERS: MockCharacterRow[] = [
  {
    id: 'char-jhn',
    profile_id: 'gm-alcyone',
    campaign_id: 'camp-1',
    name: 'jhn',
    level: 151,
    xp_total: 150000,
    xp_available: 12000,
    avatar_url: null,
    race_id: 'race-1',
    subclass_id: 'sub-1',
    race: { id: 'race-1', key: 'high_elf', name: 'High Elf' },
    subclass: {
      id: 'sub-1',
      key: 'psychomage',
      name_en: 'Psychomage',
      name_tr: 'Psikomag',
      category: { id: 'cat-1', key: 'mage', name_en: 'Mage', name_tr: 'Büyücü', sort_order: 1 },
    },
    profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr' },
  },
  {
    id: 'char-zokty',
    profile_id: 'gm-alcyone',
    campaign_id: 'camp-1',
    name: 'zokty',
    level: 101,
    xp_total: 100000,
    xp_available: 5000,
    avatar_url: null,
    race_id: 'race-1',
    subclass_id: 'sub-1',
    profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr' },
  },
  {
    id: 'char-adana',
    profile_id: 'gm-alcyone',
    campaign_id: 'camp-1',
    name: 'adana kebap',
    level: 10001,
    xp_total: 999999,
    xp_available: 999999,
    avatar_url: null,
    race_id: 'race-1',
    subclass_id: 'sub-1',
    profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr' },
  },
];

function buildMockSession(userCfg: MockUserConfig) {
  const mockUser = {
    id: userCfg.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: userCfg.email,
    email_confirmed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    user_metadata: {
      username: userCfg.username,
      locale: userCfg.locale ?? 'en',
    },
  };

  return {
    access_token: `mock-jwt-${userCfg.id}`,
    refresh_token: `mock-refresh-${userCfg.id}`,
    expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
    token_type: 'bearer',
    user: mockUser,
  };
}

async function setupIsolationMockBackend(
  page: Page,
  initialUser: MockUserConfig,
  allCharacters: MockCharacterRow[],
  options: {
    simulateLeakyBackendForCharacters?: boolean;
    preSeedLegacyCharId?: string;
    clearAuthOnLogout?: boolean;
  } = {}
) {
  let currentUser = initialUser;
  const characterRequestUrls: string[] = [];

  await page.route('**/auth/v1/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/logout')) {
      await route.fulfill({
        status: 204,
        contentType: 'application/json',
        body: '',
      });
      return;
    }

    const session = buildMockSession(currentUser);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: session.user,
        session,
      }),
    });
  });

  await page.route('**/rest/v1/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    const accept = route.request().headers()['accept'] || '';
    const wantsObject = accept.includes('application/vnd.pgrst.object+json');

    if (url.includes('/rest/v1/profiles')) {
      const profile = {
        id: currentUser.id,
        username: currentUser.username,
        role: currentUser.role,
        locale: currentUser.locale ?? 'en',
        avatar_url: null,
        created_at: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsObject ? profile : [profile]),
      });
      return;
    }

    if (url.includes('/rest/v1/campaigns')) {
      const camp = {
        id: 'camp-1',
        name: 'The Realm of Shadows',
        gm_id: 'gm-alcyone',
        settings: { fog_radius: 80 },
        created_at: new Date().toISOString(),
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsObject ? camp : [camp]),
      });
      return;
    }

    if (url.includes('/rest/v1/campaign_members')) {
      const parsedUrl = new URL(url);
      const profileFilter = parsedUrl.searchParams.get('profile_id');
      const roleFilter = parsedUrl.searchParams.get('role');

      let members = [
        {
          id: `mem-${currentUser.id}`,
          campaign_id: 'camp-1',
          profile_id: currentUser.id,
          role: currentUser.role,
          joined_at: new Date().toISOString(),
          profile: {
            id: currentUser.id,
            username: currentUser.username,
            role: currentUser.role,
            locale: currentUser.locale ?? 'en',
            avatar_url: null,
            created_at: new Date().toISOString(),
          },
        },
        {
          id: 'mem-gm-alcyone',
          campaign_id: 'camp-1',
          profile_id: 'gm-alcyone',
          role: 'gm',
          joined_at: new Date().toISOString(),
          profile: {
            id: 'gm-alcyone',
            username: 'Alcyone',
            role: 'gm',
            locale: 'tr',
            avatar_url: null,
            created_at: new Date().toISOString(),
          },
        },
      ];
      if (profileFilter?.startsWith('eq.')) {
        const targetProfile = profileFilter.slice(3);
        members = members.filter((m) => m.profile_id === targetProfile);
      }
      if (roleFilter?.startsWith('eq.')) {
        const targetRole = roleFilter.slice(3);
        members = members.filter((m) => m.role === targetRole);
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsObject ? members[0] ?? null : members),
      });
      return;
    }

    if (url.includes('/rest/v1/characters')) {
      if (method === 'GET') {
        characterRequestUrls.push(url);
      }

      if (options.simulateLeakyBackendForCharacters) {
        // Deliberately return ALL characters (including foreign rows) to test frontend defensive isolation
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(wantsObject ? allCharacters[0] ?? null : allCharacters),
        });
        return;
      }

      const parsedUrl = new URL(url);
      const idFilter = parsedUrl.searchParams.get('id');
      const profileFilter = parsedUrl.searchParams.get('profile_id');

      let filtered = [...allCharacters];
      if (idFilter?.startsWith('eq.')) {
        const targetId = idFilter.slice(3);
        filtered = filtered.filter((c) => c.id === targetId);
      }
      if (profileFilter?.startsWith('eq.')) {
        const targetProfile = profileFilter.slice(3);
        filtered = filtered.filter((c) => c.profile_id === targetProfile);
      } else if (currentUser.role !== 'gm' && currentUser.role !== 'admin') {
        filtered = filtered.filter((c) => c.profile_id === currentUser.id);
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsObject ? filtered[0] ?? null : filtered),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(wantsObject ? null : []),
    });
  });

  const initialSession = buildMockSession(initialUser);
  await page.addInitScript(
    ({ authKey, session, preSeedLegacyCharId }) => {
      if (!window.sessionStorage.getItem('__e2e_isolation_seeded__')) {
        window.sessionStorage.setItem('__e2e_isolation_seeded__', '1');
        window.localStorage.setItem(authKey, JSON.stringify(session));
        if (preSeedLegacyCharId) {
          window.localStorage.setItem('dnd_active_character_id', preSeedLegacyCharId);
        }
      }
    },
    {
      authKey: AUTH_STORAGE_KEY,
      session: initialSession,
      preSeedLegacyCharId: options.preSeedLegacyCharId ?? null,
    }
  );

  return {
    characterRequestUrls,
    switchUser: async (nextUser: MockUserConfig) => {
      currentUser = nextUser;
      const nextSession = buildMockSession(nextUser);
      await page.evaluate(
        ({ authKey, session }) => {
          window.localStorage.setItem(authKey, JSON.stringify(session));
        },
        { authKey: AUTH_STORAGE_KEY, session: nextSession }
      );
    },
  };
}

test.describe('Per-Account Character & Profile Isolation', () => {
  test('Mobile player with 0 characters never sees foreign profiles even with stale localStorage or leaky API rows', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const playerMaximus: MockUserConfig = {
      id: 'player-maximus',
      email: 'maximus@example.com',
      username: 'Maximus',
      role: 'player',
      locale: 'tr',
    };

    const { characterRequestUrls } = await setupIsolationMockBackend(page, playerMaximus, FOREIGN_CHARACTERS, {
      simulateLeakyBackendForCharacters: true,
      preSeedLegacyCharId: 'char-jhn',
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Wait for Dashboard to load for Maximus
    await expect(page.getByText(/SEFER KONSOLU/i)).toBeVisible({ timeout: 10000 });

    // 1. Frontend must scope /rest/v1/characters queries with profile_id=eq.player-maximus
    expect(characterRequestUrls.length).toBeGreaterThan(0);
    for (const reqUrl of characterRequestUrls) {
      expect(reqUrl).toContain(`profile_id=eq.${playerMaximus.id}`);
    }

    // 2. Header character selector must NOT render (prevents Opera Mobile / Android picker showing foreign char #0)
    await expect(page.getByTestId('header-character-selector')).toHaveCount(0);

    // 3. No foreign character names or hardcoded Valen fallback on Dashboard
    for (const forbidden of ['jhn', 'zokty', 'adana kebap', 'Valen Shadowflame']) {
      await expect(page.getByText(forbidden)).toHaveCount(0);
    }

    // 4. Legacy global key must be wiped from localStorage
    const legacyKeyVal = await page.evaluate(() => window.localStorage.getItem('dnd_active_character_id'));
    expect(legacyKeyVal).toBeNull();

    // 5. Navigating to /character opens Character Creation wizard directly (no foreign sheet)
    await page.goto('/character');
    await expect(page.getByRole('heading', { name: 'Irk Katmanı Seç' })).toBeVisible({ timeout: 10000 });
    for (const forbidden of ['jhn', 'zokty', 'adana kebap']) {
      await expect(page.getByText(forbidden)).toHaveCount(0);
    }

    // 6. Navigating to /spells does not show foreign character name 'jhn'
    await page.goto('/spells');
    await expect(page.getByText('BÜYÜ KİTABI')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('jhn')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('Player with 2 own characters sees only their own characters in header selector and uses user-scoped storage', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const playerDante: MockUserConfig = {
      id: 'player-dante',
      email: 'dante@example.com',
      username: 'Dante',
      role: 'player',
      locale: 'en',
    };

    const danteChars: MockCharacterRow[] = [
      {
        id: 'char-dante-1',
        profile_id: 'player-dante',
        campaign_id: 'camp-1',
        name: 'Dante Blade',
        level: 4,
        xp_total: 3500,
        xp_available: 500,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        profile: { id: 'player-dante', username: 'Dante', role: 'player', locale: 'en' },
      },
      {
        id: 'char-dante-2',
        profile_id: 'player-dante',
        campaign_id: 'camp-1',
        name: 'Dante Arcanist',
        level: 7,
        xp_total: 6500,
        xp_available: 1200,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        profile: { id: 'player-dante', username: 'Dante', role: 'player', locale: 'en' },
      },
    ];

    await setupIsolationMockBackend(page, playerDante, [...FOREIGN_CHARACTERS, ...danteChars]);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const selector = page.getByTestId('header-character-selector');
    await expect(selector).toBeVisible({ timeout: 10000 });

    const optionTexts = await selector.locator('option').allTextContents();
    expect(optionTexts).toEqual(['Dante Blade (Lv.4)', 'Dante Arcanist (Lv.7)']);
    expect(optionTexts.join(' ')).not.toContain('jhn');
    expect(optionTexts.join(' ')).not.toContain('zokty');

    await selector.selectOption('char-dante-2');

    const storageSnapshot = await page.evaluate((uid) => ({
      scoped: window.localStorage.getItem(`dnd_active_character_id_${uid}`),
      legacy: window.localStorage.getItem('dnd_active_character_id'),
    }), playerDante.id);

    expect(storageSnapshot.scoped).toBe('char-dante-2');
    expect(storageSnapshot.legacy).toBeNull();
    expect(pageErrors).toEqual([]);
  });

  test('Switching accounts on the same browser never leaks Player A character to Player B', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const playerA: MockUserConfig = {
      id: 'player-a',
      email: 'playera@example.com',
      username: 'PlayerA',
      role: 'player',
      locale: 'en',
    };
    const playerB: MockUserConfig = {
      id: 'player-b',
      email: 'playerb@example.com',
      username: 'PlayerB',
      role: 'player',
      locale: 'en',
    };

    const chars: MockCharacterRow[] = [
      ...FOREIGN_CHARACTERS,
      {
        id: 'char-aria',
        profile_id: 'player-a',
        campaign_id: 'camp-1',
        name: 'Aria Dawn',
        level: 5,
        xp_total: 4200,
        xp_available: 600,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        profile: { id: 'player-a', username: 'PlayerA', role: 'player', locale: 'en' },
      },
      {
        id: 'char-borin',
        profile_id: 'player-b',
        campaign_id: 'camp-1',
        name: 'Borin Ironshield',
        level: 3,
        xp_total: 2200,
        xp_available: 400,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        profile: { id: 'player-b', username: 'PlayerB', role: 'player', locale: 'en' },
      },
    ];

    const backend = await setupIsolationMockBackend(page, playerA, chars);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByText('Aria Dawn', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Borin Ironshield')).toHaveCount(0);

    // Sign out via Header DEPART button, then sign in as Player B in same browser
    await page.getByRole('button', { name: /depart/i }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });

    await backend.switchUser(playerB);
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByText('Borin Ironshield', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Aria Dawn')).toHaveCount(0);
    await expect(page.getByText('jhn')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('GM account continues to see all campaign characters in header selector', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const gmUser: MockUserConfig = {
      id: 'gm-alcyone',
      email: 'alcyone@example.com',
      username: 'Alcyone',
      role: 'gm',
      locale: 'en',
    };

    const { characterRequestUrls } = await setupIsolationMockBackend(page, gmUser, FOREIGN_CHARACTERS);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    const selector = page.getByTestId('header-character-selector');
    await expect(selector).toBeVisible({ timeout: 10000 });

    const optionTexts = await selector.locator('option').allTextContents();
    expect(optionTexts).toEqual(['jhn (Lv.151)', 'zokty (Lv.101)', 'adana kebap (Lv.10001)']);

    expect(characterRequestUrls.length).toBeGreaterThan(0);
    for (const reqUrl of characterRequestUrls) {
      expect(reqUrl).not.toContain('profile_id=eq.');
    }

    expect(pageErrors).toEqual([]);
  });
});
