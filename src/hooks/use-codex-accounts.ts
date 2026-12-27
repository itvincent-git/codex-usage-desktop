import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { fetchCodexAccountStatus, listCodexAccounts, switchCodexAccount, type AccountList, type CodexAccount } from "@/lib/codex-accounts";

const restartReminderKey = "accounts_hide_restart_reminder:v1";

export function accountVersionKey(account: CodexAccount) {
  return JSON.stringify([account.id, account.identity.userId, account.identity.workspaceId, account.credentialVersion]);
}

type LocalQuota = AccountList["localQuota"];

function withLatestQuota(list: AccountList, quota: LocalQuota): AccountList {
  const current = list.localQuota;
  if (!quota?.scopeId || !current?.enabled || quota.scopeId !== current.scopeId
    || (quota.revision ?? 0) <= (current.revision ?? 0)) return list;
  return { ...list, localQuota: quota };
}

export function useCodexAccounts() {
  const [list, setList] = useState<AccountList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<Set<string>>(new Set());
  const [refreshErrors, setRefreshErrors] = useState<Record<string, { message: string; updatedAt?: string }>>({});
  const [switching, setSwitching] = useState(false);
  const [showRestartReminder, setShowRestartReminder] = useState(false);
  const [reloginId, setReloginId] = useState<string | null>(null);
  const generation = useRef(0);
  const latestQuota = useRef<LocalQuota>(undefined);
  const inFlight = useRef(new Map<string, Promise<void>>());

  const reload = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = await listCodexAccounts();
      if (request !== generation.current) return;
      // A push can overtake an in-flight account read.
      const next = withLatestQuota(result, latestQuota.current);
      setList((previous) => withLatestQuota(next, previous?.localQuota));
      setListError(null);
    } catch (error) {
      if (request === generation.current) setListError(String(error));
    }
  }, []);

  useEffect(() => {
    let active = true;
    const subscriptions = [
      listen("codex-accounts-changed", () => {
        if (!active) return;
        latestQuota.current = undefined;
        setList((previous) => previous?.localQuota?.enabled ? { ...previous, localQuota: undefined } : previous);
        return reload();
      }),
      listen("codex-account-statuses-updated", () => { if (active) return reload(); }),
      listen<LocalQuota>("codex-local-quota-updated", ({ payload }) => {
        if (!active) return;
        if (!payload?.scopeId) {
          latestQuota.current = undefined;
          return reload();
        }
        if (latestQuota.current?.scopeId === payload.scopeId
          && (latestQuota.current.revision ?? 0) >= (payload.revision ?? 0)) return;
        latestQuota.current = payload;
        setList((previous) => previous ? withLatestQuota(previous, payload) : previous);
      }, { target: "main" }),
    ];
    void Promise.allSettled(subscriptions).then(() => { if (active) void reload(); });
    return () => {
      active = false;
      generation.current++;
      for (const stop of subscriptions) void stop.then((unlisten) => unlisten(), () => {});
    };
  }, [reload]);

  const refresh = useCallback((account: CodexAccount, reuseRecent = false) => {
    const key = accountVersionKey(account);
    const pending = inFlight.current.get(key);
    if (pending) return pending;
    const request = (async () => {
      try {
        await fetchCodexAccountStatus(account.id, reuseRecent);
        setRefreshErrors((errors) => {
          if (!errors[key]) return errors;
          const next = { ...errors };
          delete next[key];
          return next;
        });
      } catch (error) {
        setRefreshErrors((errors) => ({ ...errors, [key]: { message: String(error), updatedAt: account.status?.updatedAt.limits } }));
      } finally {
        // The native store validates identity and credential version before committing.
        // Read it back so an old command response cannot replace a newer snapshot.
        await reload();
        inFlight.current.delete(key);
        setRefreshing(new Set(inFlight.current.keys()));
      }
    })();
    inFlight.current.set(key, request);
    setRefreshing(new Set(inFlight.current.keys()));
    return request;
  }, [reload]);

  const switchAccount = async (id: string) => {
    if (switching || !list?.authContext || list.switchError) return;
    setSwitching(true);
    try {
      const result = await switchCodexAccount(id, list.authContext);
      if (result.verified && result.restartRequired) {
        let hidden = false;
        try { hidden = localStorage.getItem(restartReminderKey) === "true"; } catch { /* Show the reminder when storage is unavailable. */ }
        if (!hidden) setShowRestartReminder(true);
      }
      return result;
    } finally {
      setSwitching(false);
    }
  };

  const dismissRestartReminder = (hide: boolean) => {
    if (hide) {
      try { localStorage.setItem(restartReminderKey, "true"); } catch { /* Keep reminders enabled when storage is unavailable. */ }
    }
    setShowRestartReminder(false);
  };

  const refreshError = (account: CodexAccount) => {
    const failure = refreshErrors[accountVersionKey(account)];
    return failure?.updatedAt === account.status?.updatedAt.limits ? failure?.message : undefined;
  };

  return { list, listError, reload, refresh, refreshing, refreshError, switching, switchAccount, showRestartReminder, dismissRestartReminder, reloginId, setReloginId };
}

export type CodexAccounts = ReturnType<typeof useCodexAccounts>;
