import { expect, test, type Page } from '@playwright/test';
import { buildCrmThemeTokens, type CrmThemePalette } from '../../src/lib/ui/crmTheme';

const projectId = process.env.PLAYWRIGHT_FIREBASE_PROJECT_ID || 'demo-huddleway-crm';
if (!/^demo-[a-z0-9-]+$/.test(projectId)) throw new Error('Browser fixtures require a demo Firebase project.');
const authBaseUrl = `http://127.0.0.1:${process.env.PLAYWRIGHT_AUTH_EMULATOR_PORT ?? '9099'}`;
const firestoreBaseUrl = `http://127.0.0.1:${process.env.PLAYWRIGHT_FIRESTORE_EMULATOR_PORT ?? '8181'}`;
const password = 'FixturePass123!';
const crmTabs = [
  'Dashboard',
  'Live Scores',
  'Teams',
  'Seasons',
  'Roster',
  'Events',
  'Registration',
  'Financials',
  'Messages',
  'Documents',
  'Staff',
  'My App',
  'Settings',
];

test.beforeEach(async ({ context, baseURL }) => {
  if (process.env.PLAYWRIGHT_ISOLATED_ADMIN !== '1') return;
  const localPorts = [new URL(baseURL ?? 'http://127.0.0.1:4347').port, new URL(authBaseUrl).port, new URL(firestoreBaseUrl).port, '28182'];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!['http:', 'https:'].includes(url.protocol)) return route.continue();
    if (url.hostname !== '127.0.0.1' || !localPorts.includes(url.port)) {
      throw new Error(`Isolated admin browser attempted an external request: ${url.origin}${url.pathname}`);
    }
    // Specific backend fixtures registered on the page take precedence.
    if (url.port === '28182') {
      return route.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ error: `Missing browser fixture: ${url.pathname}` }) });
    }
    await route.continue();
  });
});

type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { mapValue: { fields: Record<string, FirestoreValue> } };

async function writeDocument(
  collection: string,
  id: string,
  fields: Record<string, FirestoreValue>,
) {
  const response = await fetch(
    `${firestoreBaseUrl}/v1/projects/${projectId}/databases/(default)/documents/${collection}/${id}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    },
  );
  if (!response.ok) {
    throw new Error(
      `E2E fixture document ${collection}/${id} could not be written (${response.status}).`,
    );
  }
}

async function seedVerifiedOwner(projectName: string) {
  const suffix = projectName.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const uid = `e2e-owner-${suffix}`;
  const tenantId = `e2e-tenant-${suffix}`;
  const email = `${uid}@huddleway.test`;
  const authorizationHeaders = {
    Authorization: 'Bearer owner',
    'Content-Type': 'application/json',
    'x-goog-user-project': projectId,
  };

  const createResponse = await fetch(
    `${authBaseUrl}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: 'POST',
      headers: authorizationHeaders,
      body: JSON.stringify({
        localId: uid,
        email,
        emailVerified: true,
        password,
      }),
    },
  );
  if (!createResponse.ok && createResponse.status !== 400) {
    throw new Error(
      `E2E Auth fixture could not be created (${createResponse.status}).`,
    );
  }

  const updateResponse = await fetch(
    `${authBaseUrl}/identitytoolkit.googleapis.com/v1/accounts:update?key=fake-api-key`,
    {
      method: 'POST',
      headers: authorizationHeaders,
      body: JSON.stringify({
        localId: uid,
        email,
        emailVerified: true,
        password,
      }),
    },
  );
  if (!updateResponse.ok) {
    throw new Error(
      `E2E Auth fixture could not be refreshed (${updateResponse.status}).`,
    );
  }

  const now = new Date().toISOString();
  await Promise.all([
    writeDocument('users', uid, {
      email: { stringValue: email },
      tenantId: { stringValue: tenantId },
      role: { stringValue: 'owner' },
      tenantRoles: {
        mapValue: {
          fields: {
            [tenantId]: { stringValue: 'owner' },
          },
        },
      },
    }),
    writeDocument('tenant_memberships', `${tenantId}_${uid}`, {
      tenantId: { stringValue: tenantId },
      uid: { stringValue: uid },
      role: { stringValue: 'owner' },
      active: { booleanValue: true },
      status: { stringValue: 'active' },
      schemaVersion: { stringValue: 'tenant_membership_v1' },
    }),
    writeDocument('tenants', tenantId, {
      name: { stringValue: 'Fixture Athletics' },
      tenantId: { stringValue: tenantId },
      isPublic: { booleanValue: false },
    }),
    writeDocument('tenant_branding', tenantId, {
      name: { stringValue: 'Fixture Athletics' },
      tenantId: { stringValue: tenantId },
    }),
    writeDocument('teams', `team-${suffix}`, {
      tenantId: { stringValue: tenantId },
      name: { stringValue: 'Fixture Falcons' },
      division: { stringValue: 'U12' },
      description: { stringValue: 'Emulator-only E2E team' },
    }),
    writeDocument('events', `event-${suffix}`, {
      tenantId: { stringValue: tenantId },
      title: { stringValue: 'Fixture Practice' },
      type: { stringValue: 'practice' },
      startDate: { timestampValue: now },
    }),
    writeDocument('registrations', `registration-${suffix}`, {
      tenantId: { stringValue: tenantId },
      email: { stringValue: 'family@huddleway.test' },
      participantSummary: {
        mapValue: {
          fields: {
            fullName: { stringValue: 'Fixture Player' },
          },
        },
      },
      createdAt: { timestampValue: now },
    }),
  ]);

  return { email };
}

async function signIn(page: Page, email: string) {
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'Operations Portal' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Creating and administering a program is free. Stripe is optional and only needed if your program chooses to collect payments.',
    ),
  ).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Quick Actions')).toBeVisible();
  await expect(page.locator('astro-dev-toolbar')).toHaveCount(0);
}

async function mockAuthenticatedBackend(page: Page, tenantId: string, branding?: CrmThemePalette & { logoUrl?: string }) {
  const operationalResponses: Record<string, Record<string, unknown>> = {
    '/admin/owner-onboarding/vocabulary': { programProfile: null },
    '/admin/live-scores': { boards: [] },
    '/admin/score-events': { events: [], teams: [] },
    '/admin/inbox/threads': { success: true, threads: [], truncated: false },
    '/admin/crm/documents': { documents: [], truncated: false },
    '/admin/staff': { staff: [], pendingInvites: [], truncated: { staff: false, pendingInvites: false } },
    '/admin/crm/component-studio': {
      templateId: 'fixture-template', templateVersion: 1, versionToken: 'fixture-layout-v1',
      definitions: [], pages: [{ id: 'fixture-home', route: '/', title: 'Home', components: [] }],
      versions: [], historyTruncated: false,
    },
    '/admin/communications/connected-mailbox': {
      success: true, connected: false, status: 'disconnected', provider: null,
      email: null, displayName: null, connectedAt: null, lastCheckedAt: null, availableProviders: [],
    },
    '/admin/messages/email-quota': {
      success: true, monthKey: '2026-10', resetsAt: '2026-11-01T00:00:00.000Z',
      monthlyLimit: 500, usedCount: 0, sentCount: 0, localSentCount: 0,
      providerSentCount: 0, reservedCount: 0, remainingCount: 500, perSendLimit: 100,
      capacityMode: 'normal', monthlyAllowanceVisible: true,
      emailSendingStatus: 'enabled', bounceRate: 0, complaintRate: 0,
    },
  };
  for (const [path, payload] of Object.entries(operationalResponses)) {
    await page.route(`**${path}?**`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ ...payload, tenantId, requestId: `e2e-${path}` }),
      });
    });
  }
  await page.route('**/admin/crm/dashboard-summary**', async (route) => {
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        schemaVersion: 'crm_dashboard_summary_v1', tenantId,
        counts: { registrations: 1, teams: 1, events: 1 },
        recentRegistrations: [{ id: 'registration-e2e', tenantId, participantSummary: { fullName: 'Fixture Player' } }],
        requestId: 'e2e-dashboard',
      }),
    });
  });
  await page.route('**/admin/crm/authorization', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tenantAccess: [{ tenantId, role: 'owner' }],
        canViewTenantOperations: false,
        tenantOperationsRole: null,
        requestId: 'e2e-authorization',
      }),
    });
  });

  await page.route('**/admin/crm/tenant-branding**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        schemaVersion: 'crm_tenant_branding_v1',
        tenantId,
        exists: true,
        branding: {
          name: 'Fixture Athletics',
          logoUrl: branding?.logoUrl ?? null,
          primaryColor: branding?.primary ?? '',
          secondaryColor: branding?.secondary ?? '',
          tertiaryColor: branding?.tertiary ?? '',
        },
        requestId: 'e2e-tenant-branding',
      }),
    });
  });

  await page.route('**/admin/crm/operational-records**', async (route) => {
    const url = new URL(route.request().url());
    const collection = url.searchParams.get('collection') || '';
    const records: Record<string, unknown>[] = {
      registrations: [{
        id: 'registration-e2e',
        tenantId,
        participantSummary: { fullName: 'Fixture Player' },
        userId: 'e2e-player',
        eventId: 'event-e2e',
        createdAt: new Date().toISOString(),
      }],
      registration_forms: [{
        id: 'form-e2e',
        tenantId,
        title: 'Fixture Registration',
        status: 'active',
        createdAt: new Date().toISOString(),
      }],
      events: [{
        id: 'event-e2e',
        tenantId,
        title: 'Fixture Practice',
        lifecycleStatus: 'published',
        isDeleted: false,
        isVisible: true,
        teamId: 'team-e2e',
        date: new Date().toISOString(),
      }],
      teams: [{
        id: 'team-e2e',
        tenantId,
        name: 'Fixture Falcons',
        description: 'Emulator-only E2E team',
        status: 'active',
      }],
      seasons: [],
      season_registrations: [],
    }[collection] || [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        schemaVersion: 'crm_operational_page_v1',
        tenantId,
        collection,
        records,
        hasMore: false,
        nextCursor: null,
        limit: 100,
        requestId: `e2e-${collection}`,
      }),
    });
  });

  await page.route('**/admin/crm/financial-overview**', async (route) => {
    if (new URL(route.request().url()).searchParams.get('view') === 'dashboard') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          schemaVersion: 'crm_dashboard_payments_v1', tenantId,
          complete: true, totals: [], requestId: 'e2e-dashboard-payments',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tenantId,
        transactions: [],
        refunds: [],
        invoices: [],
        deposits: [],
        complete: true,
        operations: {
          complete: true,
          generatedAt: new Date().toISOString(),
          timeZone: 'America/Los_Angeles',
          reconciliation: {
            complete: true, unreconciledTransactionCount: 0,
            unreconciledDepositCount: 0, currencyIntegrityErrorCount: 0,
          },
          views: { deposits: [], transactions: [], scheduled: [], overdue: [], invoices: [] },
        },
        recordCounts: {
          transactions: 0,
          payments: 0,
          refunds: 0,
          invoices: 0,
          deposits: 0,
        },
        tracking: {
          complete: true,
          unreconciledTransactionCount: 0,
          unreconciledDepositCount: 0,
          sourceCollections: [],
        },
        truncated: {
          transactions: false,
          refunds: false,
          invoices: false,
          deposits: false,
        },
        requestId: 'e2e-financials',
      }),
    });
  });

  await page.route('**/admin/roster/players**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tenantId,
        teamId: null,
        players: [{
          id: 'registration-e2e',
          name: 'Fixture Player',
          imageUrl: null,
          role: 'Player',
          status: 'active',
          teamId: 'team-e2e',
          teamIds: ['team-e2e'],
          team: 'Fixture Falcons',
          email: 'family@huddleway.test',
        }],
        truncated: {
          registrations: false,
          memberships: false,
          teams: false,
        },
        requestId: 'e2e-roster',
      }),
    });
  });

  await page.route('**/admin/crm/app-configuration**', async (route) => {
    const isHistory = new URL(route.request().url()).pathname.endsWith('/history');
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(isHistory
        ? {
            tenantId,
            versions: [],
            truncated: false,
            requestId: 'e2e-config-history',
          }
        : {
            tenantId,
            mode: 'initialize',
            configVersion: 0,
            publishedAt: null,
            publishedBy: null,
            configuration: null,
            versionToken: 'e2e-config-version',
            requestId: 'e2e-config',
          }),
    });
  });

  await page.route('**/admin/crm/audit-events**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        events: [],
        truncated: false,
        hasMore: false,
        nextCursor: null,
        limit: 50,
        requestId: 'e2e-audit',
      }),
    });
  });
}

async function openCrmTab(page: Page, tab: string, mobile: boolean) {
  const visibleLabel = tab === 'Settings' ? 'My profile' : tab === 'Events' ? 'Schedule' : tab;
  const appToggle = page.getByRole('button', { name: 'Admin tabs', exact: true });
  if (await appToggle.isVisible()) await appToggle.click();
  const appNavigation = page.locator('#app-admin-navigation.app-navigation-overlay');
  if (mobile || await appNavigation.isVisible()) {
    const quickAccess = page.getByRole('navigation', { name: 'Admin quick access' });
    if (['Dashboard', 'Events', 'Messages', 'My App'].includes(tab)) {
      await quickAccess.getByRole('button', { name: visibleLabel, exact: true }).click();
    } else {
      await quickAccess.getByRole('button', { name: /^More/ }).click();
      const drawer = page.getByRole('navigation', { name: 'More sections' });
      await drawer.getByRole('button', { name: visibleLabel, exact: true }).click();
      await expect(drawer).toBeHidden();
    }
  } else {
    const sidebar = page.locator('aside[data-sidebar-expanded]');
    await sidebar.hover();
    await sidebar.locator('nav').getByRole('button', {
      name: visibleLabel,
      exact: true,
    }).click();
  }

  await expect(
    page.locator('main h1.sr-only'),
  ).toHaveText(visibleLabel);
  await expect(
    page.locator('main span.sr-only').filter({ hasText: `Loading ${tab}` }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Module unavailable' }),
  ).toHaveCount(0);
  if (tab === 'Dashboard' || tab === 'Financials') {
    await expect(page.getByRole('alert').filter({ hasText: /invalid response|could not be loaded/i })).toHaveCount(0);
  }
}

test('tenant colors and white logo backgrounds carry through the score import', async ({ page }, testInfo) => {
  const suffix = `workspace-colors-${testInfo.project.name}`;
  const { email } = await seedVerifiedOwner(suffix);
  const palette = { primary: '#0B5C42', secondary: '#0F2747', tertiary: '#F4B41A' };
  const logoUrl = '/fixture-organization.svg';
  await page.route(`**${logoUrl}`, (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="20"><rect width="36" height="20" fill="green"/></svg>',
  }));
  const tenantId = `e2e-tenant-${suffix}`;
  await mockAuthenticatedBackend(page, tenantId, { ...palette, logoUrl });
  await page.route('**/admin/live-scores/import-final', (route) => {
    const { title, names, scores } = route.request().postDataJSON();
    return route.fulfill({ json: {
      board: { id: 'fixture-result', tenantId, title, names, scores, display: 'bars', status: 'final',
        revision: 0, started: true, importedFromCsv: true },
    } });
  });
  await signIn(page, email);

  await expect(page.locator('.crm-ui-shell-root')).toHaveAttribute('data-branding-state', 'ready');
  const dashboard = page.locator('.crm-branded-workspace').filter({ hasText: 'Quick Actions' });
  const theme = buildCrmThemeTokens(palette);
  const pixels = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16)).join(', ');
  for (const stop of [theme.workspaceBackground, theme.workspaceGlow, theme.workspaceShade]) {
    await expect(dashboard).toHaveCSS('background-image', new RegExp(`rgb\\(${pixels(stop)}\\)`));
  }
  await expect(dashboard.getByRole('heading', { name: 'Dashboard', exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(dashboard.locator('img.crm-auth-watermark')).toHaveAttribute('src', logoUrl);

  const tenantGradient = await dashboard.evaluate(node => getComputedStyle(node).backgroundImage);
  await openCrmTab(page, 'Teams', Boolean(testInfo.project.use.isMobile));
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import teams & scores' });
  const logo = dialog.locator('.crm-auth-brand-mark img');
  await expect(logo).toHaveAttribute('src', logoUrl);
  await expect(logo).toHaveJSProperty('naturalWidth', 36);
  await expect(dialog.locator('img.crm-auth-watermark')).toHaveAttribute('src', logoUrl);
  await expect(dialog.locator('.crm-auth-brand-mark')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const panel = dialog.locator('.import-panel');
  await expect(panel).toHaveCSS('background-image', tenantGradient);

  await dialog.getByLabel('Choose CSV file').setInputFiles({
    name: 'scores.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Team Name,Score\nFixture Falcons,14\n'),
  });
  await expect(dialog.getByRole('textbox', { name: 'Scoring event title' })).toBeVisible();
  await expect(panel).toHaveCSS('background-image', tenantGradient);
  await dialog.getByRole('textbox', { name: 'Scoring event title' }).fill('Fixture challenge');
  await dialog.getByRole('button', { name: 'Publish 1 score' }).click();
  await dialog.getByRole('button', { name: 'Done' }).click();

  const receipt = page.locator('[data-crm-toast]').filter({ hasText: 'Past scores imported' });
  await expect(receipt).toBeVisible();
  const modalSurface = await page.locator('.crm-ui-shell-root').evaluate(root => {
    const sample = document.createElement('div');
    sample.style.backgroundColor = 'var(--crm-modal-surface)';
    root.append(sample);
    const color = getComputedStyle(sample).backgroundColor;
    sample.remove();
    return color;
  });
  expect(modalSurface).not.toBe('rgba(0, 0, 0, 0)');
  await expect(receipt).toHaveCSS('background-color', modalSurface);
  await page.getByRole('button', { name: 'Create team' }).click();
  await expect(page.locator('.team-editor')).toHaveCSS('background-color', modalSurface);
});

test('verified owner can use the authenticated CRM shell by keyboard and mobile navigation', async ({
  page,
}, testInfo) => {
  // Current lazy-loaded modules share this journey's total budget. Individual
  // visibility/loading assertions retain their five-second failure deadline.
  test.setTimeout(90_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const backendFailures: string[] = [];
  page.on('response', (response) => {
    if (new URL(response.url()).port === '28182' && response.status() >= 400) backendFailures.push(`${response.status()} ${response.url()}`);
  });
  const mobile = Boolean(testInfo.project.use.isMobile);
  const { email } = await seedVerifiedOwner(testInfo.project.name);
  await mockAuthenticatedBackend(
    page,
    `e2e-tenant-${testInfo.project.name.replace(/[^a-z0-9]/gi, '-').toLowerCase()}`,
  );
  await signIn(page, email);

  await page.keyboard.press(
    mobile ? 'Control+K' : 'Meta+K',
  );
  const searchDialog = page.getByRole('dialog', {
    name: 'Search HuddleWay records',
  });
  await expect(searchDialog).toBeVisible();
  const searchInput = page.getByRole('searchbox', {
    name: 'Search players, teams, or events',
  });
  await expect(searchInput).toBeFocused();
  await searchInput.fill('Fixture Falcons');
  await expect(
    searchDialog.getByRole('button', { name: /Fixture Falcons/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(searchDialog).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Search across HuddleWay (Cmd+K)' }),
  ).toBeFocused();

  if (mobile) {
    const menuTrigger = page.getByRole('button', {
      name: 'Open navigation menu',
    });
    await menuTrigger.click();
    const navigationDialog = page.getByRole('dialog', {
      name: 'Fixture Athletics',
    });
    await expect(navigationDialog).toBeVisible();
    await expect(
      navigationDialog.getByRole('button', { name: 'Financials' }),
    ).toBeVisible();
    await expect(
      navigationDialog.getByRole('button', {
        name: 'Close navigation menu',
      }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(navigationDialog).toBeHidden();
    await expect(menuTrigger).toBeFocused();
  }

  for (const tab of crmTabs) {
    await test.step(`Open ${tab}`, async () => {
      await openCrmTab(page, tab, mobile);
      await expect(page.locator('main [role="status"]').filter({ hasText: /^Loading/i })).toHaveCount(0);
      await expect(page.getByRole('alert').filter({ hasText: /invalid response|could not be loaded|unavailable|failed|missing browser fixture/i })).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${tab} horizontal overflow`).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`${tab.toLowerCase().replaceAll(' ', '-')}.png`) });
    });
  }

  // Selecting a team enters its workspace. Finish the organization-wide
  // navigation matrix before asserting this deliberate scope change.
  await page.keyboard.press(mobile ? 'Control+K' : 'Meta+K');
  await expect(searchDialog).toBeVisible();
  await expect(searchInput).toBeFocused();
  await searchInput.fill('Fixture Falcons');
  const teamResult = searchDialog.getByRole('button', { name: /Fixture Falcons/ });
  await expect(teamResult).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(teamResult).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(searchDialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Teams', exact: true }).first()).toBeVisible();
  if (mobile) {
    await expect(page.getByRole('heading', { name: 'Fixture Falcons', exact: true, level: 2 })).toBeVisible();
  } else {
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).locator('[aria-current="page"]')).toHaveText('Fixture Falcons');
  }

  const horizontalOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth
      - document.documentElement.clientWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
  expect(pageErrors).toEqual([]);
  expect(backendFailures).toEqual([]);
});

test('owner previews a Live Scores CSV and publishes it from the event hierarchy', async ({ page }, testInfo) => {
  const suffix = testInfo.project.name + '-score-events';
  const { email } = await seedVerifiedOwner(suffix);
  const tenantId = 'e2e-tenant-' + suffix;
  await mockAuthenticatedBackend(page, tenantId);
  let published = false;
  const event: {
    id: string; name: string; revision: number;
    divisions: { id: string; name: string; teams: { id: string; directoryId: string; name: string; challenges: { id: string; name: string; score: number | null }[] }[] }[];
  } = {
    id: 'scoring-event-1', name: 'Fixture Practice', revision: 1,
    divisions: [{ id: 'middle', name: 'Middle School', teams: [{
      id: 'member', directoryId: 'team', name: 'Circuit Breakers',
      challenges: [{ id: 'challenge', name: 'Obstacle Course', score: 100 }],
    }] }],
  };
  const directory = [{ id: 'team', name: 'Circuit Breakers' }, { id: 'robo', name: 'Robo Hawks' }];
  await page.route('**/admin/score-events/mutations', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.eventId).toBe(event.id);
    expect(body.revision).toBe(event.revision);
    const createdId = 'new-' + (++event.revision);
    if (body.action === 'division.add') {
      event.divisions.push({ id: createdId, name: body.name, teams: [] });
    } else {
      const division = event.divisions.find((item) => item.id === body.divisionId)!;
      if (body.action === 'team.add') {
        const team = directory.find((item) => item.id === body.directoryId)!;
        division.teams.push({ id: createdId, directoryId: team.id, name: team.name, challenges: [] });
      } else if (body.action === 'challenge.add') {
        const team = division.teams.find((item) => item.id === body.teamId)!;
        team.challenges.push({ id: createdId, name: body.name, score: null });
      } else if (body.action === 'score.set') {
        const team = division.teams.find((item) => item.id === body.teamId)!;
        team.challenges.find((item) => item.id === body.challengeId)!.score = body.score;
      } else {
        throw new Error('Unexpected scoring change ' + body.action);
      }
    }
    await route.fulfill({ json: { eventId: event.id, createdId, withdrawn: 0 } });
  });
  const progress = { totalEvents: 1, completedEvents: 0, totalTeams: 1, completedTeams: 0, done: false };
  await page.route('**/admin/score-events?**', (route) => route.fulfill({
    json: { events: published ? [event] : [], teams: published ? directory : [] },
  }));
  await page.route('**/admin/score-events/imports/preview', async (route) => {
    const { rows, tenantId: actualTenantId } = route.request().postDataJSON();
    expect(actualTenantId).toBe(tenantId);
    expect(rows).toEqual([{
      line: 2, event: 'Fixture Practice', division: 'Middle School', team: 'Circuit Breakers', challenge: 'Obstacle Course', score: '100',
    }]);
    await route.fulfill({ json: {
      id: 'import-1', rows: [{ ...rows[0], score: 100, effects: ['Create directory team', 'Add score 100'] }], errors: [], progress,
    } });
  });
  await page.route('**/admin/score-events/imports/import-1/apply', async (route) => {
    published = true;
    await route.fulfill({ json: { ...progress, completedEvents: 1, completedTeams: 1, done: true } });
  });
  await signIn(page, email);
  await openCrmTab(page, 'Live Scores', Boolean(testInfo.project.use.isMobile));
  await expect(page.getByRole('button', { name: 'Manage events', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Import CSV', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const centerOffset = await dialog.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return Math.max(
      Math.abs((rect.left + rect.right - innerWidth) / 2),
      Math.abs((rect.top + rect.bottom - innerHeight) / 2),
    );
  });
  expect(centerOffset).toBeLessThan(4);
  await expect(dialog.getByRole('link', { name: 'Download CSV template' })).toHaveAttribute('href', '/live-scores-template.csv');
  await dialog.getByLabel('CSV file').setInputFiles({
    name: 'scores.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Event Name,Division Name,Team Name,Challenge Name,Score\nFixture Practice,Middle School,Circuit Breakers,Obstacle Course,100'),
  });
  await expect(dialog.getByText('Create directory team')).toBeVisible();
  expect(published).toBe(false);
  await dialog.getByRole('button', { name: 'Publish final scores' }).click();
  await expect(dialog.getByText('Final scores published.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  const eventButton = page.getByRole('button', { name: 'Fixture Practice', exact: true });
  await expect(eventButton).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: '+ Add division', exact: true })).toHaveCount(0);
  await eventButton.click();
  const divisions = page.getByRole('region', { name: 'Divisions for Fixture Practice' });
  const middleSchool = divisions.getByRole('button', { name: 'Middle School', exact: true });

  const addDivision = page.getByRole('dialog', { name: 'Add division', exact: true });
  for (const name of ['High School', 'Elementary']) {
    await divisions.getByRole('button', { name: '+ Add division', exact: true }).click();
    await addDivision.getByLabel('Division name').fill(name);
    await addDivision.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(addDivision).toBeHidden();
    await expect(divisions.getByRole('button', { name, exact: true })).toHaveAttribute('aria-expanded', 'true');
  }

  await middleSchool.click();
  const teams = divisions.getByRole('region', { name: 'Teams in Middle School' });
  await teams.getByRole('button', { name: 'Circuit Breakers', exact: true }).click();
  await expect(teams.getByRole('row', { name: /Obstacle Course 100/ })).toBeVisible();

  await teams.getByRole('button', { name: '+ Add team', exact: true }).click();
  const addTeam = page.getByRole('dialog', { name: 'Add team to Middle School' });
  await addTeam.getByLabel('Program team').selectOption('robo');
  await addTeam.getByRole('button', { name: 'Add team', exact: true }).click();
  await expect(addTeam).toBeHidden();
  await expect(teams.getByRole('button', { name: 'Circuit Breakers', exact: true })).toBeVisible();
  await expect(teams.getByRole('button', { name: 'Robo Hawks', exact: true })).toHaveAttribute('aria-expanded', 'true');

  const challenges = teams.getByRole('region', { name: 'Challenges for Robo Hawks' });
  for (const name of ['Design Review', 'Robot Relay']) {
    await challenges.getByRole('button', { name: '+ Add challenge', exact: true }).click();
    const addChallenge = page.getByRole('dialog', { name: 'Add challenge', exact: true });
    await addChallenge.getByLabel('Challenge name').fill(name);
    await addChallenge.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(addChallenge).toBeHidden();
    await expect(challenges.getByRole('rowheader', { name, exact: true })).toBeVisible();
  }
  await challenges.getByRole('button', { name: 'Add score for Design Review', exact: true }).click();
  const addScore = page.getByRole('dialog', { name: 'Add score for Design Review', exact: true });
  await addScore.getByRole('spinbutton').fill('0');
  await addScore.getByRole('button', { name: 'Save final score', exact: true }).click();
  await expect(challenges.getByRole('row', { name: /Design Review 0/ })).toBeVisible();
  await eventButton.click();
  await expect(divisions).toBeHidden();

  await page.getByRole('button', { name: 'Live boards', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Start your first game' })).toBeVisible();
  await page.getByRole('button', { name: '+ New game', exact: true }).first().click();
  const boardSetup = page.getByRole('dialog', { name: 'New game' });
  await expect(boardSetup.getByRole('button', { name: 'Edit event structure' })).toHaveCount(0);
  await boardSetup.getByLabel('Division', { exact: true }).fill('Middle School');
  await boardSetup.getByRole('button', { name: '+ Add division', exact: true }).click();
  await boardSetup.getByRole('combobox', { name: 'Scoring event', exact: true }).selectOption(event.id);
  for (const name of ['Junior', 'Senior']) {
    await boardSetup.getByLabel('New division name').fill(name);
    await boardSetup.getByRole('button', { name: 'Add division', exact: true }).click();
    await expect(boardSetup.getByRole('status')).toHaveText(name + ' added to Fixture Practice.');
  }
  await expect(boardSetup.getByLabel('Division', { exact: true })).toHaveValue('Middle School');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await boardSetup.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(boardSetup.getByLabel('New division name')).toBeHidden();
  await boardSetup.getByRole('button', { name: 'Cancel', exact: true }).click();
  await eventButton.click();
  await expect(divisions.getByRole('button', { name: 'Junior', exact: true })).toBeVisible();
  await expect(divisions.getByRole('button', { name: 'Senior', exact: true })).toBeVisible();
});

test('event tap-to-edit stays compact and saves automatic season enrollment', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const { email } = await seedVerifiedOwner(testInfo.project.name);
  const tenantId = `e2e-tenant-${testInfo.project.name.replace(/[^a-z0-9]/gi, '-').toLowerCase()}`;
  await mockAuthenticatedBackend(page, tenantId);
  await page.route('**/admin/crm/operational-records**', async route => {
    const collection = new URL(route.request().url()).searchParams.get('collection');
    if (!['events', 'seasons'].includes(collection || '')) return route.fallback();
    const records = collection === 'events' ? [{
      id: 'event-e2e', tenantId, title: 'Winter Basketball Kickoff', lifecycleStatus: 'published',
      isDeleted: false, isVisible: true, teamId: 'team-e2e',
      date: '2030-12-04T18:00:00.000Z', endDate: '2030-12-04T19:30:00.000Z',
      priceCents: 1700, currency: 'USD', registrationMethod: 'easy',
      paymentTerms: { mode: 'pay_in_full', currency: 'USD' },
    }] : [{ id: 'winter-e2e', tenantId, name: 'Winter Skills Series', status: 'active', teamId: 'team-e2e' }];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      schemaVersion: 'crm_operational_page_v1', tenantId, collection, records,
      hasMore: false, nextCursor: null, limit: 100, requestId: `e2e-${collection}`,
    }) });
  });
  let saved: any = null;
  await page.route('**/admin/crm/resource-mutations', async route => {
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      success: true, tenantId, operationId: 'event-e2e-update', requestId: 'e2e-update',
      id: 'event-e2e', eventIds: ['event-e2e'], updatedCount: 1, idempotentReplay: false, publicationSyncStatus: 'not_required',
    }) });
  });
  await signIn(page, email);
  await openCrmTab(page, 'Events', Boolean(testInfo.project.use.isMobile));
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Event' });
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel('Event Title *', { exact: true })).toBeHidden();
  await expect(editor.getByText('Tap Edit to change one detail at a time.')).toHaveCount(0);
  const header = editor.locator('.event-edit-header');
  const box = await header.boundingBox();
  expect(box!.height).toBeLessThan(105);
  const back = await editor.getByRole('button', { name: 'Back to Schedule' }).boundingBox();
  const title = await editor.getByRole('heading', { name: 'Edit Event' }).boundingBox();
  expect(title!.x).toBeGreaterThan(back!.x + back!.width);
  expect(Math.abs(title!.y - back!.y)).toBeLessThan(20);
  await page.screenshot({ path: testInfo.outputPath('event-editor-compact.png') });
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  expect(await header.evaluate(node => node.getBoundingClientRect().height)).toBeLessThan(105);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize(originalViewport);
  await editor.getByRole('button', { name: 'Edit event title', exact: true }).click();
  await expect(editor.getByLabel('Event Title *', { exact: true })).toBeFocused();
  await editor.getByLabel('Event Title *', { exact: true }).fill('Winter kickoff updated');
  await editor.getByRole('button', { name: 'Done editing event title' }).click();
  await expect(editor.getByRole('button', { name: 'Edit event title', exact: true })).toBeFocused();
  await editor.getByRole('button', { name: 'Edit season', exact: true }).click();
  await editor.getByLabel(/Attach to a season/).selectOption('winter-e2e');
  await expect(editor.getByRole('checkbox', { name: /season enrollment/i })).toHaveCount(0);
  await expect(editor.getByText('Included in season enrollment', { exact: true })).toBeVisible();
  await editor.getByRole('button', { name: 'Done editing season' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await editor.getByRole('button', { name: 'Save Event Changes' }).click();
  await expect.poll(() => saved).not.toBeNull();
  expect(saved.data).toMatchObject({ title: 'Winter kickoff updated', seasonId: 'winter-e2e', seasonCoverage: true, priceCents: 0 });
  await expect(editor).toBeHidden();
});

async function openAppSettings(page: Page) {
  if (await page.getByRole('navigation', { name: 'My App sections' }).isVisible()) return;
  const toolbar = page.locator('[aria-label="App edit mode"]');
  if (!await toolbar.isVisible()) await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const settings = toolbar.getByRole('button', { name: 'Appearance & navigation', exact: true });
  if (!await settings.isVisible()) await toolbar.getByLabel('More editing actions', { exact: true }).click();
  await settings.click();
  await expect(page.getByRole('navigation', { name: 'My App sections' })).toBeVisible();
}

test('admin tabs survive repeated visits, reload, and unsaved My App navigation', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const mobile = Boolean(testInfo.project.use.isMobile);
  const suffix = testInfo.project.name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const { email } = await seedVerifiedOwner(testInfo.project.name);
  await mockAuthenticatedBackend(page, `e2e-tenant-${suffix}`);
  await signIn(page, email);

  for (const tab of [...crmTabs, ...crmTabs.toReversed()]) {
    await test.step(`Revisit ${tab}`, async () => {
      await openCrmTab(page, tab, mobile);
      await expect(page.locator('main [role="status"]').filter({ hasText: /^Loading/i })).toHaveCount(0);
      await expect(page.getByRole('alert').filter({ hasText: /invalid response|could not be loaded|unavailable|failed/i })).toHaveCount(0);
    });
  }
  await openCrmTab(page, 'Settings', mobile);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'My profile', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Operations Portal' })).toHaveCount(0);

  await openCrmTab(page, 'My App', mobile);
  if (!mobile) {
    await expect(page.getByRole('heading', { name: 'My App', exact: true })).toHaveCount(1);
    const sidebar = page.locator('aside[data-sidebar-expanded]');
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('button', { name: 'Admin tabs', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
    await page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: 'Branding', exact: true }).click();
    const editor = page.getByRole('region', { name: 'Edit app' });
    const preview = page.getByRole('heading', { name: 'Consumer app preview' });
    await expect(editor).toBeVisible();
    await expect(editor.getByRole('heading', { name: 'Branding' })).toBeVisible();
    await expect(preview).toBeVisible();
    const editorBounds = await editor.boundingBox();
    const previewBounds = await preview.boundingBox();
    expect(editorBounds!.x + editorBounds!.width).toBeLessThan(previewBounds!.x);
  }
  await openAppSettings(page);
  for (const section of ['Pages', 'Version history', 'Branding']) {
    await page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: section, exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: /could not|unavailable|invalid/i })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: section, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: 'Components', exact: true }).click();
  await expect(page.locator('[aria-label="App edit mode"]')).toBeVisible();
  if (mobile) await expect(page.getByRole('navigation', { name: 'My App sections' })).toBeHidden();
  else await expect(page.getByRole('navigation', { name: 'My App sections' })).toBeVisible();
  await openAppSettings(page);
  await page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: 'Branding', exact: true }).click();
  const appName = page.getByLabel('App Name', { exact: true });
  await appName.fill('Unsaved test name');
  const events = (mobile
    ? page.getByRole('navigation', { name: 'Admin quick access' })
    : page.locator('aside[data-sidebar-expanded] nav')).getByRole('button', { name: 'Schedule', exact: true });
  if (mobile) {
    await page.getByRole('button', { name: 'Back to app', exact: true }).click();
    await page.getByRole('button', { name: 'Admin tabs', exact: true }).click();
  }
  await events.click();
  const guard = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Keep editing', exact: true }) });
  await expect(guard).toBeVisible();
  await expect(guard.locator('.draft-navigation-actions button')).toHaveCount(2);
  await guard.getByRole('button', { name: 'Keep editing', exact: true }).click();
  await openAppSettings(page);
  await expect(appName).toHaveValue('Unsaved test name');
  if (mobile) await page.getByRole('button', { name: 'Back to app', exact: true }).click();
  if (await page.getByRole('button', { name: 'Admin tabs', exact: true }).isVisible()) {
    await page.getByRole('button', { name: 'Admin tabs', exact: true }).click();
  }
  await events.click();
  await guard.getByRole('button', { name: 'Save draft & leave', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Schedule', exact: true, level: 1 }).first()).toBeVisible();
  await openCrmTab(page, 'My App', mobile);
  await openAppSettings(page);
  if (!mobile) await page.getByRole('navigation', { name: 'My App sections' }).getByRole('button', { name: 'Branding', exact: true }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(appName).toHaveValue('Unsaved test name');
  expect(errors).toEqual([]);
});

test('documents recover from a failed request and late responses cannot replace the current tab', async ({ page }, testInfo) => {
  const mobile = Boolean(testInfo.project.use.isMobile);
  const suffix = testInfo.project.name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const tenantId = `e2e-tenant-${suffix}`;
  const { email } = await seedVerifiedOwner(testInfo.project.name);
  await mockAuthenticatedBackend(page, tenantId);
  await signIn(page, email);
  let attempt = 0;
  await page.route('**/admin/crm/documents?**', async (route) => {
    attempt += 1;
    await route.fulfill({
      status: attempt === 1 ? 503 : 200,
      contentType: 'application/json',
      body: JSON.stringify(attempt === 1
        ? { error: 'Temporary fixture outage', requestId: 'e2e-retry' }
        : { tenantId, documents: [], truncated: false, requestId: 'e2e-recovered' }),
    });
  });
  await openCrmTab(page, 'Documents', mobile);
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByText('No documents yet', { exact: true })).toBeVisible();
  expect(attempt).toBe(2);

  await openCrmTab(page, 'Dashboard', mobile);
  let release: () => void = () => {};
  const responseGate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/admin/crm/documents?**', async (route) => {
    await responseGate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ tenantId, documents: [], truncated: false, requestId: 'e2e-delayed' }) });
  });
  await openCrmTab(page, 'Documents', mobile);
  await expect(page.getByText('Loading documents…', { exact: true })).toBeVisible();
  await openCrmTab(page, 'Events', mobile);
  release();
  await expect(page.getByText('Fixture Practice', { exact: true })).toBeVisible();
  await expect(page.getByText('No documents yet', { exact: true })).toHaveCount(0);
});
