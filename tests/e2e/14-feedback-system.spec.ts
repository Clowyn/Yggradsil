import { test, expect, type Page } from '@playwright/test';

interface MockUserConfig {
  id: string;
  email: string;
  username: string;
  role: 'player' | 'gm' | 'admin';
  locale: 'en' | 'tr';
}

interface MockFeedbackRow {
  id: string;
  profile_id: string;
  campaign_id: string | null;
  category: 'bug' | 'suggestion' | 'general';
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_review' | 'planned' | 'resolved' | 'closed';
  title: string;
  description: string;
  page_path: string | null;
  platform: string | null;
  admin_response: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
  profile?: {
    id: string;
    username: string;
    role: string;
    avatar_url: string | null;
  };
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

async function setupFeedbackMockBackend(
  page: Page,
  userCfg: MockUserConfig,
  initialReports: MockFeedbackRow[] = []
) {
  let reportsState = initialReports.map((r) => ({ ...r }));
  const getUrls: string[] = [];
  const postRequests: Array<{ url: string; body: Record<string, unknown> }> = [];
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

    if (url.includes('/rest/v1/feedback_reports')) {
      const parsedUrl = new URL(url);
      const idParam = parsedUrl.searchParams.get('id');
      const idFilter = idParam?.startsWith('eq.') ? idParam.slice(3) : null;
      const profileParam = parsedUrl.searchParams.get('profile_id');
      const profileFilter = profileParam?.startsWith('eq.') ? profileParam.slice(3) : null;

      if (method === 'GET') {
        getUrls.push(url);
        let filtered = [...reportsState];
        if (idFilter) {
          filtered = filtered.filter((r) => r.id === idFilter);
        }
        if (profileFilter) {
          filtered = filtered.filter((r) => r.profile_id === profileFilter);
        } else if (userCfg.role !== 'gm' && userCfg.role !== 'admin') {
          filtered = filtered.filter((r) => r.profile_id === userCfg.id);
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(wantsObject ? filtered[0] ?? null : filtered),
        });
        return;
      }

      if (method === 'POST') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        postRequests.push({ url, body });
        const nowIso = new Date().toISOString();
        const created: MockFeedbackRow = {
          id: `fb-${reportsState.length + 100}`,
          profile_id: String(body.profile_id ?? userCfg.id),
          campaign_id: (body.campaign_id as string | null) ?? 'camp-1',
          category: (body.category as MockFeedbackRow['category']) ?? 'bug',
          severity: (body.severity as MockFeedbackRow['severity']) ?? 'medium',
          status: 'open',
          title: String(body.title ?? ''),
          description: String(body.description ?? ''),
          page_path: (body.page_path as string | null) ?? '/',
          platform: (body.platform as string | null) ?? 'Desktop',
          admin_response: null,
          resolved_by: null,
          created_at: nowIso,
          updated_at: nowIso,
          profile: {
            id: userCfg.id,
            username: userCfg.username,
            role: userCfg.role,
            avatar_url: null,
          },
        };
        reportsState = [created, ...reportsState];
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify(wantsObject ? created : [created]),
        });
        return;
      }

      if (method === 'PATCH') {
        const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
        patchRequests.push({ url, body });
        const updated: MockFeedbackRow[] = [];
        reportsState = reportsState.map((r) => {
          const matchesId = !idFilter || r.id === idFilter;
          const matchesProfile = !profileFilter || r.profile_id === profileFilter;
          if (matchesId && matchesProfile) {
            const nextRow: MockFeedbackRow = {
              ...r,
              ...(body.status !== undefined
                ? { status: body.status as MockFeedbackRow['status'] }
                : {}),
              ...(body.admin_response !== undefined
                ? { admin_response: body.admin_response as string | null }
                : {}),
              ...(body.resolved_by !== undefined
                ? { resolved_by: body.resolved_by as string | null }
                : {}),
              updated_at: new Date().toISOString(),
            };
            updated.push(nextRow);
            return nextRow;
          }
          return r;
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
        reportsState = reportsState.filter((r) => {
          const matchesId = !idFilter || r.id === idFilter;
          const matchesProfile = !profileFilter || r.profile_id === profileFilter;
          if (matchesId && matchesProfile) {
            deletedIds.push(r.id);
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
    postRequests,
    patchRequests,
    deleteRequests,
  };
}

test.describe('Player & GM Feedback System', () => {
  test('Main screen exposes Feedback on Desktop (1440×900), Tablet (820×1180), and Mobile (390×844), and quick modal submits bug reports', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const playerUser: MockUserConfig = {
      id: 'player-kael',
      email: 'kael@example.com',
      username: 'Kael',
      role: 'player',
      locale: 'tr',
    };

    const backend = await setupFeedbackMockBackend(page, playerUser);

    // 1. Desktop (1440×900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('dashboard-feedback-btn')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('dashboard-feedback-banner')).toBeVisible();
    await expect(page.getByTestId('header-feedback-btn')).toBeVisible();
    await expect(
      page.getByTestId('desktop-floating-dock').locator('a[href="/feedback"]')
    ).toBeVisible();

    // 2. Tablet (820×1180)
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.getByTestId('dashboard-feedback-btn')).toBeVisible();
    await expect(page.getByTestId('dashboard-feedback-banner')).toBeVisible();
    await expect(page.getByTestId('header-feedback-btn')).toBeVisible();

    // 3. Mobile (390×844)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('dashboard-feedback-btn')).toBeVisible();
    await expect(page.getByTestId('dashboard-feedback-banner')).toBeVisible();
    await expect(
      page.getByTestId('mobile-bottom-nav').locator('a[href="/feedback"]')
    ).toBeVisible();

    // 4. Open Quick Feedback Modal on Mobile & submit a high-severity bug
    await page.getByTestId('dashboard-feedback-btn').click();
    const modal = page.getByTestId('quick-feedback-modal');
    await expect(modal).toBeVisible();

    await page.getByTestId('quick-feedback-sev-high').click();
    await page.getByTestId('quick-feedback-title').fill('Mobilde harita yakınlaştırma hatası');
    await page
      .getByTestId('quick-feedback-description')
      .fill('Harita ekranında iki parmakla yakınlaştırınca piyon konumu kayıyor.');
    await page.getByTestId('quick-feedback-submit-btn').click();

    await expect(modal).toHaveCount(0);
    expect(backend.postRequests.length).toBe(1);
    const payload = backend.postRequests[0].body;
    expect(payload.category).toBe('bug');
    expect(payload.severity).toBe('high');
    expect(payload.page_path).toBe('/');
    expect(String(payload.platform)).toContain('Mobile');

    expect(pageErrors).toEqual([]);
  });

  test('Player /feedback page enforces strict isolation, creates a suggestion, and deletes own open report', async ({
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

    const seedReports: MockFeedbackRow[] = [
      {
        id: 'fb-aria-1',
        profile_id: 'player-aria',
        campaign_id: 'camp-1',
        category: 'bug',
        severity: 'low',
        status: 'open',
        title: 'Aria Own Bug Report',
        description: 'Minor spacing issue on folio card.',
        page_path: '/character',
        platform: 'Desktop (1440×900 • Windows)',
        admin_response: null,
        resolved_by: null,
        created_at: '2026-12-10T10:00:00.000Z',
        updated_at: '2026-12-10T10:00:00.000Z',
        profile: { id: 'player-aria', username: 'Aria', role: 'player', avatar_url: null },
      },
      {
        id: 'fb-foreign-1',
        profile_id: 'player-other',
        campaign_id: 'camp-1',
        category: 'bug',
        severity: 'critical',
        status: 'open',
        title: 'Secret Foreign Bug Report',
        description: 'This belongs to another player and must remain hidden.',
        page_path: '/map',
        platform: 'Mobile (390×844 • Android)',
        admin_response: null,
        resolved_by: null,
        created_at: '2026-12-11T10:00:00.000Z',
        updated_at: '2026-12-11T10:00:00.000Z',
        profile: { id: 'player-other', username: 'OtherPlayer', role: 'player', avatar_url: null },
      },
    ];

    const backend = await setupFeedbackMockBackend(page, playerAria, seedReports);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/feedback');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.getByTestId('feedback-item-fb-aria-1')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('feedback-item-fb-foreign-1')).toHaveCount(0);
    await expect(page.getByText('Secret Foreign Bug Report')).toHaveCount(0);
    await expect(page.getByTestId('feedback-scope-tabs')).toHaveCount(0);

    // Every GET /rest/v1/feedback_reports URL must strictly filter by player-aria
    expect(backend.getUrls.length).toBeGreaterThan(0);
    for (const url of backend.getUrls) {
      expect(url).toContain(`profile_id=eq.${playerAria.id}`);
    }

    // Create a new suggestion
    await page.getByTestId('feedback-cat-suggestion').click();
    await page.getByTestId('feedback-title-input').fill('Add quick dice presets');
    await page
      .getByTestId('feedback-description-input')
      .fill('Allow saving favorite attack macros right next to the dice roller.');
    await page.getByTestId('feedback-submit-btn').click();

    await expect(page.getByText('Add quick dice presets')).toBeVisible();
    expect(backend.postRequests.length).toBe(1);
    expect(backend.postRequests[0].body.category).toBe('suggestion');

    // Delete own open report
    await page.getByTestId('feedback-delete-fb-aria-1').click();
    await page.getByTestId('feedback-delete-confirm-fb-aria-1').click();

    await expect(page.getByTestId('feedback-item-fb-aria-1')).toHaveCount(0);
    expect(backend.deleteRequests.length).toBe(1);
    expect(backend.deleteRequests[0].url).toContain(`profile_id=eq.${playerAria.id}`);
    expect(backend.deleteRequests[0].deletedIds).toEqual(['fb-aria-1']);

    expect(pageErrors).toEqual([]);
  });

  test('GM / Admin can review all player reports, filter by category, update status, and reply on /feedback', async ({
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

    const seedReports: MockFeedbackRow[] = [
      {
        id: 'fb-p1-bug',
        profile_id: 'player-kael',
        campaign_id: 'camp-1',
        category: 'bug',
        severity: 'high',
        status: 'open',
        title: 'Savaş arenasında büyü hasarı görünmüyor',
        description: 'Ateş topu atıldığında hasar logu eksik çıkıyor.',
        page_path: '/arena',
        platform: 'Desktop (1440×900 • Windows)',
        admin_response: null,
        resolved_by: null,
        created_at: '2026-12-11T12:00:00.000Z',
        updated_at: '2026-12-11T12:00:00.000Z',
        profile: { id: 'player-kael', username: 'Kael', role: 'player', avatar_url: null },
      },
      {
        id: 'fb-p2-idea',
        profile_id: 'player-lyra',
        campaign_id: 'camp-1',
        category: 'suggestion',
        severity: 'medium',
        status: 'open',
        title: 'Envantere kategori sekmesi eklensin',
        description: 'İksirler ve silahlar ayrı sekmelerde filtrelenebilir.',
        page_path: '/inventory',
        platform: 'Mobile (390×844 • Android)',
        admin_response: null,
        resolved_by: null,
        created_at: '2026-12-10T15:00:00.000Z',
        updated_at: '2026-12-10T15:00:00.000Z',
        profile: { id: 'player-lyra', username: 'Lyra', role: 'player', avatar_url: null },
      },
    ];

    const backend = await setupFeedbackMockBackend(page, gmUser, seedReports);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/feedback');
    await page.waitForLoadState('domcontentloaded');

    // GM sees scope tabs and both player reports
    await expect(page.getByTestId('feedback-scope-tabs')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('feedback-item-fb-p1-bug')).toBeVisible();
    await expect(page.getByTestId('feedback-item-fb-p2-idea')).toBeVisible();

    // Filter by Bug
    await page.getByTestId('feedback-filter-cat-bug').click();
    await expect(page.getByTestId('feedback-item-fb-p1-bug')).toBeVisible();
    await expect(page.getByTestId('feedback-item-fb-p2-idea')).toHaveCount(0);

    // Update status to resolved
    await page.getByTestId('feedback-status-select-fb-p1-bug').selectOption('resolved');
    expect(backend.patchRequests.some((p) => p.body.status === 'resolved')).toBe(true);

    // Reply to report
    await page.getByTestId('feedback-reply-toggle-fb-p1-bug').click();
    await page
      .getByTestId('feedback-reply-input-fb-p1-bug')
      .fill('Sonraki yama ile hasar günlüğü düzeltildi.');
    await page.getByTestId('feedback-reply-save-fb-p1-bug').click();

    await expect(page.getByTestId('feedback-item-fb-p1-bug')).toContainText(
      'Sonraki yama ile hasar günlüğü düzeltildi.'
    );
    expect(
      backend.patchRequests.some(
        (p) => p.body.admin_response === 'Sonraki yama ile hasar günlüğü düzeltildi.'
      )
    ).toBe(true);

    expect(pageErrors).toEqual([]);
  });
});
