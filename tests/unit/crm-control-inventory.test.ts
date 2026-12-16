import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const crmRoot = join(process.cwd(), 'src/components/crm');
const nativeControls = new Set(['button', 'a', 'input', 'select', 'textarea']);

const reviewedControlCounts: Record<string, number> = {
  "ActivityManager.svelte": 13,
  "AdminIssueReport.svelte": 7,
  "AdminMoreScreen.svelte": 4,
  "AdminQuickAccess.svelte": 2,
  "CommunicationsManager.svelte": 25,
  "ConsumerAdminInbox.svelte": 16,
  "CrmApp.svelte": 4,
  "CrmBreadcrumbs.svelte": 1,
  "CrmPortalScope.svelte": 2,
  "CrmShell.svelte": 24,
  "DataTable.svelte": 13,
  "DocumentsManager.svelte": 14,
  "EventScheduler.svelte": 23,
  "FinancialOperationsWorkspace.svelte": 18,
  "GlobalDashboard.svelte": 9,
  "GlobalSearch.svelte": 5,
  "InviteStaffModal.svelte": 8,
  "LiveScoresWorkspace.svelte": 11,
  "Login.svelte": 15,
  "MediaManager.svelte": 28,
  "MyAppStudio.svelte": 9,
  "SettingsManager.svelte": 13,
  "SetupWorkflow.svelte": 11,
  "StaffManager.svelte": 19,
  "TeamsManager.svelte": 15,
  "TenantOperations.svelte": 10,
  "app-studio/AppStudioTools.svelte": 0,
  "app-studio/BrandingControls.svelte": 7,
  "app-studio/BrandingPanel.svelte": 1,
  "app-studio/CanvasEditingToolbar.svelte": 10,
  "app-studio/ComponentEditor.svelte": 10,
  "app-studio/ComponentLayoutHistory.svelte": 3,
  "app-studio/ComponentLibrary.svelte": 3,
  "app-studio/ComponentOutline.svelte": 8,
  "app-studio/ComponentPlacement.svelte": 1,
  "app-studio/ComponentThumbnail.svelte": 0,
  "app-studio/ComponentsStudio.svelte": 15,
  "app-studio/GlassAppearanceControls.svelte": 4,
  "app-studio/NavigationPanel.svelte": 13,
  "app-studio/SharedSectionEditor.svelte": 2,
  "app-studio/StructuredCollectionEditor.svelte": 7,
  "app-studio/VersionHistoryPanel.svelte": 2,
  "app/AppPreviewFrame.svelte": 1,
  "app/AppPublishReview.svelte": 3,
  "billing/BillingPackagesWorkspace.svelte": 20,
  "billing/EventPaymentTermsEditor.svelte": 5,
  "billing/FinancialAdministration.svelte": 30,
  "billing/FinancialExportDialog.svelte": 9,
  "billing/FinancialInstallmentActions.svelte": 7,
  "billing/FinancialQuickActions.svelte": 1,
  "billing/FinancialPaymentSummary.svelte": 2,
  "billing/FinancialSummaryBreakdown.svelte": 2,
  "billing/FinancialRecordActions.svelte": 20,
  "documents/DocumentEditor.svelte": 11,
  "events/CreateEventForm.svelte": 13,
  "events/DuplicateEventModal.svelte": 2,
  "events/EditEventModal.svelte": 15,
  "events/EventBatchPublishReview.svelte": 3,
  "events/EventCreationPreview.svelte": 1,
  "events/EventCsvImport.svelte": 7,
  "events/EventEditDetail.svelte": 2,
  "events/EventFilters.svelte": 7,
  "events/EventRecurrenceEditor.svelte": 5,
  "events/EventRegistrantsModal.svelte": 2,
  "events/RecurrenceSelector.svelte": 9,
  "events/RegistrationMethodPicker.svelte": 2,
  "events/ScheduleDatePicker.svelte": 3,
  "events/ScheduleOccurrenceEditor.svelte": 8,
  "events/ScheduleDraftForm.svelte": 0,
  "events/ScheduleTimeSlots.svelte": 4,
  "live-scores/CopiedDivisionResults.svelte": 1,
  "live-scores/DivisionChallengeResults.svelte": 0,
  "live-scores/GameDivisionRoster.svelte": 8,
  "live-scores/LiveScoreControl.svelte": 8,
  "live-scores/LiveScoreSetup.svelte": 20,
  "live-scores/NewLiveScoreGame.svelte": 17,
  "live-scores/RemoveScoreTeam.svelte": 2,
  "live-scores/ScoreEventDialog.svelte": 1,
  "live-scores/ScoreEventImport.svelte": 4,
  "live-scores/ScoreRosterPicker.svelte": 8,
  "live-scores/ScoreTeamPlayers.svelte": 5,
  "messages/AnnouncementPublishReview.svelte": 4,
  "messages/CompactAnnouncementComposer.svelte": 14,
  "messages/CompactMessageComposer.svelte": 15,
  "messages/DirectMessageComposer.svelte": 7,
  "messages/EmailSendReview.svelte": 6,
  "messages/MessageAudienceTools.svelte": 13,
  "messages/MessageLaunchTile.svelte": 1,
  "messages/SentMessageList.svelte": 7,
  "registration/ConsumerRegistrationPreview.svelte": 4,
  "registration/CreateRegistrationForm.svelte": 1,
  "registration/FormsTable.svelte": 0,
  "registration/RegistrationDetail.svelte": 12,
  "registration/RegistrationFormDesigner.svelte": 22,
  "registration/RegistrationFormFields.svelte": 3,
  "registration/RegistrationFormList.svelte": 1,
  "registration/RegistrationLifecycleReview.svelte": 5,
  "registration/RegistrationManager.svelte": 7,
  "registration/SavedFormLibrary.svelte": 3,
  "roster/CompactRoster.svelte": 12,
  "roster/ImportCsv.svelte": 2,
  "roster/ParticipantDetailPanel.svelte": 16,
  "roster/PlayerTable.svelte": 13,
  "roster/RosterDetailDisclosure.svelte": 1,
  "roster/RosterManager.svelte": 3,
  "roster/RosterParticipantEntry.svelte": 8,
  "roster/RosterPlayerEditor.svelte": 17,
  "roster/RosterPlayerOverview.svelte": 2,
  "roster/RosterPlayerStats.svelte": 2,
  "roster/TeamTable.svelte": 5,
  "seasons/CreateSeasonModal.svelte": 6,
  "seasons/EditSeasonModal.svelte": 6,
  "seasons/LinkEventModal.svelte": 7,
  "seasons/ParticipantNamesStatus.svelte": 1,
  "seasons/SeasonDetail.svelte": 16,
  "seasons/SeasonsManager.svelte": 10,
  "teams/CreateTeamForm.svelte": 8,
  "teams/TeamCsvImport.svelte": 14,
  "ui/AdminFormDialog.svelte": 3,
  "ui/BrandedWorkspace.svelte": 0,
  "ui/ChangeReceipt.svelte": 2,
  "ui/CrmLogo.svelte": 0,
  "ui/DetailDrawer.svelte": 2,
  "ui/EmptyState.svelte": 2,
  "ui/FilterBar.svelte": 2,
  "ui/FilterDisclosure.svelte": 0,
  "ui/Icon.svelte": 0,
  "ui/ImageFilePicker.svelte": 5,
  "ui/LoadingState.svelte": 0,
  "ui/PageHeader.svelte": 0,
  "ui/PortalExperienceCatalog.svelte": 5,
  "ui/RecordItem.svelte": 0,
  "ui/RecordToolbar.svelte": 1,
  "ui/SectionEyebrow.svelte": 1,
  "ui/SelectChevron.svelte": 0,
  "ui/StatusButton.svelte": 1,
  "ui/StatusNotice.svelte": 1,
  "ui/SuccessToast.svelte": 1
};

function componentFiles(directory = crmRoot): string[] {
  return readdirSync(directory)
    .flatMap((entry) => {
      const absolute = join(directory, entry);
      return statSync(absolute).isDirectory()
        ? componentFiles(absolute)
        : absolute.endsWith('.svelte')
          ? [absolute]
          : [];
    })
    .sort();
}

function walk(node: unknown, visit: (candidate: any) => void) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value === 'object' && value !== node) walk(value, visit);
  }
}

const handledFormSubmits = new WeakSet<object>();

function inspectControls(source: string) {
  const parsed = parse(source);
  const controls: any[] = [];
  walk(parsed.html, (node) => {
    if (node.type === 'Element' && nativeControls.has(node.name)) controls.push(node);
    if (node.type === 'Element' && node.name === 'form'
      && node.attributes.some((attribute: any) => attribute.type === 'EventHandler' && attribute.name === 'submit')) {
      walk(node, (child) => {
        if (child.type === 'Element' && child.name === 'button'
          && child.attributes.some((attribute: any) => attribute.type === 'Attribute' && attribute.name === 'type'
            && attribute.value?.[0]?.data === 'submit')) handledFormSubmits.add(child);
      });
    }
  });
  return controls;
}

function hasRealDisposition(control: any) {
  return handledFormSubmits.has(control) || control.attributes.some((attribute: any) =>
    attribute.type === 'EventHandler'
    || attribute.type === 'Binding'
    || (
      attribute.type === 'Attribute'
      && ['href', 'disabled', 'readonly'].includes(attribute.name)
    ),
  );
}

function localSvelteImports(file: string) {
  const source = readFileSync(file, 'utf8');
  const imports = [
    ...source.matchAll(
      /(?:from\s*|import\s*\()\s*['"]([^'"]+\.svelte)['"]/g,
    ),
  ];
  return imports
    .map((match) => resolve(dirname(file), match[1]))
    .filter((candidate) => candidate.startsWith(crmRoot) && existsSync(candidate));
}

describe('exhaustive CRM control inventory', () => {
  it('recognizes submit controls only when their form handles submission', () => {
    expect(hasRealDisposition(inspectControls('<form on:submit={save}><button type="submit">Save</button></form>')[0])).toBe(true);
    expect(hasRealDisposition(inspectControls('<form><button type="submit">Save</button></form>')[0])).toBe(false);
  });
  it('keeps every canonical Svelte component in the reviewed inventory', () => {
    const actual = Object.fromEntries(
      componentFiles().map((file) => {
        const source = readFileSync(file, 'utf8');
        return [relative(crmRoot, file), inspectControls(source).length];
      }),
    );

    expect(actual).toEqual(reviewedControlCounts);
    expect(Object.values(actual).reduce((sum, count) => sum + count, 0)).toBe(973);
  });

  it('keeps every inventoried CRM component reachable from a production entry point', () => {
    const roots = [
      join(crmRoot, 'CrmApp.svelte'),
      join(crmRoot, 'SetupWorkflow.svelte'),
    ];
    const reachable = new Set<string>();
    const pending = [...roots];
    while (pending.length > 0) {
      const file = pending.pop()!;
      if (reachable.has(file)) continue;
      reachable.add(file);
      pending.push(...localSvelteImports(file));
    }

    const orphaned = componentFiles()
      .filter((file) => !reachable.has(file))
      .map((file) => relative(crmRoot, file));
    expect(orphaned).toEqual([]);
  });

  it('does not expose a native control without a handler, binding, link, or explicit disabled/read-only disposition', () => {
    const failures = componentFiles().flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return inspectControls(source)
        .filter((control) => !hasRealDisposition(control))
        .map((control) => ({
          file: relative(crmRoot, file),
          line: source.slice(0, control.start).split('\n').length,
          tag: control.name,
        }));
    });

    expect(failures).toEqual([]);
  });

  it('rejects known placeholder and no-op UI language throughout the component tree', () => {
    const forbidden = [
      /href\s*=\s*["']#["']/i,
      /coming soon/i,
      /functionality would/i,
      /sample action button/i,
      /show teams report/i,
      /manage columns/i,
      /manage packages/i,
      /need help\?/i,
      /actions\s*▾/i,
      />\s*25 per page\s*</i,
    ];
    const failures = componentFiles().flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return forbidden
        .filter((pattern) => pattern.test(source))
        .map((pattern) => `${relative(crmRoot, file)}: ${pattern}`);
    });

    expect(failures).toEqual([]);
  });
});
