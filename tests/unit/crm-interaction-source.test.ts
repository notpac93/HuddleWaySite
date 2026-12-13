import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const crmRoot = join(process.cwd(), 'src/components/crm');
const crmStyles = readFileSync(
  join(process.cwd(), 'src/styles/crm.css'),
  'utf8',
);

function source(relativePath: string) {
  return readFileSync(join(crmRoot, relativePath), 'utf8');
}

describe('CRM interaction hardening source evidence', () => {
  it('uses truthful media search and subscription error states', () => {
    const media = source('MediaManager.svelte');

    expect(media).not.toMatch(/\balert\s*\(/);
    expect(media).toContain('Media name unavailable');
    expect(media).toContain("media.category || 'Uncategorized'");
    expect(media).toContain('Search media files');
    expect(media).toContain("mediaLoadState = 'error'");
    expect(media).toContain('role="alert"');
  });

  it('names tab actions and exposes the tab options menu state', () => {
    const studio = source('MyAppStudio.svelte');
    const navigation = source('app-studio/NavigationPanel.svelte');

    expect(navigation).toContain("aria-label={'Options for ' + tab.label}");
    expect(navigation).toContain('aria-expanded={menu === tab.key}');
    expect(navigation).toContain("aria-label={'Hide ' + tab.label + ' tab'}");
    expect(navigation).toContain("'Add ' + tab.label + ' tab'");
    expect(navigation).not.toContain('Route: {tab.route}');
    expect(studio).toContain('<AppPreviewFrame immersive');
    expect(studio).not.toContain('background-size: 20px 20px');
  });

  it('keeps every CRM modal panel above its backdrop', () => {
    const modalComponents = [
      'CrmShell.svelte',
      'GlobalSearch.svelte',
      'InviteStaffModal.svelte',
      'events/CreateEventForm.svelte',
      'events/DuplicateEventModal.svelte',
      'events/EditEventModal.svelte',
      'events/EventRegistrantsModal.svelte',
      'registration/CreateRegistrationForm.svelte',
      'seasons/LinkEventModal.svelte',
      'teams/CreateTeamForm.svelte',
    ];

    const failures = modalComponents.filter((component) => {
      const componentSource = source(component);
      if (['events/CreateEventForm.svelte', 'events/DuplicateEventModal.svelte'].includes(component)) {
        expect(componentSource).toContain('<AdminFormDialog');
        expect(source('ui/AdminFormDialog.svelte')).toContain('class="crm-ui-backdrop"');
        expect(source('ui/admin-form-dialog.css')).toMatch(/\.admin-form-panel\s*\{[^}]*position:\s*relative[^}]*z-index:\s*1/);
        return false;
      }
      if (component === 'events/EditEventModal.svelte') {
        expect(componentSource).toContain('class="crm-ui-backdrop"');
        expect(componentSource).toMatch(/\.event-edit-panel\{[^}]*position:relative[^}]*z-index:1/);
        return false;
      }
      if (component === 'teams/CreateTeamForm.svelte') {
        expect(componentSource).toMatch(/\.team-editor-backdrop[^}]*position:fixed/);
        expect(componentSource).toMatch(/\.team-editor\{[^}]*position:relative[^}]*z-index:10/);
        return false;
      }
      if (component === 'InviteStaffModal.svelte') {
        expect(componentSource).toContain('class="crm-ui-backdrop"');
        expect(componentSource).toContain('staff-invite-card crm-auth-card relative z-10');
        return false;
      }
      const hasBackdrop = componentSource.match(
        /<button[^>]*class="(?:crm-ui-backdrop|fixed inset-0 z-0 [^"]*bg-gray-500)/,
      );
      return !hasBackdrop
        || !componentSource.match(
          /class="(?:crm-ui-modal-panel-lg|crm-ui-event-(?:create|duplicate|edit)-panel|crm-ui-shell-(?:mobile-drawer|logout-panel)|relative z-10 [^"]*(?:bg-white|crm-modal-surface))/,
        );
    });

    expect(failures).toEqual([]);
    for (const component of [
      'AdminIssueReport.svelte',
      'roster/RosterParticipantEntry.svelte',
      'seasons/CreateSeasonModal.svelte',
      'seasons/EditSeasonModal.svelte',
    ]) {
      expect(source(component)).toContain('<AdminFormDialog');
    }
    expect(source('ui/AdminFormDialog.svelte')).toContain('use:modalFocus');
    expect(crmStyles).toMatch(
      /\.crm-ui-backdrop\s*\{\s*@apply fixed inset-0 z-0 [^}]*background-color: var\(--crm-modal-scrim/,
    );
    expect(crmStyles).toMatch(
      /\.crm-ui-modal-root\s*\{\s*@apply fixed inset-0 z-\[100\] overflow-y-auto/,
    );
    expect(source('CrmShell.svelte')).toContain('relative z-50');
    expect(crmStyles).toMatch(
      /\.crm-ui-modal-panel-lg\s*\{\s*@apply relative z-10 [^}]*bg-white/,
    );
    for (const modal of ['create', 'duplicate', 'edit']) {
      expect(crmStyles).toMatch(
        new RegExp(`\\.crm-ui-event-${modal}-panel\\s*\\{\\s*@apply relative z-10 [^}]*bg-white`),
      );
    }
    for (const panel of ['mobile-drawer', 'logout-panel']) {
      expect(crmStyles).toMatch(
        new RegExp(`\\.crm-ui-shell-${panel}\\s*\\{\\s*@apply relative z-10 `),
      );
    }
    for (const component of modalComponents) {
      const modal = ['events/CreateEventForm.svelte', 'events/DuplicateEventModal.svelte'].includes(component)
        ? 'ui/AdminFormDialog.svelte'
        : component;
      expect(source(modal)).toContain('use:modalFocus');
    }
  });

  it('uses real result buttons and preserves the selected search result ID', () => {
    const search = source('GlobalSearch.svelte');
    const shell = source('CrmShell.svelte');

    expect(search.match(/<button type="button"[^>]+class="flex w-full/g)).toHaveLength(3);
    expect(search).not.toMatch(/<li[^>]+on:click/);
    expect(shell).toContain('export let activeResultId: string | null = null;');
    expect(shell).toContain('activeResultId = event.detail.id;');
  });
});
