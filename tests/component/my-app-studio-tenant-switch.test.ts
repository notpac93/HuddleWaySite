// @vitest-environment-options {"url":"https://huddleway-dev-admin.web.app/admin/"}
import type { GlassAppearance } from '../../src/lib/ui/glassAppearance';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/svelte';
import type { Component } from 'svelte';
import type { Writable } from 'svelte/store';
import { get } from 'svelte/store';
import { portalDraftStore } from '../../src/lib/ui/portalDraftGuard';
import { refreshActiveData } from '../../src/lib/crm/liveRefresh';
import { resolveAppPreviewEnvironment } from '../../src/lib/crm/appPreviewProtocol';
import { publicEnvironment, resolveCrmAppPreviewUrl } from '../../src/lib/config/publicEnvironment';
import { nativeBridgeAvailable, setNativeWorkspaceNonce } from '../../src/lib/crm/nativeWorkspaceContext';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SnapshotSubscription = {
  collectionName: string;
  tenantId: string;
  next: (snapshot: any) => void;
  error: (reason: unknown) => void;
};

const snapshotSubscriptions: SnapshotSubscription[] = [];
const configGlass = new Map<string, GlassAppearance>();
const configStyles = new Map<string, 'light' | 'dark' | 'system'>();
const appMocks = vi.hoisted(() => ({
  appConfiguration: vi.fn(),
  appConfigurationHistory: vi.fn(),
  publishAppConfiguration: vi.fn(),
  publishBrandingLogo: vi.fn(),
  uploadImageAsset: vi.fn(),
  crmOperationalPage: vi.fn(),
  componentStudio: vi.fn(),
}));

vi.mock('../../src/lib/firebase', () => ({
  db: {},
}));

vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return {
    tenantIdStore: writable('tenant-a'),
    tenantNamesStore: writable({
      'tenant-a': 'Alpha organization',
      'tenant-b': 'Beta organization',
    }),
  };
});

vi.mock('../../src/lib/api/backendClient', () => ({
  backendClient: appMocks,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, collectionName: string) => ({
    kind: 'collection',
    collectionName,
  })),
  limit: vi.fn((value: number) => ({ kind: 'limit', value })),
  onSnapshot: vi.fn((
    queryValue: { parts: any[] },
    next: (snapshot: any) => void,
    error: (reason: unknown) => void,
  ) => {
    const collectionName =
      queryValue.parts.find((part) => part.kind === 'collection')?.collectionName;
    const tenantId =
      queryValue.parts.find(
        (part) => part.kind === 'where' && part.field === 'tenantId',
      )?.value;
    snapshotSubscriptions.push({
      collectionName,
      tenantId,
      next,
      error,
    });
    return vi.fn();
  }),
  orderBy: vi.fn((field: string, direction: string) => ({
    kind: 'orderBy',
    field,
    direction,
  })),
  query: vi.fn((...parts: any[]) => ({ parts })),
  where: vi.fn((field: string, operator: string, value: unknown) => ({
    kind: 'where',
    field,
    operator,
    value,
  })),
}));

import { tenantIdStore } from '../../src/lib/authStore';
import { BackendApiError } from '../../src/lib/api/BackendApi';
import MyAppStudio from '../../src/components/crm/MyAppStudio.svelte';

const TestedMyAppStudio = MyAppStudio as unknown as Component;
const tenants = tenantIdStore as Writable<string | null>;
const configNames = new Map<string, string>();
const configLogos = new Map<string, string>();
const previewOrigin = resolveCrmAppPreviewUrl(publicEnvironment);
const navigationPublishMessage = previewOrigin && resolveAppPreviewEnvironment(publicEnvironment) !== 'dev'
  ? 'Published. The family app tab order was verified.'
  : 'App configuration published and reloaded from the server.';

function configurationSnapshot(tenantId: string) {
  return {
    tenantId,
    mode: 'update' as const,
    configVersion: 3,
    publishedAt: '2026-07-01T12:00:00.000Z',
    publishedBy: 'owner-1',
    publishedByLabel: 'HuddleWay Demo Admin',
    versionToken: `version-${tenantId}-${configNames.get(tenantId)}`,
    configuration: {
      appStyle: configStyles.get(tenantId) || 'system',
      glassAppearance: configGlass.get(tenantId),
      name: configNames.get(tenantId)
        || (tenantId === 'tenant-a' ? 'Alpha League' : 'Beta League'),
      primaryColor: '#112233',
      secondaryColor: '#223344',
      tertiaryColor: '#ffffff',
      logoUrl: configLogos.get(tenantId) || 'https://cdn.example.test/logo.png',
      navigationTabs: [
        {
          key: 'home',
          pageId: 'home_page',
          route: '/',
          label: 'Home',
          enabled: true,
        },
        {
          key: 'teams',
          pageId: 'teams_page',
          route: '/teams',
          label: 'Teams',
          enabled: true,
        },
        {
          key: 'events',
          pageId: 'events_page',
          route: '/events',
          label: 'Events',
          enabled: true,
        },
        {
          key: 'messaging',
          pageId: 'board_page',
          route: '/messaging',
          label: 'Board',
          enabled: true,
        },
        {
          key: 'schedule',
          pageId: 'schedule_page',
          route: '/schedule',
          label: 'Schedule',
          enabled: true,
        },
      ],
    },
    requestId: `request-${tenantId}`,
  };
}

function publishResult() {
  return {
    success: true,
    operationId: 'configuration-operation',
    idempotentReplay: false,
    requestId: 'publish-request',
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function subscription(collectionName: string, tenantId: string) {
  const result = snapshotSubscriptions.find(
    (entry) =>
      entry.collectionName === collectionName && entry.tenantId === tenantId,
  );
  if (!result) throw new Error(`Missing ${collectionName} subscription for ${tenantId}`);
  return result;
}

function rosterSnapshot(name: string) {
  return {
    docs: [{
      id: `registration-${name}`,
      data: () => ({ participantSummary: { fullName: name } }),
    }],
  };
}

function eventSnapshot(title: string) {
  return {
    empty: false,
    docs: [{
      id: `event-${title}`,
      data: () => ({
        title,
        date: { toDate: () => new Date('2026-08-01T17:00:00.000Z') },
        location: 'Field 1',
      }),
    }],
  };
}

async function findTenantPreview(name: string) {
  await waitFor(() => {
    expect(screen.getByLabelText('App Name')).toHaveValue(name);
    expect(screen.getByTitle(`${name} mobile app preview`)).toBeInTheDocument();
  }, { timeout: 5000 });
  return screen.getByTitle(`${name} mobile app preview`);
}

function previewResponse(
  preview: HTMLIFrameElement,
  type: 'huddleway.crm.preview.ready' | 'huddleway.crm.preview.applied',
  revision?: number,
) {
  const url = new URL(preview.src);
  return {
    type,
    protocolVersion: 1,
    tenantId: url.searchParams.get('forcedTenant'),
    environment: resolveAppPreviewEnvironment(publicEnvironment),
    sessionId: url.searchParams.get('previewSession'),
    nonce: url.searchParams.get('previewNonce'),
    sourceCommit: publicEnvironment.PUBLIC_APP_PREVIEW_COMMIT || 'fixture-consumer-commit',
    releaseId: publicEnvironment.PUBLIC_APP_PREVIEW_RELEASE_ID || 'fixture-consumer-release',
    capabilities: ['page-layout-v1', 'canvas-edit-v1'],
    ...(revision ? { revision } : {}),
  };
}

function dispatchPreviewResponse(
  preview: HTMLIFrameElement,
  payload: Record<string, unknown>,
) {
  window.dispatchEvent(new MessageEvent('message', {
    origin: new URL(preview.src).origin,
    source: preview.contentWindow,
    data: JSON.stringify(payload),
  }));
}

async function reviewAndPublish() {
  await fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
  const review = await screen.findByRole('dialog', { name: 'Publish app changes?' });
  expect(within(review).getByRole('list', { name: 'Changes families will see' }).children.length).toBeGreaterThan(0);
  expect(within(review).queryByText(/No publishable changes were detected/)).toBeNull();
  await publishReviewedChanges(review);
  return review;
}

async function publishReviewedChanges(review: HTMLElement) {
  const publish = within(review).getByRole('button', { name: 'Publish changes' });
  if (within(review).queryByText('Wait for the app preview to catch up before publishing.')) {
    expect(publish).toBeDisabled();
    const preview = screen.getByTitle(/ mobile app preview$/) as HTMLIFrameElement;
    const postMessage = vi.spyOn(preview.contentWindow!, 'postMessage');
    dispatchPreviewResponse(preview, previewResponse(preview, 'huddleway.crm.preview.ready'));
    await waitFor(() => expect(postMessage).toHaveBeenCalled());
    const { revision } = JSON.parse(String(postMessage.mock.calls.at(-1)?.[0]));
    dispatchPreviewResponse(preview, previewResponse(preview, 'huddleway.crm.preview.applied', revision));
    postMessage.mockRestore();
    await waitFor(() => expect(publish).toBeEnabled());
    vi.stubGlobal('fetch', vi.fn(async (url: URL) => {
      const [tenantId, { navigationTabs }] = appMocks.publishAppConfiguration.mock.lastCall!;
      expect(url.pathname).toBe('/public/page-bundle');
      expect(url.searchParams.get('tenantId')).toBe(tenantId);
      expect(url.searchParams.get('route')).toBe('/');
      return Response.json({ bundle: { tenantId, aboveTheFold: { navigation: { tabs: navigationTabs } } } });
    }));
  }
  await fireEvent.click(publish);
}

async function chooseTabAction(tab: string, action: string) {
  await fireEvent.click(screen.getByRole('button', { name: 'Options for ' + tab }));
  await fireEvent.click(screen.getByRole('button', { name: action }));
}

async function hideTab(tab: string) {
  await chooseTabAction(tab, 'Hide ' + tab + ' tab');
}

async function openAppearanceSettings() {
  if (screen.queryByRole('button', { name: /^Edit$/ })) await fireEvent.click(screen.getByRole('button', { name: /^Edit$/ }));
  await fireEvent.click(await screen.findByLabelText('More editing actions'));
  await fireEvent.click(screen.getByRole('button', { name: 'Appearance & navigation' }));
}

describe('MyAppStudio tenant preview isolation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/admin/');
    setNativeWorkspaceNonce('');
  });

  beforeEach(() => {
    snapshotSubscriptions.length = 0;
    configNames.clear();
    configStyles.clear();
    configGlass.clear();
    configLogos.clear();
    tenants.set('tenant-a');
    appMocks.componentStudio.mockReset();
    appMocks.componentStudio.mockImplementation(async (tenantId: string) => ({ tenantId, templateId: 'base', templateVersion: 1, versionToken: 'layout-v1', requestId: 'fixture', definitions: [], pages: [{ id: 'home', title: 'Home', route: '/', headline: '', subheader: '', status: 'published', isVisible: true, components: [] }] }));
    appMocks.appConfiguration.mockReset();
    appMocks.appConfiguration.mockImplementation(
      async (tenantId: string) => configurationSnapshot(tenantId),
    );
    appMocks.appConfigurationHistory.mockReset();
    appMocks.appConfigurationHistory.mockResolvedValue({
      tenantId: 'tenant-a',
      versions: [],
      truncated: false,
      requestId: 'history-request',
    });
    appMocks.publishAppConfiguration.mockReset();
    appMocks.publishAppConfiguration.mockImplementation(
      async (
        tenantId: string,
        data: { name: string; logoUrl: string | null; appStyle?: 'light' | 'dark' | 'system'; glassAppearance?: GlassAppearance },
      ) => {
        configNames.set(tenantId, data.name);
        configStyles.set(tenantId, data.appStyle || 'system');
        if (data.glassAppearance) configGlass.set(tenantId, data.glassAppearance);
        if (data.logoUrl) configLogos.set(tenantId, data.logoUrl);
        return publishResult();
      },
    );
    appMocks.uploadImageAsset.mockReset();
    appMocks.uploadImageAsset.mockResolvedValue({
      reservationId: 'image_upload_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });
    appMocks.publishBrandingLogo.mockReset();
    appMocks.publishBrandingLogo.mockResolvedValue({
      publicUrl: 'https://api.stage.example.test/public/media/tenant-a/image_upload_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });
  });

  it('opens mobile settings first and keeps edits through preview and Android Back', async () => {
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:mobile-logo'; }
      static revokeObjectURL() {}
    });
    const view = render(TestedMyAppStudio, { mobileEditor: true });
    const name = await screen.findByLabelText('App Name');
    expect(view.container.querySelector('iframe')).toBeNull();
    expect(screen.queryByText('Components')).toBeNull();
    expect(screen.queryByText('Version history')).toBeNull();
    expect(screen.getByLabelText('Secondary brand color')).toBeVisible();
    await fireEvent.change(screen.getByLabelText('Change logo'), {
      target: { files: [new File(['logo'], 'updated.png', { type: 'image/png' })] },
    });
    await fireEvent.input(name, { target: { value: 'Alpha edited' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Tabs' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Options for Schedule' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    await fireEvent.input(screen.getByLabelText('Tab name'), { target: { value: 'Calendar' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Preview the app' }));
    expect(await screen.findByTitle('Alpha edited mobile app preview')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Back to editing' }));
    expect(screen.getByRole('button', { name: 'Options for Calendar' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Branding' }));
    expect(screen.getByAltText('Logo preview')).toHaveAttribute('src', 'blob:mobile-logo');
    expect(screen.getByLabelText('App Name')).toHaveValue('Alpha edited');
    await fireEvent.click(screen.getByRole('button', { name: 'Preview the app' }));
    await fireEvent(window, new Event('huddleway:android-back'));
    expect(view.container.querySelector('iframe')).toBeNull();
    expect(screen.getByLabelText('App Name')).toHaveValue('Alpha edited');
    expect(appMocks.publishAppConfiguration).not.toHaveBeenCalled();
  });

  it('closes mobile previews on exit and on a change of program', async () => {
    const view = render(TestedMyAppStudio, { mobileEditor: true });
    await screen.findByLabelText('App Name');
    await fireEvent.click(screen.getByRole('button', { name: 'Preview the app' }));
    await screen.findByTitle('Alpha League mobile app preview');
    await view.rerender({ active: false });
    await view.rerender({ active: true });
    expect(view.container.querySelector('iframe')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Preview the app' }));
    await screen.findByTitle('Alpha League mobile app preview');
    tenants.set('tenant-b');
    expect(await screen.findByLabelText('App Name')).toHaveValue('Beta League');
    expect(view.container.querySelector('iframe')).toBeNull();
    expect(appMocks.componentStudio).not.toHaveBeenCalled();
    expect(appMocks.appConfigurationHistory).not.toHaveBeenCalled();
  });

  it.each(['browser', 'native workspace'])('edits on the same interactive canvas in the %s', async (surface) => {
    const postMessage = vi.fn();
    if (surface === 'native workspace') {
      window.history.replaceState(null, '', '/admin/?nativeWorkspace=1&nativeEditor=1');
      vi.stubGlobal('HuddleWayNative', { postMessage });
      setNativeWorkspaceNonce('n'.repeat(32));
      expect(nativeBridgeAvailable()).toBe(true);
    }
    appMocks.componentStudio.mockResolvedValue({
      tenantId: 'tenant-a', templateId: 'base', templateVersion: 1, versionToken: 'layout-v1',
      definitions: [{
        id: 'about', type: 'about_section', label: 'About', category: 'Content',
        definitionVersion: 1, repeatable: false, fields: [{ id: 'title', type: 'text' }],
        defaultContent: {}, presets: [],
        previewSpec: { title: 'About', description: 'Program introduction', highlights: [] },
      }],
      requestId: 'fixture',
      pages: [{ id: 'home', title: 'Home', route: '/', headline: '', subheader: '',
        status: 'published', isVisible: true, components: [{
          id: 'about-1', definitionId: 'about', definitionVersion: 1, type: 'about_section',
          label: 'About', enabled: true, isVisible: true, status: 'published',
          content: { title: 'About us' },
        }] }],
    });
    const view = render(TestedMyAppStudio, { suspendInactivePreviews: true });
    const canvas = await screen.findByTitle('Alpha League mobile app preview') as HTMLIFrameElement;
    const source = canvas.getAttribute('src');
    const postToPreview = vi.spyOn(canvas.contentWindow!, 'postMessage');
    dispatchPreviewResponse(canvas, previewResponse(canvas, 'huddleway.crm.preview.ready'));
    expect(screen.queryByRole('button', { name: 'App settings' })).toBeNull();
    const controls = screen.getByRole('group', { name: 'Preview controls' });
    expect(controls.parentElement?.nextElementSibling).toContainElement(canvas);
    expect(controls).not.toContainElement(canvas);
    await fireEvent.click(within(controls).getByRole('button', { name: /^Edit$/ }));
    expect(postMessage).not.toHaveBeenCalled();
    await screen.findByLabelText('App edit mode');
    expect(screen.queryByRole('group', { name: 'Preview controls' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Edit app' })).toBeNull();
    expect(view.container.querySelectorAll('iframe')).toHaveLength(1);
    expect(screen.getByTitle('Alpha League mobile app preview')).toBe(canvas);
    expect(view.container.querySelector('[aria-label="My App canvas"]')).not.toHaveAttribute('inert');

    await waitFor(() => expect(postToPreview).toHaveBeenCalledWith(
      expect.stringContaining('"editMode":true'),
      previewOrigin,
    ));
    const editDraft = JSON.parse(String(postToPreview.mock.calls.at(-1)?.[0])).pageDraft;
    expect(editDraft.sectionEditor).toBeUndefined();
    expect(editDraft.editableFields['about-1']).toContainEqual(expect.objectContaining({ id: 'title' }));
    const field = { pageId: editDraft.id, editSessionId: editDraft.editSessionId, componentId: 'about-1', fieldId: 'title' };
    const actions = [
      { ...field, action: 'text-begin' },
      { ...field, action: 'text-change', value: 'About our program' },
      { ...field, action: 'text-end' },
    ];
    for (const [index, action] of actions.entries()) {
      dispatchPreviewResponse(canvas, {
        ...previewResponse(canvas, 'huddleway.crm.preview.ready'),
        type: 'huddleway.crm.preview.canvas-action',
        sequence: index + 1,
        action,
      });
    }
    expect(view.container.querySelector('.sheet-open')).toBeNull();
    await waitFor(() => expect(postToPreview).toHaveBeenCalledWith(
      expect.stringContaining('"title":"About our program"'),
      previewOrigin,
    ));
    await fireEvent.click(within(screen.getByLabelText('App edit mode')).getByRole('button', { name: /^Done$/ }));
    expect(await screen.findByRole('group', { name: 'Preview controls' })).toBeVisible();
    expect(screen.getByTitle('Alpha League mobile app preview')).toBe(canvas);
    expect(canvas.getAttribute('src')).toBe(source);
  });

  it('does not treat suggested tabs or opening tools as edits, but guards deliberate edits', async () => {
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => {
      const snapshot = configurationSnapshot(tenantId);
      snapshot.configuration.navigationTabs = snapshot.configuration.navigationTabs.filter(tab =>
        ['home', 'schedule', 'messaging'].includes(tab.key));
      return snapshot;
    });
    const view = render(TestedMyAppStudio);
    await screen.findByTitle('Alpha League mobile app preview');
    await waitFor(() => expect(get(portalDraftStore)).toBeNull());
    await openAppearanceSettings();
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    expect(screen.getByText('3 of 5 active')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add Teams tab' })).toBeVisible();
    expect(get(portalDraftStore)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Add Teams tab' }));
    expect(get(portalDraftStore)?.id).toBe('my-app-configuration');
    await hideTab('Teams');
    expect(get(portalDraftStore)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Branding' }));
    await fireEvent.input(screen.getByLabelText('App Name'), { target: { value: 'Edited app' } });
    expect(get(portalDraftStore)?.onRetain).toBeTypeOf('function');
    await act(async () => { await get(portalDraftStore)!.onRetain!(); });
    expect(get(portalDraftStore)).toBeNull();
    await view.rerender({ active: false });
    await view.rerender({ active: true });
    expect(get(portalDraftStore)).toBeNull();
    await openAppearanceSettings();
    await fireEvent.input(screen.getByLabelText('App Name'), { target: { value: 'Another edit' } });
    expect(get(portalDraftStore)?.id).toBe('my-app-configuration');
  });

  it('starts with an unframed tenant canvas and keeps it mounted when tools and workspaces change', async () => {
    const view = render(TestedMyAppStudio);
    const frame = await screen.findByTitle('Alpha League mobile app preview');
    expect(frame.closest('.crm-ui-studio-device')?.querySelector('.crm-ui-studio-notch')).toBeNull();
    expect(screen.queryByRole('dialog', { name: /^App settings/ })).toBeNull();
    const source = frame.getAttribute('src');
    await openAppearanceSettings();
    await fireEvent.input(screen.getByLabelText('App Name'), { target: { value: 'Alpha edited' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Back to app' }));
    expect(screen.queryByRole('dialog', { name: /^App settings/ })).toBeNull();
    expect(screen.getByTitle('Alpha edited mobile app preview')).toBe(frame);
    await view.rerender({ active: false });
    await view.rerender({ active: true });
    expect(screen.getByTitle('Alpha edited mobile app preview').getAttribute('src')).toBe(source);
    await openAppearanceSettings();
    expect(screen.getByLabelText('App Name')).toHaveValue('Alpha edited');
  });

  it('releases inactive native previews and recreates a fresh session with the retained draft', async () => {
    const view = render(TestedMyAppStudio, { suspendInactivePreviews: true });
    const frame = await screen.findByTitle('Alpha League mobile app preview');
    const source = frame.getAttribute('src');
    await openAppearanceSettings();
    expect(view.container.querySelector('iframe')).toBe(frame);
    await fireEvent.input(screen.getByLabelText('App Name'), { target: { value: 'Retained native draft' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Back to app' }));
    expect(screen.getByTitle('Retained native draft mobile app preview')).toBe(frame);
    await view.rerender({ active: false });
    expect(view.container.querySelector('iframe')).toBeNull();
    await view.rerender({ active: true });
    const resumed = screen.getByTitle('Retained native draft mobile app preview');
    expect(resumed).not.toBe(frame);
    expect(resumed.getAttribute('src')).not.toBe(source);
    expect(resumed.closest('[data-preview-attested]')).toHaveAttribute('data-preview-attested', 'false');
    await view.rerender({ active: false });
    expect(view.container.querySelector('iframe')).toBeNull();
    await view.rerender({ active: true });
    expect(screen.getByTitle('Retained native draft mobile app preview')).toBeInTheDocument();
    await openAppearanceSettings();
    expect(screen.getByLabelText('App Name')).toHaveValue('Retained native draft');
    expect(appMocks.publishAppConfiguration).not.toHaveBeenCalled();
  });

  it('loads navigation counts only when tab options are open and stops refreshing them on exit', async () => {
    appMocks.crmOperationalPage.mockReset();
    appMocks.crmOperationalPage.mockResolvedValue({ records: [], hasMore: false });
    render(TestedMyAppStudio);
    await screen.findByTitle('Alpha League mobile app preview');
    expect(appMocks.crmOperationalPage).not.toHaveBeenCalled();
    await openAppearanceSettings();
    expect(appMocks.crmOperationalPage).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    expect(appMocks.crmOperationalPage).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Options for Schedule' }));
    await waitFor(() => expect(appMocks.crmOperationalPage).toHaveBeenCalled());
    await fireEvent.click(screen.getByRole('button', { name: 'Back to app' }));
    appMocks.crmOperationalPage.mockClear();
    await refreshActiveData('pull');
    expect(appMocks.crmOperationalPage).not.toHaveBeenCalled();
  });

  it('publishes appearance, reloads it, and resets it on tenant switch', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const select = await screen.findByLabelText('App appearance');
    expect(select).toHaveValue('system');
    await fireEvent.change(select, { target: { value: 'dark' } });
    await reviewAndPublish();
    await waitFor(() => expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith(
      'tenant-a', expect.objectContaining({ appStyle: 'dark' }), expect.any(String), expect.any(String),
    ));
    await screen.findByText('App configuration published and reloaded from the server.');
    expect(screen.getByLabelText('App appearance')).toHaveValue('dark');
    await act(() => tenants.set('tenant-b'));
    await waitFor(() => expect(screen.getByLabelText('App appearance')).toHaveValue('system'));
  });

  it('offers Pearl glass in Branding and publishes only for the selected program', async () => {
    configGlass.set('tenant-a', { style: 'standard', tintColor: '#238B93', tintStrength: .18, photoBlur: 0 });
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.click(await screen.findByRole('radio', { name: /Pearl glass/ }));
    expect(screen.getByRole('radio', { name: /Pearl glass/ })).toBeChecked();
    await reviewAndPublish();
    await waitFor(() => expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith(
      'tenant-a', expect.objectContaining({ glassAppearance: expect.objectContaining({ style: 'pearl', photoBlur: 0 }) }), expect.any(String), expect.any(String),
    ));
    await screen.findByText('App configuration published and reloaded from the server.');
    await act(() => tenants.set('tenant-b'));
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Pearl glass/ })).toBeChecked());
  });

  it('offers a usable retry when consumer publication is deferred', async () => {
    appMocks.publishAppConfiguration.mockImplementation(async (tenantId, data) => {
      configStyles.set(tenantId, data.appStyle);
      return { ...publishResult(), publicationSyncStatus: 'deferred' };
    });
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.change(await screen.findByLabelText('App appearance'), { target: { value: 'light' } });
    await reviewAndPublish();
    await screen.findByText(/family app update is still pending/i);
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeEnabled();
    await reviewAndPublish();
    await waitFor(() => expect(appMocks.publishAppConfiguration).toHaveBeenCalledTimes(2));
  });

  it('shows a compact, usable logo chooser without unavailable-state copy', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    expect(await screen.findByLabelText('Change logo')).toBeEnabled();
    expect(screen.queryByText(/Last published/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Published · v/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Logo replacement is temporarily unavailable/)).not.toBeInTheDocument();
    expect(appMocks.uploadImageAsset).not.toHaveBeenCalled();
    expect(appMocks.publishAppConfiguration).not.toHaveBeenCalled();
  });

  it('uploads and publishes a selected logo before publishing app configuration', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const logo = new File(['logo-bytes'], 'new-logo.png', { type: 'image/png' });
    await fireEvent.change(await screen.findByLabelText('Change logo'), {
      target: { files: [logo] },
    });

    await reviewAndPublish();

    await waitFor(() => expect(appMocks.uploadImageAsset).toHaveBeenCalledWith(
      'tenant-a',
      logo,
      'branding-logo',
      expect.stringContaining(':logo-upload'),
    ));
    expect(appMocks.publishBrandingLogo).toHaveBeenCalledWith(
      'tenant-a',
      'image_upload_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      expect.stringContaining('organization logo'),
      expect.stringContaining(':logo-publish'),
    );
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith(
      'tenant-a',
      expect.objectContaining({
        logoUrl: expect.stringContaining('/public/media/tenant-a/'),
      }),
      expect.any(String),
      expect.any(String),
    );
  });

  it('rebuilds the Flutter preview URL when the selected tenant changes', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const alphaPreview = await findTenantPreview('Alpha League');
    expect(alphaPreview).toHaveAttribute(
      'src',
      expect.stringContaining('forcedTenant=tenant-a'),
    );

    await act(async () => {
      tenants.set('tenant-b');
    });
    const betaPreview = await findTenantPreview('Beta League');
    expect(betaPreview).toHaveAttribute(
      'src',
      expect.stringContaining('forcedTenant=tenant-b'),
    );
    expect(screen.queryByTitle('Alpha League mobile app preview')).toBeNull();
  });

  it('streams unsaved branding changes to the selected tenant preview', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const preview = await findTenantPreview('Alpha League') as HTMLIFrameElement;
    const postMessage = vi.spyOn(preview.contentWindow!, 'postMessage');

    await fireEvent.load(preview);
    dispatchPreviewResponse(
      preview,
      previewResponse(preview, 'huddleway.crm.preview.ready'),
    );
    await fireEvent.input(screen.getByLabelText('App Name'), {
      target: { value: 'Alpha League Draft' },
    });
    await fireEvent.input(screen.getByLabelText('Primary brand color hex value'), {
      target: { value: '#ABCDEF' },
    });

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalled();
    });
    const matchingCall = postMessage.mock.calls
      .map(([payload, targetOrigin]) => ({
        payload: typeof payload === 'string' ? JSON.parse(payload) : payload,
        targetOrigin,
      }))
      .find(({ payload }) =>
        payload?.configuration?.name === 'Alpha League Draft'
        && payload?.configuration?.primaryColor === '#ABCDEF');
    expect(matchingCall).toMatchObject({
      targetOrigin: previewOrigin,
      payload: {
        type: 'huddleway.crm.preview.update',
        tenantId: 'tenant-a',
        configuration: {
          name: 'Alpha League Draft',
          primaryColor: '#ABCDEF',
        },
      },
    });
    expect(screen.getByRole('button', { name: 'Review changes' }).getAttribute('style') || '')
      .not.toContain('#ABCDEF');
    expect(screen.getByLabelText('Primary brand color hex value').getAttribute('style') || '')
      .not.toContain('#ABCDEF');
    expect(appMocks.publishAppConfiguration).not.toHaveBeenCalled();
  });

  it('explains the preserved retired entry limit without changing historical settings', async () => {
    const navigationTabs = [
      { key: 'home', pageId: 'home_page', route: '/', label: 'Home', enabled: true },
      { key: 'teams', pageId: 'teams_page', route: '/teams', label: 'Teams', enabled: true },
      { key: 'events', pageId: 'events_page', route: '/events', label: 'Events', enabled: true },
      { key: 'messaging', pageId: 'board_page', route: '/messaging', label: 'Board', enabled: true },
      { key: 'schedule', pageId: 'schedule_page', route: '/schedule', label: 'Schedule', enabled: true },
      { key: 'staff', pageId: 'staff_page', route: '/staff', label: 'Staff', enabled: true },
    ];
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => ({
      ...configurationSnapshot(tenantId), configuration: {
        ...configurationSnapshot(tenantId).configuration, navigationTabs,
      },
    }));
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.click(await screen.findByRole('button', { name: 'Pages' }));
    expect(screen.getByText('5 of 5 active')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('preserved retired Events setting still uses 1 stored configuration slot');
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();
    await hideTab('Staff');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('4 of 5 active')).toBeVisible();
    await reviewAndPublish();
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      navigationTabs: expect.arrayContaining([navigationTabs[2]]),
    }), expect.any(String), expect.any(String));
  });

  it('renames and hides app tabs through the published navigation contract', async () => {
    let navigationTabs = [
      { key: 'home', pageId: 'home_page', route: '/', label: 'Home', enabled: true },
      { key: 'teams', pageId: 'teams_page', route: '/teams', label: 'Teams', enabled: true },
      { key: 'events', pageId: 'events_page', route: '/events', label: 'Events', enabled: true },
      { key: 'messaging', pageId: 'board_page', route: '/messaging', label: 'Board', enabled: true },
      { key: 'schedule', pageId: 'schedule_page', route: '/schedule', label: 'Schedule', enabled: true },
    ];
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => ({
      ...configurationSnapshot(tenantId),
      configuration: {
        ...configurationSnapshot(tenantId).configuration,
        navigationTabs,
      },
    }));
    appMocks.publishAppConfiguration.mockImplementationOnce(
      async (_tenantId: string, data: { navigationTabs: typeof navigationTabs }) => {
        navigationTabs = data.navigationTabs;
        return publishResult();
      },
    );
    render(TestedMyAppStudio);
    await openAppearanceSettings();

    await fireEvent.click(await screen.findByRole('button', { name: 'Pages' }));
    expect(screen.getByText('4 of 5 active')).toBeVisible();
    expect(screen.getByRole('note', { name: 'Retired Events tab' })).toHaveTextContent('Families use Schedule');
    expect(screen.queryByLabelText('Tab name for Events')).toBeNull();
    expect(screen.queryByRole('button', { name: /(?:Hide|Show|Move) Events/ })).toBeNull();
    await chooseTabAction('Home', 'Change position');
    await fireEvent.change(screen.getByLabelText('Position'), { target: { value: '1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await chooseTabAction('Home', 'Rename');
    await fireEvent.input(screen.getByLabelText('Tab name'), { target: { value: 'Start' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await hideTab('Teams');
    expect(screen.getByText('3 of 5 active')).toBeVisible();
    await reviewAndPublish();

    expect(
      await screen.findByText(
        navigationPublishMessage,
      ),
    ).toBeVisible();
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith(
      'tenant-a',
      expect.objectContaining({
        navigationTabs: expect.arrayContaining([
          expect.objectContaining({ key: 'home', label: 'Start', enabled: true }),
          expect.objectContaining({ key: 'teams', label: 'Teams', enabled: false }),
          { key: 'events', pageId: 'events_page', route: '/events', label: 'Events', enabled: true },
        ]),
      }),
      expect.any(String),
      expect.any(String),
    );
  });

  it('reviews one Teams hub in place of legacy team tabs and offers Scores to any tenant', async () => {
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => ({
      ...configurationSnapshot(tenantId),
      configuration: {
        ...configurationSnapshot(tenantId).configuration,
        navigationTabs: [
          { key: 'home', pageId: 'home_page', route: '/', label: 'Home', enabled: true },
          { key: 'esports', pageId: 'esports_page', route: '/team-esports', label: 'Esports', enabled: true },
          { key: 'robotics', pageId: 'robotics_page', route: '/team-robotics', label: 'Robotics', enabled: true },
          { key: 'schedule', pageId: 'schedule_page', route: '/schedule', label: 'Schedule', enabled: true },
          { key: 'messaging', pageId: 'board_page', route: '/messaging', label: 'Board', enabled: true },
        ],
      },
    }));
    appMocks.componentStudio.mockImplementation(async (tenantId: string) => ({
      tenantId, definitions: [], versions: [],
      pages: [{ id: 'basketball_page', title: 'Basketball', route: '/team-basketball', status: 'published', isVisible: true, components: [] }],
    }));
    render(TestedMyAppStudio);
    await openAppearanceSettings();

    await fireEvent.click(await screen.findByRole('button', { name: 'Pages' }));
    expect(screen.getAllByRole('group', { name: 'Teams tab' })).toHaveLength(1);
    expect(screen.queryByRole('group', { name: 'Esports tab' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Robotics tab' })).toBeNull();
    await waitFor(() => expect(screen.queryByText('Loading published pages…')).toBeNull());
    expect(screen.queryByRole('button', { name: 'Add Basketball tab' })).toBeNull();
    expect(screen.getByText('4 of 5 active')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Add Scores tab' }));
    expect(screen.getByRole('group', { name: 'Scores tab' })).toBeVisible();
    await reviewAndPublish();
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith('tenant-a',
      expect.objectContaining({ navigationTabs: [
        expect.objectContaining({ route: '/' }),
        expect.objectContaining({ route: '/teams', label: 'Teams', enabled: true }),
        expect.objectContaining({ route: '/schedule' }),
        expect.objectContaining({ route: '/messaging' }),
        expect.objectContaining({ route: '/scores', enabled: true }),
      ] }), expect.any(String), expect.any(String));
  });

  it('blocks publication when more than five app tabs are active', async () => {
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => ({
      ...configurationSnapshot(tenantId),
      configuration: {
        ...configurationSnapshot(tenantId).configuration,
        navigationTabs: [
          { key: 'home', pageId: 'home_page', route: '/', label: 'Home', enabled: true },
          { key: 'teams', pageId: 'teams_page', route: '/teams', label: 'Teams', enabled: true },
          { key: 'contact', pageId: 'contact_page', route: '/contact', label: 'Contact', enabled: true },
          { key: 'messaging', pageId: 'board_page', route: '/messaging', label: 'Board', enabled: true },
          { key: 'schedule', pageId: 'schedule_page', route: '/schedule', label: 'Schedule', enabled: true },
          { key: 'staff', pageId: 'staff_page', route: '/staff', label: 'Staff', enabled: true },
        ],
      },
    }));
    render(TestedMyAppStudio);
    await openAppearanceSettings();

    await fireEvent.click(await screen.findByRole('button', { name: 'Pages' }));
    expect(screen.getByText('6 of 5 active')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The app can show up to five tabs.',
    );
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();

    await hideTab('Staff');
    expect(screen.getByText('5 of 5 active')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeEnabled();
  });

  it('adds a published page by drag, reviews its order, and publishes only to the selected tenant', async () => {
    const stored = new Map<string, ReturnType<typeof configurationSnapshot>['configuration']['navigationTabs']>();
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => {
      const snapshot = configurationSnapshot(tenantId);
      snapshot.configuration.navigationTabs = stored.get(tenantId) || snapshot.configuration.navigationTabs;
      return snapshot;
    });
    appMocks.componentStudio.mockImplementation(async (tenantId: string) => ({
      tenantId, definitions: [], versions: [],
      pages: [
        { id: 'resources_page', title: 'Resources', route: '/resources', status: 'published', isVisible: true, components: [] },
        { id: 'contact_page', title: 'Private draft', route: '/contact', status: 'draft', isVisible: true, components: [] },
      ],
    }));
    appMocks.publishAppConfiguration.mockImplementation(async (tenantId, data) => {
      stored.set(tenantId, data.navigationTabs);
      return publishResult();
    });
    render(TestedMyAppStudio);
    await act(async () => { tenants.set('tenant-b'); });
    await openAppearanceSettings();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    const source = await screen.findByRole('group', { name: 'Resources page' });
    expect(within(screen.getByRole('region', { name: 'Available pages' })).queryByText('Private draft')).toBeNull();
    await hideTab('Teams');
    const target = screen.getByRole('group', { name: 'Schedule tab' });
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    await fireEvent.dragStart(source, { dataTransfer });
    await fireEvent.dragOver(target, { dataTransfer });
    await fireEvent.drop(target, { dataTransfer });
    await fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const dialog = screen.getByRole('dialog', { name: 'Publish app changes?' });
    expect(within(dialog).getByText('Beta organization')).toBeVisible();
    const tabs = within(dialog).getByRole('list', { name: 'Tab order after publishing' });
    expect(tabs).toHaveTextContent('ResourcesSchedule');
    await publishReviewedChanges(dialog);
    await screen.findByText(navigationPublishMessage);
    expect([...stored.keys()]).toEqual(['tenant-b']);
    const order = stored.get('tenant-b')!.filter((tab) => tab.enabled).map((tab) => tab.key);
    expect(order.indexOf('resources')).toBe(order.indexOf('schedule') - 1);
    expect(stored.get('tenant-b')).toContainEqual(expect.objectContaining({ key: 'teams', enabled: false }));
  });

  it('lists built-in pages for STEM and publishes Teams beside Scores', async () => {
    const stem = 'stem-it-up-sports';
    const initial = configurationSnapshot(stem);
    let navigationTabs = initial.configuration.navigationTabs;
    appMocks.appConfiguration.mockImplementation(async () => ({
      ...initial, configuration: { ...initial.configuration, navigationTabs },
    }));
    appMocks.publishAppConfiguration.mockImplementation(async (_tenantId, data) => {
      navigationTabs = data.navigationTabs;
      return publishResult();
    });
    await act(async () => { tenants.set(stem); });
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    expect(screen.queryByRole('button', { name: 'Options for Teams' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Options for Scores' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();
    for (const label of ['Teams', 'Resources', 'Staff', 'My Events', 'Account', 'Contact']) {
      expect(await screen.findByRole('button', { name: `Add ${label} tab` })).toBeEnabled();
    }
    await fireEvent.click(screen.getByRole('button', { name: 'Add Teams tab' }));
    expect(screen.getByText('5 of 5 active')).toBeVisible();
    const teams = screen.getByRole('group', { name: 'Teams tab' });
    const available = screen.getByRole('region', { name: 'Available pages' });
    const drag = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
    await fireEvent.dragStart(teams, { dataTransfer: drag });
    await fireEvent.dragOver(available, { dataTransfer: drag });
    expect(within(available).getByText('Drop Teams here to hide it from the draft.')).toBeVisible();
    await fireEvent.drop(available, { dataTransfer: drag });
    expect(within(available).getByRole('group', { name: 'Teams page' })).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Add Teams tab' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Replace a tab with Staff' }));
    await fireEvent.change(screen.getByRole('combobox', { name: 'Tab to replace' }), { target: { value: 'schedule' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Replace tab' }));
    expect(screen.getByRole('group', { name: 'Staff tab' })).toBeVisible();
    await reviewAndPublish();
    await screen.findByText(navigationPublishMessage);
    expect(navigationTabs).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'teams', enabled: true }),
      expect.objectContaining({ key: 'scores', enabled: true }),
      expect.objectContaining({ key: 'staff', enabled: true }),
      expect.objectContaining({ key: 'schedule', enabled: false }),
    ]));
    expect(screen.getByRole('button', { name: 'Options for Teams' })).toBeVisible();
  });

  it('lets a program use its fifth visible slot while keeping the retired entry', async () => {
    const stem = 'stem-it-up-sports';
    appMocks.componentStudio.mockImplementation(async (tenantId: string) => ({
      tenantId, definitions: [], versions: [],
      pages: [{ id: 'resources_page', title: 'Resources', route: '/resources', status: 'published', isVisible: true, components: [] }],
    }));
    await act(async () => { tenants.set(stem); });
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Add Resources tab' }));
    expect(screen.getByText('5 of 5 active')).toBeVisible();
    expect(screen.getByRole('note', { name: 'Retired Events tab' })).toBeVisible();
    await reviewAndPublish();
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith(stem, expect.objectContaining({
      navigationTabs: expect.arrayContaining([
        expect.objectContaining({ key: 'resources', enabled: true }),
        expect.objectContaining({ key: 'events', enabled: false }),
      ]),
    }), expect.any(String), expect.any(String));
  });

  it('reviews only the Scores addition when the retired Events entry gives up its stored slot', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.click(screen.getByRole('button', { name: 'Pages' }));
    await fireEvent.click(await screen.findByRole('button', { name: 'Add Scores tab' }));
    expect(screen.getByText('5 of 5 active')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Review changes' }));
    const review = await screen.findByRole('dialog', { name: 'Publish app changes?' });
    const changes = within(review).getByRole('list', { name: 'Changes families will see' });
    expect(within(changes).getAllByRole('listitem').map(item => item.textContent?.trim()))
      .toEqual(['Add Scores to the app navigation.']);
    const tabOrder = within(review).getByRole('list', { name: 'Tab order after publishing' });
    expect(tabOrder).not.toHaveTextContent('Events');
    await publishReviewedChanges(review);
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledWith('tenant-a', expect.objectContaining({
      navigationTabs: expect.arrayContaining([
        expect.objectContaining({ key: 'scores', enabled: true }),
        expect.objectContaining({ key: 'events', enabled: false }),
      ]),
    }), expect.any(String), expect.any(String));
  });

  it('previews published tabs when navigation editing is explicitly disabled', async () => {
    const scores = { key: 'scores', pageId: 'scores_page', route: '/scores', label: 'Scores', enabled: true };
    const published = configurationSnapshot('tenant-a').configuration.navigationTabs
      .filter(tab => tab.route !== '/events').concat(scores);
    const fetchPublished = vi.fn(async () => Response.json({
      bundle: { tenantId: 'tenant-a', aboveTheFold: { navigation: { tabs: published } } },
    }));
    vi.stubGlobal('fetch', fetchPublished);
    render(TestedMyAppStudio, { allowNavigationEditing: false });
    const preview = await screen.findByTitle('Alpha League mobile app preview') as HTMLIFrameElement;
    const postMessage = vi.spyOn(preview.contentWindow!, 'postMessage');
    dispatchPreviewResponse(preview, previewResponse(preview, 'huddleway.crm.preview.ready'));
    await waitFor(() => expect(postMessage).toHaveBeenCalled());
    expect(JSON.parse(String(postMessage.mock.calls.at(-1)?.[0])).configuration.navigationTabs).toEqual(published);
    expect(fetchPublished).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/public/page-bundle', search: '?tenantId=tenant-a&route=%2F' }),
      expect.objectContaining({ cache: 'no-store' }),
    );
    await openAppearanceSettings();
    expect(screen.queryByRole('button', { name: 'Pages' })).toBeNull();
    expect(appMocks.componentStudio).toHaveBeenCalledTimes(1);
  });

  it('resends the authoritative draft after the selected tenant preview is ready', async () => {
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const preview = await findTenantPreview('Alpha League') as HTMLIFrameElement;
    const postMessage = vi.spyOn(preview.contentWindow!, 'postMessage');

    dispatchPreviewResponse(
      preview,
      previewResponse(preview, 'huddleway.crm.preview.ready'),
    );

    await waitFor(() => {
      expect(postMessage).toHaveBeenCalledWith(
        expect.stringContaining('"name":"Alpha League"'),
        previewOrigin,
      );
    });

    const sentPayload = JSON.parse(String(postMessage.mock.calls.at(-1)?.[0]));
    dispatchPreviewResponse(
      preview,
      previewResponse(
        preview,
        'huddleway.crm.preview.applied',
        sentPayload.revision,
      ),
    );
    await waitFor(() => {
      expect(screen.queryByText('Verifying the exact consumer app…')).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Live consumer app/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Draft synced/)).not.toBeInTheDocument();
  });

  it('locks the reviewed configuration, publishes once, and verifies readback', async () => {
    const pending = deferred<void>();
    appMocks.publishAppConfiguration.mockImplementationOnce(
      async (
        tenantId: string,
        data: { name: string; appStyle?: 'light' | 'dark' | 'system'; glassAppearance?: GlassAppearance },
      ) => {
        await pending.promise;
        configNames.set(tenantId, data.name);
        configStyles.set(tenantId, data.appStyle || 'system');
        if (data.glassAppearance) configGlass.set(tenantId, data.glassAppearance);
        return publishResult();
      },
    );
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    const nameInput = await screen.findByLabelText('App Name');
    expect(screen.getByAltText('Logo preview')).toHaveAttribute(
      'src',
      'https://cdn.example.test/logo.png',
    );
    await fireEvent.input(nameInput, {
      target: { value: 'Alpha League Updated' },
    });
    const publish = screen.getByRole('button', { name: 'Review changes' });
    await fireEvent.click(publish);
    expect(appMocks.publishAppConfiguration).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Publish changes' }));

    expect(appMocks.publishAppConfiguration).toHaveBeenCalledTimes(1);
    expect(nameInput).toBeDisabled();
    expect(screen.getByLabelText('Primary brand color')).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Publishing…' }),
    ).toBeDisabled();
    pending.resolve();

    expect(
      await screen.findByText(
        'App configuration published and reloaded from the server.',
      ),
    ).toBeVisible();
    expect(nameInput).toHaveValue('Alpha League Updated');
    expect(appMocks.appConfiguration).toHaveBeenCalledTimes(2);
  });

  it('accepts canonical lowercase colors in the authoritative readback', async () => {
    let secondaryColor = '#223344';
    appMocks.appConfiguration.mockImplementation(async (tenantId: string) => ({
      ...configurationSnapshot(tenantId),
      configuration: {
        ...configurationSnapshot(tenantId).configuration,
        secondaryColor,
      },
    }));
    appMocks.publishAppConfiguration.mockImplementationOnce(
      async (_tenantId: string, data: { secondaryColor: string }) => {
        secondaryColor = data.secondaryColor.toLowerCase();
        return publishResult();
      },
    );
    render(TestedMyAppStudio);
    await openAppearanceSettings();

    await fireEvent.input(
      await screen.findByLabelText('Secondary brand color hex value'),
      { target: { value: '#AABBCC' } },
    );
    await reviewAndPublish();

    expect(
      await screen.findByText(
        'App configuration published and reloaded from the server.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/server readback did not match/i)).toBeNull();
    expect(screen.getByLabelText('Secondary brand color hex value')).toHaveValue(
      '#aabbcc',
    );
  });

  it('masks publish failures and reuses the same key on unchanged retry', async () => {
    appMocks.publishAppConfiguration.mockRejectedValueOnce(
      new BackendApiError({
        message: 'raw provider detail',
        status: 503,
        code: 'publish_failed',
        requestId: 'publish-support-8',
      }),
    );
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.input(await screen.findByLabelText('App Name'), {
      target: { value: 'Alpha League Retitled' },
    });
    await reviewAndPublish();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'The app configuration could not be published.',
    );
    expect(alert).not.toHaveTextContent('publish-support-8');
    expect(alert).not.toHaveTextContent('raw provider detail');

    await reviewAndPublish();
    await screen.findByText(
      'App configuration published and reloaded from the server.',
    );
    expect(appMocks.publishAppConfiguration).toHaveBeenCalledTimes(2);
    expect(
      appMocks.publishAppConfiguration.mock.calls[1][3],
    ).toBe(appMocks.publishAppConfiguration.mock.calls[0][3]);
  });

  it('rejects a mismatched readback and clears a pending prior tenant publish', async () => {
    appMocks.publishAppConfiguration.mockResolvedValueOnce(publishResult());
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await fireEvent.input(await screen.findByLabelText('App Name'), {
      target: { value: 'Not Persisted' },
    });
    await reviewAndPublish();
    expect(
      await screen.findByText(/server readback did not match/i),
    ).toBeVisible();

    const pending = deferred<ReturnType<typeof publishResult>>();
    appMocks.publishAppConfiguration.mockReturnValueOnce(pending.promise);
    await fireEvent.input(screen.getByLabelText('App Name'), {
      target: { value: 'Pending Tenant A' },
    });
    await reviewAndPublish();
    await act(async () => {
      tenants.set('tenant-b');
    });
    expect(await screen.findByDisplayValue('Beta League')).toBeVisible();
    pending.resolve(publishResult());
    await pending.promise;
    expect(screen.getByLabelText('App Name')).toHaveValue('Beta League');
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeDisabled();
  });

  it('loads a prior published version as an unpublished rollback draft', async () => {
    appMocks.appConfigurationHistory.mockResolvedValue({
      tenantId: 'tenant-a',
      versions: [{
        id: 'tenant-a__00000002',
        configVersion: 2,
        publishedAt: '2026-06-01T12:00:00.000Z',
        publishedBy: 'editor-2',
        auditReason: 'Published reviewed app configuration.',
        configuration: {
          ...configurationSnapshot('tenant-a').configuration,
          name: 'Alpha League Classic',
        },
      }],
      truncated: false,
      requestId: 'history-request',
    });
    render(TestedMyAppStudio);
    await openAppearanceSettings();
    await findTenantPreview('Alpha League');
    await fireEvent.click(screen.getByRole('button', { name: 'Version history' }));

    expect(await screen.findByText('Version 2')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', { name: 'Use as rollback draft' }));
    expect(screen.getByLabelText('App Name')).toHaveValue('Alpha League Classic');
    expect(screen.getByText(
      /Version 2 is loaded as an unpublished rollback draft/,
    )).toBeVisible();
    expect(screen.getByRole('button', { name: 'Review changes' })).toBeEnabled();
  });
});
