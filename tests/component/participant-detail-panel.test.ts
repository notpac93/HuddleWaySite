import { act, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import type { Component } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  participantRelationships: vi.fn(),
  participantInstallmentAgreements: vi.fn(),
  participantTechnicalDetails: vi.fn(),
  previewRosterTransfer: vi.fn(),
  commitRosterTransfer: vi.fn(),
  proposeParticipantInstallmentRevision: vi.fn(),
  rosterPlayerDetails: vi.fn(),
  request: vi.fn(),
}));
vi.mock("../../src/lib/authStore", async () => {
  const { writable } = await import("svelte/store");
  return {
    tenantIdStore: writable("tenant-a"),
    activeTenantRole: writable("owner"),
  };
});
vi.mock("../../src/lib/api/backendClient", () => ({ backendClient: mocks }));
vi.mock("../../src/lib/api/BillingOperationsApi", () => ({
  billingOperationsApi: mocks,
}));

import ParticipantDetailPanel from "../../src/components/crm/roster/ParticipantDetailPanel.svelte";
import { tenantIdStore } from "../../src/lib/authStore";

const Tested = ParticipantDetailPanel as unknown as Component;
const player = {
  id: "registration-secret",
  participantId: "participant-secret",
  name: "Jordan Player",
  imageUrl: null,
  role: "Player",
  status: "Active",
  teamId: null,
  teamIds: [],
  team: "Unassigned",
  email: "family@example.test",
};
const profileResult = {
  tenantId: 'tenant-a', registrationId: player.id, version: 'v1',
  profile: {name: player.name, ageGroup: '12U', grade: '6', guardianName: 'Taylor Player', email: 'family@example.test', phone: '555-0123'},
  additionalContacts: [{role: 'emergency', name: 'Casey Player', relationship: 'Aunt', phone: '555-0124', email: ''}],
  teamIds: ['team-secret'], seasonMemberships: [],
  billing: {totalCents: 25000, paidCents: 15000, remainingCents: 10000, currency: 'USD'},
};

describe("participant detail panel", () => {
  beforeEach(() => {
    tenantIdStore.set('tenant-a');
    mocks.rosterPlayerDetails.mockReset().mockResolvedValue(profileResult);
    mocks.participantRelationships.mockResolvedValue({
      relationships: [
        {
          teamId: "team-secret",
          name: "Falcons",
          division: "12U",
          role: "Player",
          status: "Active",
          availability: "",
        },
      ],
      seasonAssignments: [{teamId: 'team-secret', teamName: 'Falcons', division: '12U', seasonName: 'Winter 2026', seasonStatus: 'active'}],
      options: [{ teamId: "team-secret", name: "Falcons", division: "12U" }],
      canAssign: true,
      assignmentBlockedReason: null,
    });
    mocks.participantInstallmentAgreements.mockResolvedValue([]);
    mocks.participantTechnicalDetails.mockResolvedValue({
      entries: [{ label: "Participant ID", value: "participant-secret" }],
    });
    mocks.previewRosterTransfer.mockResolvedValue({
      changeSetHash: "a".repeat(64),
      registrationIds: [player.id],
      destinationTeamId: null,
    });
    mocks.commitRosterTransfer.mockResolvedValue({
      preview: { addCount: 0, removeCount: 1, noOpCount: 0 },
    });
    mocks.proposeParticipantInstallmentRevision.mockResolvedValue({});
  });

  it('shows contacts and assignments first and opens billing on demand', async () => {
    render(Tested, {player});
    expect(await screen.findByText('Taylor Player')).toBeVisible();
    expect(await screen.findByText('Winter 2026')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Call 555-0123' })).toHaveAttribute('href', 'tel:5550123');
    expect(screen.getByText('$100.00')).not.toBeVisible();
    const emergency = screen.getByRole('button', {name: 'Emergency contact'});
    expect(emergency).toHaveAttribute('aria-expanded', 'false');
    await fireEvent.click(emergency);
    expect(screen.getByText('Casey Player')).toBeVisible();
    await fireEvent.click(screen.getByRole('button', {name: 'Registration & billing'}));
    expect(screen.getByText('$100.00')).toBeVisible();
  });

  it('shows one detail section at a time and keeps the staged team change', async () => {
    render(Tested, { player });
    const assignment = await screen.findByRole('button', { name: 'Change team assignment' });
    const billing = screen.getByRole('button', { name: 'Registration & billing' });
    await fireEvent.click(assignment);
    await fireEvent.change(screen.getByLabelText('Stage a team change'), { target: { value: 'unassigned' } });
    await fireEvent.click(billing);
    expect(assignment).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Staged: Unassigned. Nothing changes until Publish.')).not.toBeVisible();
    await fireEvent.click(assignment);
    expect(billing).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText('Stage a team change')).toHaveValue('unassigned');
    expect(screen.getByText('Staged: Unassigned. Nothing changes until Publish.')).toBeVisible();
    expect(mocks.previewRosterTransfer).not.toHaveBeenCalled();
  });

  it('does not render a profile response from the previous organization', async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.rosterPlayerDetails.mockReturnValue(new Promise(r => resolve = r));
    render(Tested, {player});
    await act(async () => { tenantIdStore.set('tenant-b'); resolve(profileResult); });
    expect(screen.queryByText('Taylor Player')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens linked game stats from the roster player', async () => {
    mocks.request.mockResolvedValue({ tenantId: 'tenant-a', truncated: false, games: [
      { boardId: 'game-one', title: 'Season opener', team: 'Falcons', division: '12U', points: 7, date: null, status: 'final' },
    ] });
    render(Tested, { player });
    await fireEvent.click(screen.getByRole('button', { name: 'Stats' }));
    expect(await screen.findByText('Season opener')).toBeVisible();
    expect(screen.getByText('7 points')).toBeVisible();
    expect(mocks.request).toHaveBeenCalledWith('/admin/live-score-roster/stats', { query: { tenantId: 'tenant-a', registrationId: player.id, participantId: player.participantId } });
  });

  it("keeps identifiers hidden until an owner explicitly opens them", async () => {
    render(Tested, { player });
    expect(await screen.findByText("Falcons")).toBeVisible();
    expect(screen.queryByText("participant-secret")).toBeNull();
    await fireEvent.click(
      screen.getByRole("button", { name: "Open technical details" }),
    );
    expect(await screen.findByText("participant-secret")).toBeVisible();
  });

  it("reverts locally and publishes only through preview then commit", async () => {
    render(Tested, { player });
    await screen.findByText("Falcons");
    await fireEvent.click(screen.getByRole('button', {name: 'Change team assignment'}));
    const select = screen.getByLabelText("Stage a team change");
    await fireEvent.change(select, { target: { value: "unassigned" } });
    await fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(mocks.previewRosterTransfer).not.toHaveBeenCalled();
    expect(mocks.commitRosterTransfer).not.toHaveBeenCalled();
    await fireEvent.change(select, { target: { value: "unassigned" } });
    await fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => {
      expect(mocks.previewRosterTransfer).toHaveBeenCalledTimes(1);
      expect(mocks.commitRosterTransfer).toHaveBeenCalledTimes(1);
    });
  });

  it("proposes participant-specific future payment changes", async () => {
    mocks.participantInstallmentAgreements.mockResolvedValueOnce([
      {
        id: "agreement-secret",
        offering: { label: "Fall season" },
        terms: { currency: "USD" },
        revision: 2,
        status: "active",
        providerSyncState: "confirmed",
        billingRecoveryState: null,
        pendingRevision: null,
        installments: [
          {
            number: 1,
            amountCents: 33334,
            dueAt: "2026-11-15T17:00:00.000Z",
            dueDate: "2026-11-15",
            dueDateLabel: "Nov 15, 2026",
            status: "pending",
          },
        ],
      },
    ]);
    render(Tested, { player });
    await fireEvent.click(screen.getByRole('button', {name: 'Registration & billing'}));
    await fireEvent.click(
      await screen.findByRole("button", { name: "Manage future payments" }),
    );
    await fireEvent.input(screen.getByLabelText("Payment 1"), {
      target: { value: "300.00" },
    });
    await fireEvent.input(screen.getByLabelText("Reason"), {
      target: { value: "Approved family accommodation." },
    });
    await fireEvent.click(screen.getByRole("button", { name: "Save change" }));
    expect(mocks.proposeParticipantInstallmentRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        participantId: "participant-secret",
        agreementId: "agreement-secret",
        data: expect.objectContaining({
          expectedRevision: 2,
          action: "replace_future",
          futureInstallments: [{ amountCents: 30000, dueDate: "2026-11-15" }],
        }),
      }),
    );
  });
});
