import { publicEnvironment } from '../config/publicEnvironment';

// Each build trusts exactly its own environment's native workspace host.
export const nativeWorkspaceOrigin = publicEnvironment.PUBLIC_FIREBASE_PROJECT_ID === 'sports-team-apps'
  ? 'https://huddleway-app-preview-prod.web.app'
  : 'https://huddleway-dev-admin.web.app';

declare global {
  interface Window {
    HuddleWayNative?: { postMessage(message: string): void };
    huddlewayNativeSignIn?: (
      token: string,
      uid: string,
      nonce: string,
      capability?: { appCheckProtocol: 1; tenantId: string },
    ) => Promise<void>;
    huddlewayNativeAppCheckContext?: (requestId: string) => Record<string, unknown> | null;
    huddlewayNativeAppCheckResponse?: (value: unknown) => boolean;
    huddlewayCanCaptureIssueReport?: (tenantId: string) => boolean;
    huddlewayNativeReady?: (nonce: string) => void;
    huddlewayNativeFinancialCsvResult?: (result: {
      requestId: string; nonce: string; accepted: boolean;
    }) => void;
    huddlewayNativeBootStatus?: () => {
      contextModuleReady: boolean;
      trustedContext: boolean;
      bridgeAvailable: boolean;
      signInHandlerReady: boolean;
      readyHandlerReady: boolean;
    };
  }
}

export function isTrustedNativeWorkspaceContext() {
  return (
    typeof window !== "undefined" &&
    window.location.origin === nativeWorkspaceOrigin &&
    window.location.pathname.startsWith("/admin/") &&
    new URLSearchParams(window.location.search).get("nativeWorkspace") === "1"
  );
}

// Context must not depend on the timing of Android's JavaScript interface.
export const isNativeWorkspace = isTrustedNativeWorkspaceContext();
export function nativeBridgeAvailable() {
  return (
    isTrustedNativeWorkspaceContext() &&
    typeof window.HuddleWayNative?.postMessage === "function"
  );
}

let nativeNonce = "";
export function validNativeWorkspaceNonce(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(value);
}
export function matchesNativeWorkspaceNonce(value: string) {
  return !nativeNonce || value === nativeNonce;
}
export function setNativeWorkspaceNonce(value: string) {
  nativeNonce = value;
}

export function canOpenNativeAccountManagement() {
  return nativeBridgeAvailable() &&
    window.top === window &&
    validNativeWorkspaceNonce(nativeNonce) &&
    new URLSearchParams(window.location.search).get('nativeAccountManagement') === '1';
}

export function requestNativeAccountManagement() {
  return canOpenNativeAccountManagement() && notifyNativeWorkspace('openAccountManagement');
}

// New native clients reauthorize, persist and reload the selected workspace.
// Older clients and standalone browsers keep the in-page switch.
export function requestNativeProgramSwitch(tenantId: string, programName: string) {
  if (!nativeBridgeAvailable() || window.top !== window ||
      !validNativeWorkspaceNonce(nativeNonce) ||
      new URLSearchParams(window.location.search).get('nativeProgramSwitch') !== '1' ||
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(tenantId)) return false;
  try {
    window.HuddleWayNative!.postMessage(JSON.stringify({
      type: 'switchProgram', nonce: nativeNonce, tenantId, programName,
    }));
    return true;
  } catch {
    return false;
  }
}

export function shareNativeFinancialCsv(tenantId: string, filename: string, csv: string): Promise<boolean> | null {
  if (!nativeBridgeAvailable() || window.top !== window ||
      !validNativeWorkspaceNonce(nativeNonce) ||
      new URLSearchParams(window.location.search).get('nativeFinancialCsv') !== '1') return null;
  if (new TextEncoder().encode(csv).byteLength > 1024 * 1024) return Promise.resolve(false);

  const requestId = crypto.randomUUID();
  return new Promise(resolve => {
    const nonce = nativeNonce;
    function finish(accepted: boolean) {
      clearTimeout(timeout);
      if (window.huddlewayNativeFinancialCsvResult === receive) {
        delete window.huddlewayNativeFinancialCsvResult;
      }
      resolve(accepted);
    }
    const timeout = window.setTimeout(() => finish(false), 90000);
    function receive(result: { requestId: string; nonce: string; accepted: boolean }) {
      if (result?.requestId === requestId && result.nonce === nonce) finish(result.accepted === true);
    }
    window.huddlewayNativeFinancialCsvResult = receive;
    try {
      window.HuddleWayNative!.postMessage(JSON.stringify({
        type: 'shareFinancialCsv', nonce, requestId, tenantId, filename, csv,
      }));
    } catch {
      finish(false);
    }
  });
}

export function notifyNativeWorkspace(
  type: "ready" | "signedIn" | "failed" | "signedOut" | "openAccountManagement",
) {
  if (!nativeBridgeAvailable()) return false;
  try {
    window.HuddleWayNative!.postMessage(
      JSON.stringify({ type, nonce: nativeNonce }),
    );
    return true;
  } catch {
    // A present interface can still be initializing. Bounded readiness retries
    // handle that case without exposing platform errors or identity data.
    return false;
  }
}

if (isNativeWorkspace) {
  window.huddlewayNativeBootStatus = () => ({
    contextModuleReady: true,
    trustedContext: isTrustedNativeWorkspaceContext(),
    bridgeAvailable: nativeBridgeAvailable(),
    signInHandlerReady: typeof window.huddlewayNativeSignIn === "function",
    readyHandlerReady: typeof window.huddlewayNativeReady === "function",
  });
}

// Never forward SDK messages, arbitrary provider codes, identities or tokens.
export function notifyNativeAuthorization(diagnostic: {
  state: 'attempt_failed' | 'exhausted' | 'resolved' | 'retry_requested';
  phase?: string; reason?: string; httpStatus?: number; attempt?: number; elapsedMs?: number;
}) {
  if (!nativeBridgeAvailable() || !validNativeWorkspaceNonce(nativeNonce)) return false;
  if (!['attempt_failed', 'exhausted', 'resolved', 'retry_requested'].includes(diagnostic.state)) return false;
  const phases = ['identity_ready', 'identity_token', 'app_check', 'authorization_http', 'authorization_request'];
  const reasons = ['network_error', 'token_expired', 'token_revoked', 'user_disabled', 'fetch_status', 'recaptcha_error', 'throttled', 'not_initialized', 'deadline', 'unauthenticated', 'forbidden', 'http_error', 'unknown'];
  const payload = {
    type: 'authorization', nonce: nativeNonce, state: diagnostic.state,
    ...(phases.includes(diagnostic.phase || '') ? { phase: diagnostic.phase } : {}),
    ...(reasons.includes(diagnostic.reason || '') ? { reason: diagnostic.reason } : {}),
    ...(Number.isInteger(diagnostic.httpStatus) && diagnostic.httpStatus! >= 100 && diagnostic.httpStatus! <= 599 ? { httpStatus: diagnostic.httpStatus } : {}),
    ...(Number.isInteger(diagnostic.attempt) && diagnostic.attempt! >= 1 && diagnostic.attempt! <= 3 ? { attempt: diagnostic.attempt } : {}),
    ...(Number.isInteger(diagnostic.elapsedMs) && diagnostic.elapsedMs! >= 0 && diagnostic.elapsedMs! <= 120000 ? { elapsedMs: diagnostic.elapsedMs } : {}),
  };
  try { window.HuddleWayNative!.postMessage(JSON.stringify(payload)); return true; }
  catch { return false; }
}
