import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import type { Component } from "svelte";
import type { Writable } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const accountCapability = vi.hoisted(() => vi.fn());
vi.mock("../../src/lib/crm/nativeWorkspaceContext", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/lib/crm/nativeWorkspaceContext")>(),
  canOpenNativeAccountManagement: accountCapability,
}));

vi.mock("../../src/lib/firebase", () => ({
  appCheck: null,
  auth: {},
  db: {},
  firebaseEnvironment: { config: { projectId: "huddleway-dev" } },
}));

vi.mock("../../src/lib/api/backendClient", () => ({
  backendClient: {
    stripeConnectRefresh: vi.fn(),
  },
}));

vi.mock("../../src/lib/authStore", async () => {
  const { writable } = await import("svelte/store");
  return {
    activeTenantRole: writable("viewer"),
    authErrorStore: writable(null),
    availableTenants: writable(["tenant-viewer"]),
    canViewTenantOperationsStore: writable(false),
    isAuthLoading: writable(false),
    tenantIdStore: writable("tenant-viewer"),
    tenantNamesStore: writable({ "tenant-viewer": "Viewer Club" }),
    tenantOperationsRoleStore: writable(null),
    userStore: writable({ uid: "viewer-user" }),
  };
});

vi.mock("../../src/lib/services/DataStore", async () => {
  const { writable } = await import("svelte/store");
  const healthyScope = {
    limit: 500,
    truncated: false,
    loading: false,
    error: "",
    permissionDenied: false,
  };
  return {
    dashboardOperationalCountScope: writable({
      loading: false,
      registrations: 0,
      teams: 0,
      events: 0,
      error: "",
    }),
    eventsStore: writable([]),
    eventsProjectionScope: writable({ ...healthyScope }),
    financialProjectionScope: writable({
      error: "",
      lastRefreshedAt: null,
      limitPerCollection: 500,
      truncated: { transactions: false },
    }),
    registrationsStore: writable([]),
    registrationsProjectionScope: writable({ ...healthyScope }),
    teamsStore: writable([]),
    teamsProjectionScope: writable({ ...healthyScope }),
    transactionsStore: writable([]),
  };
});

vi.mock("firebase/auth", () => ({
  signOut: vi.fn(),
}));

vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => ({})),
  onSnapshot: vi.fn(() => () => {}),
}));

import {
  activeTenantRole,
  authErrorStore,
  availableTenants,
  canViewTenantOperationsStore,
  isAuthLoading,
  tenantIdStore,
  tenantNamesStore,
  tenantOperationsRoleStore,
  userStore,
} from "../../src/lib/authStore";
import CrmApp from "../../src/components/crm/CrmApp.svelte";
import { backendClient } from "../../src/lib/api/backendClient";
import {
  readCrmContext,
  writeCrmContext,
} from "../../src/lib/crm/crmContextPersistence";

const TestedCrmApp = CrmApp as unknown as Component;
const role = activeTenantRole as Writable<string | null>;
const authError = authErrorStore as Writable<string | null>;
const tenants = tenantIdStore as Writable<string | null>;
const tenantChoices = availableTenants as Writable<string[]>;
const tenantNames = tenantNamesStore as Writable<Record<string, string>>;
const canViewTenantOperations =
  canViewTenantOperationsStore as Writable<boolean>;
const tenantOperationsRole = tenantOperationsRoleStore as Writable<
  string | null
>;
const user = userStore as Writable<any>;
const authLoading = isAuthLoading as Writable<boolean>;

describe("CrmApp authentication, role, module, and tenant boundaries", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    vi.mocked(backendClient.stripeConnectRefresh).mockReset();
    accountCapability.mockReturnValue(false);
    localStorage.clear();
    window.history.replaceState({}, "", "/admin/?release=test");
    role.set("viewer");
    authError.set(null);
    tenantChoices.set(["tenant-viewer"]);
    tenantNames.set({ "tenant-viewer": "Viewer Club" });
    canViewTenantOperations.set(false);
    tenantOperationsRole.set(null);
    tenants.set("tenant-viewer");
    user.set({
      uid: "viewer-user",
      emailVerified: true,
    });
    authLoading.set(false);
  });

  it('mounts mobile quick access only after existing account and tenant gates pass', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    })));
    authLoading.set(true);
    const view = render(TestedCrmApp);
    expect(screen.queryByRole('navigation', { name: 'Admin quick access' })).toBeNull();

    authLoading.set(false);
    user.set(null);
    await view.rerender({});
    expect(screen.queryByRole('navigation', { name: 'Admin quick access' })).toBeNull();
    expect(view.container.querySelector('.crm-auth-shell')).not.toBeNull();

    user.set({ uid: 'viewer-user', emailVerified: true });
    tenants.set(null);
    role.set(null);
    await view.rerender({});
    expect(screen.getByRole('heading', { name: 'Organization setup is managed by HuddleWay' })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Admin quick access' })).toBeNull();

    tenants.set('tenant-viewer');
    role.set('viewer');
    const nav = within(await screen.findByRole('navigation', { name: 'Admin quick access' }));
    expect(nav.getByRole('button', { name: 'Dashboard' })).toBeVisible();
    expect(nav.queryByRole('button', { name: 'My App' })).toBeNull();
    expect(nav.queryByRole('button', { name: 'Messages' })).toBeNull();

    authError.set('Access could not be verified.');
    await view.rerender({});
    expect(screen.queryByRole('navigation', { name: 'Admin quick access' })).toBeNull();
  });

  it("shows an actionable error when secure Stripe re-entry expires", async () => {
    role.set("owner");
    user.set({ uid: "owner-user", emailVerified: true });
    window.history.replaceState(
      {},
      "",
      "/admin/?release=test&stripeConnectRefresh=1#stripeConnectHandoff=opaque-stage-handoff",
    );
    vi.mocked(backendClient.stripeConnectRefresh).mockRejectedValue(
      new Error("Stripe refresh re-entry was already used or expired."),
    );

    render(TestedCrmApp);

    expect(
      await screen.findByRole("heading", { name: "Stripe setup needs attention" }),
    ).toBeVisible();
    expect(
      screen.getByText(/Reopen Connect Stripe to start a new secure setup link/),
    ).toBeVisible();
    expect(backendClient.stripeConnectRefresh).toHaveBeenCalledTimes(1);
    expect(backendClient.stripeConnectRefresh).toHaveBeenCalledWith(
      "opaque-stage-handoff",
    );
    expect(
      new URL(window.location.href).searchParams.has("stripeConnectRefresh"),
    ).toBe(false);
    expect(window.location.hash).not.toContain("opaque-stage-handoff");
  });

  it("loads a read-only Dashboard and does not expose mutation modules or quick actions", async () => {
    render(TestedCrmApp);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Read-only access" })).toBeVisible();
    });
    expect(screen.getByRole("button", { name: "Dashboard" })).toBeVisible();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
    expect(screen.queryByRole("button", { name: "Teams" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create Event" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add Staff" })).toBeNull();
    expect(screen.queryByRole("button", { name: "My profile" })).toBeNull();
  });

  it("gives a mobile viewer their own profile without adding program settings", async () => {
    accountCapability.mockReturnValue(true);
    render(TestedCrmApp);

    await fireEvent.click(await screen.findByRole("button", { name: "My profile" }));
    expect(await screen.findByRole("button", { name: "Request account deletion" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Staff" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Teams" })).toBeNull();
  });

  it("limits editors to non-owner modules and rejects unsupported roles", async () => {
    role.set("editor");
    render(TestedCrmApp);
    await screen.findByRole("heading", { name: "Dashboard", level: 2 });

    expect(screen.getAllByRole("button", { name: "Teams" })[0]).toBeVisible();
    expect(screen.queryByRole("button", { name: "Financials" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Staff" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Activity" })).toBeNull();

    role.set("coach");
    expect(
      await screen.findByRole("heading", {
        name: "Unsupported organization role",
      }),
    ).toBeVisible();
  });

  it("does not expose self-service setup when a verified administrator has no tenant", async () => {
    role.set(null);
    tenants.set(null);
    render(TestedCrmApp);

    expect(
      await screen.findByRole("heading", {
        name: "Organization setup is managed by HuddleWay",
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        /setup is currently being completed by the HuddleWay team/i,
      ),
    ).toBeVisible();
  });

  it("blocks setup until email verification and surfaces membership errors", async () => {
    role.set(null);
    tenants.set(null);
    user.set({ uid: "unverified-user", emailVerified: false });
    const view = render(TestedCrmApp);
    expect(
      screen.getByRole("heading", { name: "Verify your email to continue" }),
    ).toBeVisible();
    expect(screen.getByText(/Program setup is free/)).toBeVisible();

    authError.set("Administrator access could not be verified.");
    user.set({ uid: "verified-user", emailVerified: true });
    await view.rerender({});
    expect(
      screen.getByRole("heading", { name: "Access could not be verified" }),
    ).toBeVisible();
  });

  it("tears down tenant state before publishing a mobile organization switch", async () => {
    role.set("owner");
    tenants.set("tenant-a");
    tenantChoices.set(["tenant-a", "tenant-b"]);
    tenantNames.set({ "tenant-a": "Alpha Club", "tenant-b": "Bravo Club" });
    render(TestedCrmApp);
    await screen.findByRole("heading", { name: "Dashboard", level: 2 });

    await fireEvent.click(
      screen.getByRole("button", { name: "Open navigation menu" }),
    );
    await fireEvent.click(
      screen.getByRole("button", {
        name: "Bravo Club",
      }),
    );
    await waitFor(() => {
      let currentTenant: string | null = null;
      const unsubscribe = tenants.subscribe((value) => {
        currentTenant = value;
      });
      unsubscribe();
      expect(currentTenant).toBe("tenant-b");
    });
    expect(
      screen.getAllByRole("button", { name: "Dashboard" })[0],
    ).toHaveAttribute("aria-current", "page");
  });

  it("restores the selected authorized organization page after a hard reload", async () => {
    role.set("owner");
    tenants.set("release-club");
    tenantChoices.set(["eagle", "release-club"]);
    user.set({
      uid: "owner-user",
      emailVerified: true,
      getIdToken: vi.fn(async () => "test-token"),
    });
    writeCrmContext("owner-user", {
      tenantId: "release-club",
      page: "Financials",
    });
    window.history.replaceState(
      {},
      "",
      "/admin/?release=test&financeView=Invoices",
    );

    render(TestedCrmApp);

    await waitFor(() => {
      expect(
        screen.getAllByRole("button", { name: "Financials" })[0],
      ).toHaveAttribute("aria-current", "page");
    });
    expect(readCrmContext("owner-user")).toEqual({
      tenantId: "release-club",
      page: "Financials",
    });
    expect(new URL(window.location.href).searchParams.get("financeView")).toBe(
      "Invoices",
    );
  });

  it("fails closed to Dashboard for stale tenant and unauthorized page state", async () => {
    writeCrmContext("viewer-user", {
      tenantId: "secret-tenant",
      page: "Financials",
    });
    window.history.replaceState(
      {},
      "",
      "/admin/?release=test&crmPage=Financials&financeView=Invoices",
    );

    render(TestedCrmApp);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Dashboard" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
    expect(readCrmContext("viewer-user")).toEqual({
      tenantId: "tenant-viewer",
      page: "Dashboard",
    });
    expect(screen.queryByRole("button", { name: "Financials" })).toBeNull();
  });
});
