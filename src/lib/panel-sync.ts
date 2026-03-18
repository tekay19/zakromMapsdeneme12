export const DASHBOARD_PANEL_SYNC_EVENT = "zakrom:dashboard-panel-sync";

type SyncVersionPart = string | number | boolean | Date | null | undefined;

function normalizeSyncVersionPart(part: SyncVersionPart) {
  if (part instanceof Date) {
    return part.toISOString();
  }

  if (part === null || part === undefined || part === "") {
    return "-";
  }

  return String(part);
}

export function buildSyncVersion(parts: SyncVersionPart[]) {
  return parts.map((part) => normalizeSyncVersionPart(part)).join("|");
}

export function dispatchDashboardPanelSyncEvent() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new CustomEvent(DASHBOARD_PANEL_SYNC_EVENT));
}

export function redirectForDashboardSyncError(status: number, code?: string) {
  if (typeof window === "undefined") {
    return;
  }

  if (status === 401) {
    window.location.href = "/auth/signin?reason=session_expired&callbackUrl=%2Fdashboard";
    return;
  }

  if (status === 403) {
    window.location.href =
      code === "BANNED"
        ? "/auth/restricted?reason=banned"
        : "/auth/signin?reason=session_expired&callbackUrl=%2Fdashboard";
  }
}

export function redirectForAdminSyncError(status: number, code?: string) {
  if (typeof window === "undefined") {
    return;
  }

  if (status === 401) {
    window.location.href = "/auth/signin?reason=session_expired&callbackUrl=%2Fadmin";
    return;
  }

  if (status === 403) {
    window.location.href =
      code === "BANNED"
        ? "/auth/restricted?reason=banned"
        : "/auth/signin?reason=access_revoked&callbackUrl=%2Fadmin";
  }
}
