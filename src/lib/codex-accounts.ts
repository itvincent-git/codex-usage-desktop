import { invoke } from "@tauri-apps/api/core";
import type { CodexLimitsResponse, CodexLimitWindow } from "@/lib/api";

export type AccountIdentity = { userId: string; workspaceId: string };
export type AccountStatus = {
  accountId: string; identity: AccountIdentity; credentialVersion: number;
  data: CodexLimitsResponse | null; errors: Record<string, string>;
  updatedAt: Record<string, string>; needsLogin: boolean;
};
export type CodexAccount = {
  id: string; identity: AccountIdentity; email: string | null; credentialVersion: number;
  authMode?: "chatgpt" | "apikey"; baseUrl?: string | null; profileName?: string | null;
  current: boolean; lastRefresh: string | null; status: AccountStatus | null;
};
export type AccountList = {
  accounts: CodexAccount[]; environment: string; authContext: string | null;
  currentCredentialVersion?: number | null;
  currentChatgpt: { email: string | null } | null;
  loginTask?: LoginTask | null; currentIdentity: AccountIdentity | null; switchError: string | null; recoveryConflict: boolean;
  localQuota?: {
    enabled: boolean;
    scopeId?: string | null;
    revision?: number;
    session: QuotaObservation | null;
    weekly: QuotaObservation | null;
  };
};
type QuotaObservation = {
  window: CodexLimitWindow;
  observedAt: string;
  membershipLevel: string | null;
};
export type LoginTask = {
  id: string; state: "running" | "completed" | "cancelled" | "timedOut" | "failed";
  authorizationUrl: string | null; deviceCode: string | null; accountId: string | null; error: string | null;
};

export function getAccountQuota(account: CodexAccount | null | undefined) {
  const snapshot = account?.status;
  const status = snapshot && account && snapshot.accountId === account.id
    && snapshot.identity.userId === account.identity.userId && snapshot.identity.workspaceId === account.identity.workspaceId
    && snapshot.credentialVersion <= account.credentialVersion ? snapshot : null;
  const updatedAt = status?.updatedAt.limits;
  const cached = status?.data;
  const limits = cached && (updatedAt || cached.session || cached.weekly) ? { ...cached, updatedAt: updatedAt ?? cached.updatedAt } : null;
  return { status, limits };
}

export function retainLatestApiQuota(previous: CodexLimitsResponse | null, next: CodexLimitsResponse) {
  if (previous?.quotaObservedAt && next.quotaObservedAt && previous.authContext === next.authContext
    && Date.parse(previous.quotaObservedAt) > Date.parse(next.quotaObservedAt)) {
    return previous;
  }
  return next;
}

export function getCurrentCodexQuota(list: AccountList | null, live: CodexLimitsResponse | null) {
  const current = list?.accounts.find((account) => account.current && account.authMode !== "apikey"
    && account.credentialVersion === list.currentCredentialVersion);
  const { status, limits: cached } = getAccountQuota(current);
  const matches = !list || !live?.authContext || live.authContext === list.authContext;
  const liveLimits = matches ? live : null;
  const cachedAt = cached ? Date.parse(cached.quotaObservedAt ?? cached.updatedAt) : -Infinity;
  const liveAt = liveLimits ? Date.parse(liveLimits.quotaObservedAt ?? liveLimits.updatedAt) : -Infinity;
  const newerLive = !!liveLimits && (!cached || liveAt > cachedAt);
  const showLive = newerLive || !!liveLimits && liveLimits.updatedAt === cached?.updatedAt && liveAt === cachedAt;
  const api = showLive ? liveLimits : cached;
  const local = list?.localQuota;
  const observedAt = showLive ? liveAt : cachedAt;
  const session = local?.enabled && local.session && Date.parse(local.session.observedAt) > observedAt ? local.session : null;
  const weekly = local?.enabled && local.weekly && Date.parse(local.weekly.observedAt) > observedAt ? local.weekly : null;
  const latest = session && weekly ? (Date.parse(session.observedAt) > Date.parse(weekly.observedAt) ? session : weekly) : session ?? weekly;
  const limits = latest ? {
    ...api,
    session: session?.window ?? api?.session ?? null,
    weekly: weekly?.window ?? api?.weekly ?? null,
    updatedAt: latest.observedAt,
    source: "local",
    account: api?.account ?? list?.currentChatgpt?.email,
    membershipLevel: api?.membershipLevel ?? latest.membershipLevel,
  } : api;
  return { status, limits, newerLive, showLive };
}

export const listCodexAccounts = () => invoke<AccountList>("list_codex_accounts");
export const importCurrentCodexAccount = () => invoke<string>("import_current_codex_account");
export const fetchCodexAccountStatus = (accountId: string, reuseRecent: boolean) =>
  invoke<AccountStatus>("fetch_codex_account_status", reuseRecent ? { accountId, reuseRecent } : { accountId });
export const switchCodexAccount = (accountId: string, expectedAuthContext: string) => invoke<{ verified: boolean; restartRequired: boolean; authContext: string }>("switch_codex_account", { accountId, expectedAuthContext });
export const removeCodexAccount = (accountId: string) => invoke<void>("remove_codex_account", { accountId });
export const startCodexAccountLogin = (deviceAuth: boolean, accountId: string | null = null) => invoke<LoginTask>("start_codex_account_login", { deviceAuth, accountId });
export const getCodexAccountLogin = (taskId: string) => invoke<LoginTask>("get_codex_account_login", { taskId });
export const cancelCodexAccountLogin = (taskId: string) => invoke<void>("cancel_codex_account_login", { taskId });
export const currentCodexAuthContext = () => invoke<string>("current_codex_auth_context");
export const addCodexApiKey = (name: string, apiKey: string, baseUrl: string, profileName: string) => invoke<string>("add_codex_api_key", { name, apiKey, baseUrl, profileName });
export const renameCodexApiProfile = (accountId: string, profileName: string) => invoke<void>("rename_codex_api_profile", { accountId, profileName });
export const prepareCodexApiProfile = (accountId: string, context: string) => invoke<string>("prepare_codex_api_profile", { accountId, context });
