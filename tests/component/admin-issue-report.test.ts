import { act, fireEvent, render, waitFor, within } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ request: vi.fn(), native: vi.fn(() => false) }));

vi.mock('../../src/lib/firebase', () => ({ auth: {} }));
vi.mock('firebase/auth', () => ({ signOut: vi.fn() }));
vi.mock('../../src/lib/api/backendClient', () => ({
  backendClient: { request: mocks.request, crmTenantBranding: vi.fn() },
}));
vi.mock('../../src/lib/authStore', async () => {
  const { writable } = await import('svelte/store');
  return {
    tenantIdStore: writable<string | null>('tenant-a'),
    availableTenants: writable<string[]>(['tenant-a']),
    tenantNamesStore: writable<Record<string, string>>({}),
  };
});
vi.mock('../../src/lib/crm/nativeWorkspaceContext', () => ({
  isTrustedNativeWorkspaceContext: mocks.native,
}));

import CrmShell from '../../src/components/crm/CrmShell.svelte';

const TestShell = CrmShell as unknown as Component<{ canReportIssue: boolean }>;
const nativeShake = () => {
  window.dispatchEvent(new Event('huddleway:open-issue-report'));
};

describe('owner issue reporting', () => {
  beforeEach(() => {
    mocks.native.mockReturnValue(false);
    mocks.request.mockResolvedValue({ success: true });
  });

  it('sends a report from the sidebar with both optional fields blank', async () => {
    const ui = render(TestShell, { canReportIssue: true });
    await fireEvent.click(ui.getByRole('button', { name: 'Report an issue' }));
    const dialog = within(await ui.findByRole('dialog'));
    const details = dialog.getByLabelText('Issue or suggestion (required)');
    await fireEvent.input(details, { target: { value: '   ' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Send report' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Enter an issue or suggestion.');
    await fireEvent.input(details, { target: { value: ' Keep my team selected. ' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(dialog.getByRole('heading', { name: 'Report sent' })).toBeVisible());
    expect(mocks.request).toHaveBeenCalledWith('/admin/issue-reports', {
      method: 'POST',
      body: { tenantId: 'tenant-a', details: 'Keep my team selected.' },
    });
    await fireEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(ui.queryByRole('dialog')).toBeNull();
  });

  it('opens the same form from a trusted native shake and preserves the draft after a failed send', async () => {
    mocks.native.mockReturnValue(true);
    const ui = render(TestShell, { canReportIssue: true });
    await act(nativeShake);
    const dialog = within(await ui.findByRole('dialog'));
    const details = dialog.getByLabelText('Issue or suggestion (required)');
    await fireEvent.input(details, { target: { value: 'A missing event' } });
    await fireEvent.input(dialog.getByLabelText('Email (optional)'), { target: { value: 'owner@example.com' } });
    await fireEvent.input(dialog.getByLabelText('Program or organization (optional)'), { target: { value: 'My program' } });
    await act(nativeShake);
    expect(ui.getAllByRole('dialog')).toHaveLength(1);
    mocks.request.mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.click(dialog.getByRole('button', { name: 'Send report' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Could not send the report.');
    expect(details).toHaveValue('A missing event');
    await fireEvent.click(dialog.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(dialog.getByRole('heading', { name: 'Report sent' })).toBeVisible());
    expect(mocks.request).toHaveBeenCalledWith('/admin/issue-reports', {
      method: 'POST',
      body: { tenantId: 'tenant-a', details: 'A missing event', email: 'owner@example.com', organization: 'My program' },
    });
  });

  it('ignores browser-generated shake events and hides the report for non-owners', async () => {
    const ui = render(TestShell, { canReportIssue: true });
    await act(nativeShake);
    expect(ui.queryByRole('dialog')).toBeNull();
    await ui.rerender({ canReportIssue: false });
    mocks.native.mockReturnValue(true);
    await act(nativeShake);
    expect(ui.queryByRole('button', { name: 'Report an issue' })).toBeNull();
    expect(ui.queryByRole('dialog')).toBeNull();
  });

  it('previews a native screenshot and lets the owner remove it before sending', async () => {
    mocks.native.mockReturnValue(true);
    const ui = render(TestShell, { canReportIssue: true });
    const screenshot = '/9j/4P/Z';
    expect(window.huddlewayCanCaptureIssueReport?.('another-tenant')).toBe(false);
    expect(window.huddlewayCanCaptureIssueReport?.('tenant-a')).toBe(true);
    await act(() => {
      window.dispatchEvent(new CustomEvent('huddleway:open-issue-report', {
        detail: { tenantId: 'tenant-a', screenshot },
      }));
    });
    const dialog = within(await ui.findByRole('dialog', { name: 'Report an issue' }));
    expect(dialog.getByRole('img')).toHaveAttribute('src', `data:image/jpeg;base64,${screenshot}`);
    expect(window.huddlewayCanCaptureIssueReport?.('tenant-a')).toBe(false);
    await fireEvent.click(dialog.getByRole('button', { name: 'Remove screenshot' }));
    expect(dialog.queryByRole('img')).toBeNull();
    await fireEvent.input(dialog.getByLabelText('Issue or suggestion (required)'), { target: { value: 'Schedule issue' } });
    await fireEvent.click(dialog.getByRole('button', { name: 'Send report' }));
    expect(mocks.request).toHaveBeenCalledWith('/admin/issue-reports', {
      method: 'POST',
      body: { tenantId: 'tenant-a', details: 'Schedule issue' },
    });
  });
});
