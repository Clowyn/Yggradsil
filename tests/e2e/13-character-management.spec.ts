import { test, expect, type Page } from '@playwright/test';

interface MockUserConfig {
  id: string;
  email: string;
  username: string;
  role: 'player' | 'gm' | 'admin';
  locale: 'en' | 'tr';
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
  created_at: string;
  race?: { id: string; key: string; name: string };
  subclass?: { id: string; key: string; name_en: string; name_tr: string };
  profile?: { id: string; username: string; role: string; locale: string; avatar_url: string | null };
  campaign?: { id: string; name: string };
}

const AUTH_STORAGE_KEY = 'sb-cpyiinhfcgeqxubzhacw-auth-token';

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
      locale: userCfg.locale,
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

function parsePostgrestIdFilter(raw: string | null): string[] | null {
  if (!raw) return null;
  if (raw.startsWith('eq.')) {
    return [raw.slice(3)];
  }
  if (raw.startsWith('in.(') && raw.endsWith(')')) {
    const inner = raw.slice(4, -1);
    return inner
      .split(',')
      .map((item) => item.trim().replace(/^"(.*)"$/, '$1'))
      .filter(Boolean);
  }
  return null;
}

async function setupStatefulCharacterBackend(
  page: Page,
  userCfg: MockUserConfig,
  initialCharacters: MockCharacterRow[]
) {
  let charactersState = initialCharacters.map((c) => ({ ...c }));
  const getUrls: string[] = [];
  const patchRequests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const deleteRequests: Array<{ url: string; deletedIds: string[] }> = [];

  await page.route('**/auth/v1/**', async (route) => {
    const session = buildMockSession(userCfg);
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
    const req = route.request();
    const url = req.url();
    const method = req.method();
    const accept = req.headers()['accept'] || '';
    const wantsObject = accept.includes('application/vnd.pgrst.object+json');

    if (url.includes('/rest/v1/profiles')) {
      const profile = {
        id: userCfg.id,
        username: userCfg.username,
        role: userCfg.role,
        locale: userCfg.locale,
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
        name: 'Gölgeler Diyarı',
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
          id: `mem-${userCfg.id}`,
          campaign_id: 'camp-1',
          profile_id: userCfg.id,
          role: userCfg.role,
          joined_at: new Date().toISOString(),
          profile: {
            id: userCfg.id,
            username: userCfg.username,
            role: userCfg.role,
            locale: userCfg.locale,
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
      const parsedUrl = new URL(url);
      const idFilter = parsePostgrestIdFilter(parsedUrl.searchParams.get('id'));
      const profileParam = parsedUrl.searchParams.get('profile_id');
      const profileFilter = profileParam?.startsWith('eq.') ? profileParam.slice(3) : null;

      if (method === 'GET') {
        getUrls.push(url);
        let filtered = [...charactersState];
        if (idFilter) {
          filtered = filtered.filter((c) => idFilter.includes(c.id));
        }
        if (profileFilter) {
          filtered = filtered.filter((c) => c.profile_id === profileFilter);
        } else if (userCfg.role !== 'gm' && userCfg.role !== 'admin') {
          filtered = filtered.filter((c) => c.profile_id === userCfg.id);
        }

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(wantsObject ? filtered[0] ?? null : filtered),
        });
        return;
      }

      if (method === 'PATCH') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        patchRequests.push({ url, body });

        const updated: MockCharacterRow[] = [];
        charactersState = charactersState.map((c) => {
          const matchesId = !idFilter || idFilter.includes(c.id);
          const matchesProfile = !profileFilter || c.profile_id === profileFilter;
          if (matchesId && matchesProfile) {
            const nextChar = {
              ...c,
              ...(typeof body.name === 'string' ? { name: body.name } : {}),
            };
            updated.push(nextChar);
            return nextChar;
          }
          return c;
        });

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(wantsObject ? updated[0] ?? null : updated),
        });
        return;
      }

      if (method === 'DELETE') {
        const deletedIds: string[] = [];
        charactersState = charactersState.filter((c) => {
          const matchesId = !idFilter || idFilter.includes(c.id);
          const matchesProfile = !profileFilter || c.profile_id === profileFilter;
          if (matchesId && matchesProfile) {
            deletedIds.push(c.id);
            return false;
          }
          return true;
        });
        deleteRequests.push({ url, deletedIds });

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([]),
        });
        return;
      }
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(wantsObject ? null : []),
    });
  });

  const session = buildMockSession(userCfg);
  await page.addInitScript(
    ({ authKey, sess }) => {
      window.localStorage.setItem(authKey, JSON.stringify(sess));
    },
    { authKey: AUTH_STORAGE_KEY, sess: session }
  );

  return {
    getUrls,
    patchRequests,
    deleteRequests,
    getRemainingCharacters: () => charactersState,
  };
}

test.describe('Character Management Page (/characters)', () => {
  test('GM can filter own accumulated profiles, rename, switch active hero, and bulk delete non-active characters', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const gmUser: MockUserConfig = {
      id: 'gm-alcyone',
      email: 'alcyone@example.com',
      username: 'Alcyone',
      role: 'gm',
      locale: 'tr',
    };

    const seedChars: MockCharacterRow[] = [
      {
        id: 'char-gm-1',
        profile_id: 'gm-alcyone',
        campaign_id: 'camp-1',
        name: 'GM Test 1',
        level: 2,
        xp_total: 1200,
        xp_available: 300,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        created_at: '2026-01-10T10:00:00.000Z',
        race: { id: 'race-1', key: 'human', name: 'İnsan' },
        subclass: { id: 'sub-1', key: 'knight', name_en: 'Knight', name_tr: 'Şövalye' },
        profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-gm-2',
        profile_id: 'gm-alcyone',
        campaign_id: 'camp-1',
        name: 'GM Test 2',
        level: 3,
        xp_total: 2400,
        xp_available: 500,
        avatar_url: null,
        race_id: 'race-2',
        subclass_id: 'sub-2',
        created_at: '2026-01-11T10:00:00.000Z',
        race: { id: 'race-2', key: 'high_elf', name: 'Yüksek Elf' },
        subclass: { id: 'sub-2', key: 'pyromancer', name_en: 'Pyromancer', name_tr: 'Piromans' },
        profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-gm-main',
        profile_id: 'gm-alcyone',
        campaign_id: 'camp-1',
        name: 'GM Main Hero',
        level: 12,
        xp_total: 18500,
        xp_available: 2500,
        avatar_url: null,
        race_id: 'race-3',
        subclass_id: 'sub-3',
        created_at: '2026-01-15T10:00:00.000Z',
        race: { id: 'race-3', key: 'dragonborn', name: 'Ejderdoğan' },
        subclass: { id: 'sub-3', key: 'archmage', name_en: 'Archmage', name_tr: 'Başbüyücü' },
        profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-player-a',
        profile_id: 'player-a',
        campaign_id: 'camp-1',
        name: 'Player Hero A',
        level: 6,
        xp_total: 6200,
        xp_available: 800,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        created_at: '2026-01-12T10:00:00.000Z',
        race: { id: 'race-1', key: 'human', name: 'İnsan' },
        subclass: { id: 'sub-1', key: 'knight', name_en: 'Knight', name_tr: 'Şövalye' },
        profile: { id: 'player-a', username: 'Kael', role: 'player', locale: 'tr', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-player-b',
        profile_id: 'player-b',
        campaign_id: 'camp-1',
        name: 'Player Hero B',
        level: 5,
        xp_total: 5100,
        xp_available: 400,
        avatar_url: null,
        race_id: 'race-2',
        subclass_id: 'sub-2',
        created_at: '2026-01-13T10:00:00.000Z',
        race: { id: 'race-2', key: 'high_elf', name: 'Yüksek Elf' },
        subclass: { id: 'sub-2', key: 'pyromancer', name_en: 'Pyromancer', name_tr: 'Piromans' },
        profile: { id: 'player-b', username: 'Lyra', role: 'player', locale: 'tr', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
    ];

    const backend = await setupStatefulCharacterBackend(page, gmUser, seedChars);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/characters');
    await page.waitForLoadState('domcontentloaded');

    // Default tab for GM: "Benim Karakterlerim (3)"
    await expect(page.getByTestId('characters-scope-tabs')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('character-card-char-gm-1')).toBeVisible();
    await expect(page.getByTestId('character-card-char-gm-2')).toBeVisible();
    await expect(page.getByTestId('character-card-char-gm-main')).toBeVisible();
    await expect(page.getByTestId('character-card-char-player-a')).toHaveCount(0);
    await expect(page.getByTestId('character-card-char-player-b')).toHaveCount(0);

    // Switch to "Tüm Sefer Karakterleri (5)"
    await page.getByTestId('scope-tab-all').click();
    await expect(page.getByTestId('character-card-char-player-a')).toBeVisible();
    await expect(page.getByTestId('character-card-char-player-b')).toBeVisible();

    // Switch back to "Benim Karakterlerim"
    await page.getByTestId('scope-tab-mine').click();
    await expect(page.getByTestId('character-card-char-player-a')).toHaveCount(0);

    // Search "Test" -> narrows to GM Test 1 & GM Test 2
    const searchInput = page.getByTestId('characters-search-input');
    await searchInput.fill('Test');
    await expect(page.getByTestId('character-card-char-gm-1')).toBeVisible();
    await expect(page.getByTestId('character-card-char-gm-2')).toBeVisible();
    await expect(page.getByTestId('character-card-char-gm-main')).toHaveCount(0);
    await searchInput.fill('');
    await expect(page.getByTestId('character-card-char-gm-main')).toBeVisible();

    // Inline rename GM Main Hero -> Alcyone Prime
    await page.getByTestId('character-rename-char-gm-main').click();
    const renameInput = page.getByTestId('character-rename-input-char-gm-main');
    await expect(renameInput).toBeVisible();
    await renameInput.fill('Alcyone Prime');
    await page.getByTestId('character-rename-save-char-gm-main').click();

    await expect(page.getByTestId('character-card-char-gm-main')).toContainText('Alcyone Prime');
    expect(backend.patchRequests.length).toBeGreaterThanOrEqual(1);
    expect(backend.patchRequests[0].body.name).toBe('Alcyone Prime');

    // Header character selector should reflect the renamed hero immediately
    const headerSelector = page.getByTestId('header-character-selector');
    await expect(headerSelector).toBeVisible();
    const headerOptionsAfterRename = await headerSelector.locator('option').allTextContents();
    expect(headerOptionsAfterRename.some((opt) => opt.includes('Alcyone Prime'))).toBe(true);

    // Activate Alcyone Prime
    await page.getByTestId('character-activate-char-gm-main').click();
    await expect(page.getByTestId('character-activate-char-gm-main')).toBeDisabled();

    // Click "Aktif Hariç Seç" -> selects GM Test 1 & GM Test 2
    await page.getByTestId('characters-select-non-active-btn').click();
    const bulkBar = page.getByTestId('characters-bulk-bar');
    await expect(bulkBar).toBeVisible();
    await expect(bulkBar).toContainText('2');

    // Open bulk delete confirmation modal
    await page.getByTestId('characters-bulk-delete-btn').click();
    const modal = page.getByTestId('confirm-delete-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('GM Test 1');
    await expect(modal).toContainText('GM Test 2');

    // Confirm bulk delete
    await page.getByTestId('confirm-delete-characters-btn').click();
    await expect(modal).toHaveCount(0);

    // Verify DELETE request removed GM Test 1 & GM Test 2
    expect(backend.deleteRequests.length).toBe(1);
    expect(backend.deleteRequests[0].deletedIds.sort()).toEqual(['char-gm-1', 'char-gm-2']);

    await expect(page.getByTestId('character-card-char-gm-1')).toHaveCount(0);
    await expect(page.getByTestId('character-card-char-gm-2')).toHaveCount(0);
    await expect(page.getByTestId('character-card-char-gm-main')).toBeVisible();

    // Header selector no longer lists deleted GM test heroes, still lists Alcyone Prime + players' heroes
    const headerOptionsAfterDelete = await headerSelector.locator('option').allTextContents();
    expect(headerOptionsAfterDelete.join(' ')).not.toContain('GM Test 1');
    expect(headerOptionsAfterDelete.join(' ')).not.toContain('GM Test 2');
    expect(headerOptionsAfterDelete.join(' ')).toContain('Alcyone Prime');

    expect(pageErrors).toEqual([]);
  });

  test('Player sees only own characters (strict isolation), can switch active hero and delete own character on mobile', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const playerAria: MockUserConfig = {
      id: 'player-aria',
      email: 'aria@example.com',
      username: 'Aria',
      role: 'player',
      locale: 'en',
    };

    const seedChars: MockCharacterRow[] = [
      {
        id: 'char-aria-1',
        profile_id: 'player-aria',
        campaign_id: 'camp-1',
        name: 'Aria Blade',
        level: 4,
        xp_total: 3200,
        xp_available: 600,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        created_at: '2026-01-10T10:00:00.000Z',
        race: { id: 'race-1', key: 'human', name: 'Human' },
        subclass: { id: 'sub-1', key: 'blade', name_en: 'Bladedancer', name_tr: 'Kılıç Dansçısı' },
        profile: { id: 'player-aria', username: 'Aria', role: 'player', locale: 'en', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-aria-2',
        profile_id: 'player-aria',
        campaign_id: 'camp-1',
        name: 'Aria Mage',
        level: 7,
        xp_total: 7400,
        xp_available: 1100,
        avatar_url: null,
        race_id: 'race-2',
        subclass_id: 'sub-2',
        created_at: '2026-01-14T10:00:00.000Z',
        race: { id: 'race-2', key: 'high_elf', name: 'High Elf' },
        subclass: { id: 'sub-2', key: 'arcanist', name_en: 'Arcanist', name_tr: 'Arkanist' },
        profile: { id: 'player-aria', username: 'Aria', role: 'player', locale: 'en', avatar_url: null },
        campaign: { id: 'camp-1', name: 'Gölgeler Diyarı' },
      },
      {
        id: 'char-foreign-jhn',
        profile_id: 'gm-alcyone',
        campaign_id: 'camp-1',
        name: 'jhn',
        level: 151,
        xp_total: 150000,
        xp_available: 10000,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        created_at: '2026-01-01T10:00:00.000Z',
        profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr', avatar_url: null },
      },
      {
        id: 'char-foreign-zokty',
        profile_id: 'gm-alcyone',
        campaign_id: 'camp-1',
        name: 'zokty',
        level: 101,
        xp_total: 100000,
        xp_available: 5000,
        avatar_url: null,
        race_id: 'race-1',
        subclass_id: 'sub-1',
        created_at: '2026-01-02T10:00:00.000Z',
        profile: { id: 'gm-alcyone', username: 'Alcyone', role: 'gm', locale: 'tr', avatar_url: null },
      },
    ];

    const backend = await setupStatefulCharacterBackend(page, playerAria, seedChars);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/characters');
    await page.waitForLoadState('domcontentloaded');

    // Only own characters visible; GM scope tabs hidden; foreign characters absent
    await expect(page.getByTestId('character-card-char-aria-1')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('character-card-char-aria-2')).toBeVisible();
    await expect(page.getByTestId('characters-scope-tabs')).toHaveCount(0);
    await expect(page.getByText('jhn')).toHaveCount(0);
    await expect(page.getByText('zokty')).toHaveCount(0);

    // Every GET /rest/v1/characters query must strictly scope to player-aria
    expect(backend.getUrls.length).toBeGreaterThan(0);
    for (const reqUrl of backend.getUrls) {
      expect(reqUrl).toContain(`profile_id=eq.${playerAria.id}`);
    }

    // Activate Aria Mage & verify scoped localStorage key
    await page.getByTestId('character-activate-char-aria-2').click();
    const activeStored = await page.evaluate(
      (uid) => window.localStorage.getItem(`dnd_active_character_id_${uid}`),
      playerAria.id
    );
    expect(activeStored).toBe('char-aria-2');

    // Single delete Aria Blade
    await page.getByTestId('character-delete-char-aria-1').click();
    const modal = page.getByTestId('confirm-delete-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Aria Blade');

    await page.getByTestId('confirm-delete-characters-btn').click();
    await expect(modal).toHaveCount(0);

    // DELETE request must include profile_id=eq.player-aria safety guard
    expect(backend.deleteRequests.length).toBe(1);
    expect(backend.deleteRequests[0].url).toContain(`profile_id=eq.${playerAria.id}`);
    expect(backend.deleteRequests[0].deletedIds).toEqual(['char-aria-1']);

    await expect(page.getByTestId('character-card-char-aria-1')).toHaveCount(0);
    await expect(page.getByTestId('character-card-char-aria-2')).toBeVisible();
    await expect(page.getByTestId('character-activate-char-aria-2')).toBeDisabled();

    expect(pageErrors).toEqual([]);
  });
});
