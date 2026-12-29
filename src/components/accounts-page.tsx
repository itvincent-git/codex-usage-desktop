import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, Download, Ellipsis, ExternalLink, Globe, Info, KeyRound, LoaderCircle, MonitorSmartphone, Plus, RefreshCw, TriangleAlert, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import "./accounts-page.css";
import { hasShortQuotaWindows } from "@/components/codex-limits-card";
import { Button } from "@/components/ui/button";
import { accountVersionKey, type CodexAccounts } from "@/hooks/use-codex-accounts";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { openUrl, type CodexLimitsResponse } from "@/lib/api";
import { addCodexApiKey, cancelCodexAccountLogin, getCodexAccountLogin, importCurrentCodexAccount, prepareCodexApiProfile, renameCodexApiProfile, removeCodexAccount, startCodexAccountLogin, type CodexAccount, type LoginTask } from "@/lib/codex-accounts";
import { formatQuotaResetTime } from "@/lib/quota-reset-time";

export function AccountRestartReminder({ onDismiss }: { onDismiss: (hide: boolean) => void }) {
  const { t } = useTranslation();
  const [dontRemindAgain, setDontRemindAgain] = useState(false);
  const restartDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    restartDialog.current?.showModal();
    restartDialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);
  const dismissRestartReminder = () => onDismiss(dontRemindAgain);
  return <dialog ref={restartDialog} aria-modal="true" aria-labelledby="account-restart-title" aria-describedby="account-restart-description account-restart-cli" className="!m-auto w-[min(28rem,calc(100%-2rem))] space-y-4 rounded-xl border border-border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/40" onCancel={(event) => { event.preventDefault(); dismissRestartReminder(); }}>
    <h2 id="account-restart-title" className="text-lg font-semibold">{t("accounts.switched")}</h2>
    <p id="account-restart-description" className="text-sm text-muted-foreground">{t("accounts.restart_required")}</p>
    <div id="account-restart-cli" className="space-y-2 text-sm text-muted-foreground">
      <p>{t("accounts.restart_cli")}</p>
      <code className="block select-text rounded-lg bg-muted p-3 font-mono text-foreground">codex --no-daemon</code>
      <p>{t("accounts.restart_cli_stop")}</p>
      <code className="block select-text rounded-lg bg-muted p-3 font-mono text-foreground">codex app-server daemon stop</code>
    </div>
    <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={dontRemindAgain} onChange={(event) => setDontRemindAgain(event.target.checked)} />{t("accounts.dont_remind_again")}</label>
    <div className="flex justify-end"><Button onClick={dismissRestartReminder}>{t("accounts.got_it")}</Button></div>
  </dialog>;
}

function AddAccountDialog({ children, title, onClose }: { children: ReactNode; title: string; onClose: () => void }) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const content = document.querySelector<HTMLElement>("[data-app-content]");
  useEffect(() => {
    const background = content?.querySelector<HTMLElement>(":scope > .overflow-y-auto");
    if (!background) return;
    background.inert = true;
    background.setAttribute("aria-hidden", "true");
    return () => { background.inert = false; background.removeAttribute("aria-hidden"); };
  }, [content]);
  useModalFocus(dialogRef, closeButtonRef, onClose);
  return createPortal(<div className="absolute inset-0 z-50 flex items-center justify-center bg-black/20 p-4" data-testid="account-add-overlay">
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="account-add-title" className="max-h-full w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border border-border bg-surface p-6 text-foreground shadow-xl">
      <div className="flex items-center justify-between gap-4">
        <h2 id="account-add-title" className="text-lg font-semibold">{title}</h2>
        <Button ref={closeButtonRef} size="sm" variant="ghost" className="h-8 w-8 !p-0" aria-label={t("common.close")} onClick={onClose}><X className="h-4 w-4" aria-hidden="true" /></Button>
      </div>
      {children}
    </div>
  </div>, content ?? document.body);
}

function ApiKeyForm({ busy, account, onSave }: { busy: boolean; account: CodexAccount | null; onSave: (name: string, key: string, url: string, profileName: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");
  const inputClass = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  const [profileName, setProfileName] = useState(account?.profileName ?? "");
  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave(name.trim(), key.trim(), url.trim(), profileName.trim()); }}>
    {!account ? <>
      <label className="block text-sm">{t("accounts.api_name")}<input className={inputClass} required autoFocus autoComplete="off" value={name} disabled={busy} onChange={(event) => setName(event.target.value)} /></label>
      <label className="block text-sm">API Key<input className={inputClass} type="password" required autoComplete="off" spellCheck={false} value={key} disabled={busy} onChange={(event) => setKey(event.target.value)} /></label>
      <label className="block text-sm">Base URL<input className={inputClass} type="url" placeholder="https://api.openai.com/v1" autoComplete="off" spellCheck={false} aria-describedby="api-url-hint" value={url} disabled={busy} onChange={(event) => setUrl(event.target.value)} /></label>
      <p id="api-url-hint" className="text-xs leading-relaxed text-muted-foreground">{t("accounts.api_url_hint")}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{t("accounts.api_storage_hint")}</p>
    </> : null}
    <label className="block text-sm">{t("accounts.profile_name")}<input className={inputClass} autoFocus={!!account} autoComplete="off" spellCheck={false} placeholder="work" aria-describedby="profile-name-hint" value={profileName} disabled={busy} onChange={(event) => setProfileName(event.target.value)} /></label>
    <p id="profile-name-hint" className="text-xs leading-relaxed text-muted-foreground">{t("accounts.profile_hint")}</p>
    <Button type="submit" disabled={busy || (!account && (!name.trim() || !key.trim()))}>{t(busy ? "accounts.importing" : account ? "accounts.profile_save" : "accounts.api_save")}</Button>
  </form>;
}

export function AccountsPage({ currentLimits, list, listError, reload, refresh, refreshing, refreshError, switchAccount, switching, reloginId, setReloginId }: CodexAccounts & { currentLimits: CodexLimitsResponse | null }) {
  const { t, i18n } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [task, setTask] = useState<LoginTask | null>(null);
  const [showAddAccount, setShowAddAccount] = useState(false);
  const [profile, setProfile] = useState<{ id: string; command: string; copied: boolean } | null>(null);
  const [editingProfile, setEditingProfile] = useState<CodexAccount | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [loginAccountId, setLoginAccountId] = useState<string | null>(null);
  const continueLoginButton = useRef<HTMLButtonElement>(null);
  const [pendingRemoval, setPendingRemoval] = useState<CodexAccount | null>(null);
  const removalDialog = useRef<HTMLDialogElement>(null);
  const [pendingApiId, setPendingApiId] = useState<string | null>(null);
  const apiSwitchDialog = useRef<HTMLDialogElement>(null);
  const [codeCopyState, setCodeCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [urlCopyState, setUrlCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const message = (code: string) => t(`accounts.errors.${code.split(":")[0]}`, { defaultValue: t("accounts.errors.generic") });
  const pageError = error ?? listError ?? list?.accounts.map(refreshError).find(Boolean);

  useEffect(() => { void reload(); }, [reload]);
  const activeLogin = list?.loginTask;
  useEffect(() => {
    if (activeLogin) setTask((previous) => previous?.id === activeLogin.id && previous.state !== "running" ? previous : activeLogin);
  }, [activeLogin]);
  useEffect(() => { if (pendingRemoval) removalDialog.current?.showModal(); }, [pendingRemoval]);
  useEffect(() => { if (pendingApiId) apiSwitchDialog.current?.showModal(); }, [pendingApiId]);
  const run = async (key: string, action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key); setError(null); setNotice(null);
    try { await action(); } catch (e) { setError(String(e)); }
    finally { await reload(); setBusy(null); }
  };
  const refreshAll = async () => {
    // Three workers also bound command submissions, independently of backend limits.
    const queue = (list?.accounts ?? []).filter((account) => account.authMode !== "apikey");
    await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await refresh(queue.shift()!); }));
  };
  const pendingStatusAccounts = (list?.accounts ?? []).filter((account) => account.authMode !== "apikey" && (!account.status || account.status.credentialVersion < account.credentialVersion));
  const missingAccounts = JSON.stringify(pendingStatusAccounts.map(accountVersionKey));
  const refreshMissing = useEffectEvent(() => { for (const account of pendingStatusAccounts) void refresh(account, true); });
  useEffect(() => { refreshMissing(); }, [missingAccounts]);
  const login = (device: boolean, id: string | null = null) => {
    if (busy || task?.state === "running") return;
    setLoginAccountId(id);
    setShowAddAccount(true);
    return run("login", async () => { setTask(null); setCodeCopyState("idle"); setUrlCopyState("idle"); setTask(await startCodexAccountLogin(device, id)); });
  };
  const openRelogin = useEffectEvent((id: string) => {
    setReloginId(null);
    setLoginAccountId(id);
    setTask(null);
    setError(null);
    setNotice(null);
    setShowAddAccount(true);
  });
  useEffect(() => { if (reloginId) openRelogin(reloginId); }, [reloginId]);
  const openAddAccount = () => {
    if (task?.state !== "running") { setTask(null); setLoginAccountId(null); setError(null); setNotice(null); }
    setShowAddAccount(true);
  };
  const openApiKey = (account: CodexAccount | null = null) => { setEditingProfile(account); setShowAddAccount(false); setError(null); setNotice(null); setShowApiKey(true); };
  const copyProfile = (id: string) => run(id, async () => {
    if (!list?.authContext) return;
    setProfile(null);
    const command = await prepareCodexApiProfile(id, list.authContext);
    try {
      await navigator.clipboard.writeText(command);
      setProfile({ id, command, copied: true });
    } catch {
      setProfile({ id, command, copied: false });
    }
  });
  const importAccount = () => run("import", async () => { await importCurrentCodexAccount(); setNotice(t("accounts.added")); });
  const copyAuthorizationUrl = async () => {
    if (!task?.authorizationUrl) return;
    try {
      await navigator.clipboard.writeText(task.authorizationUrl);
      setUrlCopyState("copied");
    } catch { setUrlCopyState("failed"); }
  };
  const copyDeviceCode = async () => {
    if (!task?.deviceCode) return;
    try {
      await navigator.clipboard.writeText(task.deviceCode);
      setCodeCopyState("copied");
    } catch { setCodeCopyState("failed"); }
  };

  useEffect(() => {
    if (task?.state !== "running") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await getCodexAccountLogin(task.id);
        if (!active) return;
        setTask(next);
        if (next.state === "completed") { setNotice(t("accounts.added")); await reload(); }
        if (next.state === "running") timer = setTimeout(() => void poll(), 750);
      } catch (e) { if (active) setError(String(e)); }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [task?.id, task?.state, t]);

  const loginRunning = task?.state === "running";
  useEffect(() => { if (!showAddAccount && loginRunning) continueLoginButton.current?.focus(); }, [showAddAccount, loginRunning]);
  const recommendImport = !!list && list.accounts.length === 0 && !!list.currentIdentity;
  const locale = i18n.language;
  const relativeUpdate = (at: string | undefined) => {
    if (!at) return t("accounts.not_updated");
    const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60_000));
    if (minutes < 1) return t("accounts.just_updated");
    const unit = minutes < 60 ? "minute" : minutes < 1440 ? "hour" : "day";
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-Math.floor(minutes / (unit === "day" ? 1440 : unit === "hour" ? 60 : 1)), unit);
  };
  const renderResetTime = (at: string | null, includeDate: boolean) => {
    if (!at) return t("limits.reset_unavailable");
    const timestamp = Date.parse(at);
    if (!Number.isFinite(timestamp)) return t("limits.reset_unavailable");
    let minutes = Math.ceil((timestamp - Date.now()) / 60_000);
    if (minutes <= 0) return t("limits.resetting_soon");
    const parts: string[] = [];
    for (const [unit, size] of [["day", 1440], ["hour", 60], ["minute", 1]] as const) {
      const value = Math.floor(minutes / size);
      if (value) parts.push(new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value));
      minutes %= size;
      if (parts.length === 2) break;
    }
    return <>
      {t("accounts.reset_in", { time: parts.join(" ") })}{" "}
      <time className="account-reset-at" dateTime={at}>
        {t("accounts.reset_at_parenthetical", { time: formatQuotaResetTime(timestamp, includeDate) })}
      </time>
    </>;
  };
  return <section className="accounts-page space-y-4" aria-label={t("common.accounts")}>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-semibold">{t("common.accounts")}</h1><p className="mt-1 max-w-2xl text-xs text-muted-foreground">{t("accounts.description")}</p></div>
      {list?.accounts.length ? <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={refreshing.size > 0} onClick={() => void refreshAll()}><RefreshCw className={`h-3.5 w-3.5${refreshing.size > 0 ? " animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />{t("accounts.refresh_all")}</Button>
        {list.currentIdentity ? <Button size="sm" variant="secondary" disabled={!!busy || loginRunning} onClick={() => void importAccount()}><Download className="h-3.5 w-3.5" aria-hidden="true" />{t(busy === "import" ? "accounts.importing" : "accounts.import")}</Button> : null}
        <Button size="sm" disabled={!!busy} onClick={openAddAccount}><Plus className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.add")}</Button>
      </div> : null}
    </div>
    {list?.switchError ? <p role="status" className="text-sm text-warning-foreground">{message(list.switchError)}</p> : null}
    {list?.recoveryConflict ? <p role="status" className="text-sm text-warning-foreground">{t("accounts.recovery_conflict")}</p> : null}
    {!showAddAccount && !showApiKey && pageError ? <p role="alert" className="text-sm text-error-foreground">{message(pageError)}</p> : null}
    {!showAddAccount && !showApiKey && notice ? <p role="status" className="text-sm text-success-foreground">{notice}</p> : null}
    {!showAddAccount && loginRunning ? <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 text-sm">
      <span>{t("accounts.login_running")}</span><Button ref={continueLoginButton} size="sm" variant="secondary" onClick={() => setShowAddAccount(true)}>{t("accounts.continue_login")}</Button>
    </div> : null}
    {showApiKey ? <AddAccountDialog title={t(editingProfile ? "accounts.profile_edit" : "accounts.api_add")} onClose={() => { if (busy !== "api-key") { setShowApiKey(false); setError(null); } }}>
      {error ? <p role="alert" className="text-sm text-error-foreground">{message(error)}</p> : null}
      <ApiKeyForm account={editingProfile} busy={busy === "api-key"} onSave={(name, key, url, profileName) => void run("api-key", async () => {
        if (editingProfile) {
          await renameCodexApiProfile(editingProfile.id, profileName);
        } else {
          await addCodexApiKey(name, key, url, profileName);
          setNotice(t("accounts.added"));
        }
        setProfile(null);
        setShowApiKey(false);
      })} />
    </AddAccountDialog> : null}
    {showAddAccount ? <AddAccountDialog title={t(loginAccountId ? "accounts.relogin" : list && !list.accounts.length && !list.currentIdentity ? "accounts.empty_first" : "accounts.login_other")} onClose={() => setShowAddAccount(false)}>
      {!loginRunning && busy !== "login" && task?.state !== "completed" ? <div className="space-y-3">
        <section aria-labelledby="account-chatgpt-methods" className="space-y-3 rounded-lg border border-border p-4">
          <div className="space-y-1">
            <h3 id="account-chatgpt-methods" className="text-sm font-semibold">{t("accounts.chatgpt_account")}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("accounts.login_intro")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={!!busy} onClick={() => void login(false, loginAccountId)}><Globe className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.browser_login")}</Button>
            <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => void login(true, loginAccountId)}><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.device_login")}</Button>
          </div>
        </section>
        {!loginAccountId ? <section aria-labelledby="account-api-method" className="space-y-3 rounded-lg border border-border p-4">
          <div className="space-y-1">
            <h3 id="account-api-method" className="text-sm font-semibold">API Key</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("accounts.api_intro")}</p>
          </div>
          <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => openApiKey()}><KeyRound className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.api_add")}</Button>
        </section> : null}
      </div> : null}
      {busy === "login" ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("accounts.login_starting")}</p> : null}
      {error ? <p role="alert" className="text-sm text-error-foreground">{message(error)}</p> : null}
      {notice ? <p role="status" className="text-sm text-success-foreground">{notice}</p> : null}
      {task ? <div aria-live="polite">
        <div className="accounts-login">
          <div className="accounts-login-body">
            <div className="accounts-login-status">
              {loginRunning ? <span className="accounts-login-status-icon"><LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /></span> : null}
              <h3>{t(`accounts.login_${task.state}`)}</h3>
            </div>
            {loginRunning ? <p className="accounts-login-description">{t(task.deviceCode ? "accounts.device_code_hint" : "accounts.browser_login_hint")}</p> : null}
            {task.deviceCode && loginRunning ? <>
              <div className="accounts-login-code">
                <div><p className="accounts-login-code-label">{t("accounts.device_code")}</p><p className="accounts-login-code-value select-text">{task.deviceCode}</p></div>
                <Button size="sm" variant="secondary" onClick={() => void copyDeviceCode()}>
                  {codeCopyState === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {t(codeCopyState === "copied" ? "accounts.device_code_copied" : "accounts.copy_device_code")}
                </Button>
              </div>
              {codeCopyState === "failed" ? <p role="alert" className="mt-2 text-xs text-error-foreground">{t("accounts.device_code_copy_failed")}</p> : null}
            </> : null}
            {task.error ? <p role="alert" className="mt-2 text-sm text-error-foreground">{message(task.error)}</p> : null}
          </div>
          {loginRunning ? <div className="accounts-login-actions">
            {task.authorizationUrl ? <>
              <Button size="sm" onClick={() => void openUrl(task.authorizationUrl!)}><ExternalLink aria-hidden="true" />{t("accounts.open_authorization")}</Button>
              <Button size="sm" variant="ghost" onClick={() => void copyAuthorizationUrl()}>
                {urlCopyState === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {t(urlCopyState === "copied" ? "accounts.authorization_url_copied" : "accounts.copy_authorization_url")}
              </Button>
            </> : null}
            <Button size="sm" variant="ghost" className="accounts-login-cancel" disabled={!!busy} onClick={() => void run("cancel", async () => { await cancelCodexAccountLogin(task.id); setTask(await getCodexAccountLogin(task.id)); })}>{t("accounts.cancel")}</Button>
            {urlCopyState === "failed" ? <p role="alert" className="w-full text-xs text-error-foreground">{t("accounts.authorization_url_copy_failed")}</p> : null}
          </div> : null}
        </div>
        {loginRunning ? <>
          <p className="accounts-login-auto-save"><Check aria-hidden="true" />{t("accounts.login_auto_save")}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">{t("accounts.login_close_hint")}</p>
        </> : null}
      </div> : null}
      <p className="text-xs text-muted-foreground">{t("accounts.add_hint")}</p>
      {task?.state === "completed" ? <Button size="sm" onClick={() => setShowAddAccount(false)}>{t("accounts.view_accounts")}</Button> : null}
    </AddAccountDialog> : null}
    {!list && !pageError ? <div role="status" aria-live="polite" aria-label={t("common.loading")} className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
      <LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      <span>{t("common.loading")}</span>
    </div> : null}
    {list && list.accounts.length === 0 ? <section aria-labelledby="accounts-empty-title" className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
      <h2 id="accounts-empty-title" className="text-lg font-semibold">{t(recommendImport ? "accounts.empty" : "accounts.empty_first")}</h2>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">{t(recommendImport ? "accounts.empty_import_hint" : "accounts.empty_login_hint")}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {recommendImport ? <Button size="sm" disabled={!!busy || loginRunning} onClick={() => void importAccount()}><Download className="h-3.5 w-3.5" aria-hidden="true" />{t(busy === "import" ? "accounts.importing" : "accounts.import")}</Button> : null}
        <Button size="sm" variant={recommendImport ? "secondary" : "primary"} disabled={!!busy || loginRunning} onClick={recommendImport ? openAddAccount : () => void login(false)}><Globe className="h-3.5 w-3.5" aria-hidden="true" />{t(recommendImport ? "accounts.login_other" : "accounts.browser_login")}</Button>
      </div>
      {!recommendImport ? <Button size="sm" variant="ghost" className="mt-2 text-muted-foreground underline underline-offset-4" disabled={!!busy || loginRunning} onClick={() => void login(true)}><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.device_login")}</Button> : null}
      <section aria-label="API Key" className="mx-auto mt-5 max-w-lg space-y-3 border-t border-border pt-4">
        <p className="text-xs leading-relaxed text-muted-foreground">{t("accounts.api_intro")}</p>
        <Button size="sm" variant="secondary" disabled={!!busy || loginRunning} onClick={() => openApiKey()}><KeyRound className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.api_add")}</Button>
      </section>
      <p className="mt-4 text-xs text-muted-foreground">{t("accounts.add_hint")}</p>
    </section> : null}
    <div className="accounts-grid">
      {list?.accounts.map((account) => {
        const isRefreshing = refreshing.has(accountVersionKey(account));
        const status = account.status;
        const data = status?.data;
        const plan = data?.membershipLevel?.toLowerCase();
        const free = plan === "free";
        const personal = !!plan && ["guest", "free", "go", "plus", "pro", "prolite", "promax"].includes(plan);
        const seat = plan === "team" ? "standard" : plan === "self_serve_business_prolite" ? "premium" : plan === "self_serve_business_usage_based" ? "codex" : null;
        const resetCount = data?.resetCreditsAvailableCount;
        const resetCredits = data?.resetCredits ?? [];
        const missingResetDetails = resetCount == null ? 0 : Math.max(0, resetCount - resetCredits.length);
        const limits = account.current ? currentLimits : data;
        const monthly = account.current && currentLimits ? !hasShortQuotaWindows(currentLimits) : free;
        const windows = monthly
          ? [{ kind: "monthly", name: "accounts.window_monthly", window: limits?.weekly ?? limits?.session }]
          : [{ kind: "5h", name: "accounts.window_5hour", window: limits?.session }, { kind: "weekly", name: "accounts.window_weekly", window: limits?.weekly }];
        const partStale = (part: string) => !!status && (status.credentialVersion < account.credentialVersion || status.needsLogin || !!status.errors[part] || !!status.updatedAt[part] && Date.now() - Date.parse(status.updatedAt[part]) > 10 * 60_000);
        const limitsStale = partStale("limits");
        const subscriptionStale = partStale("subscription");
        const resetStale = partStale("resetCredits");
        const stale = limitsStale || subscriptionStale || resetStale || Object.keys(status?.errors ?? {}).length > 0;
        const updatedAt = Object.values(status?.updatedAt ?? {}).sort()[0];
        const partUpdates = Object.entries(status?.updatedAt ?? {}).map(([part, at]) => ({ part, time: new Date(at).toLocaleString(locale) }));
        const sharedUpdateTime = partUpdates.length === 3 && partUpdates.every(({ time }) => time === partUpdates[0].time) ? partUpdates[0].time : null;
        const switchToAccount = () => void run(account.id, async () => {
          const result = await switchAccount(account.id);
          if (result?.verified) setNotice(t(result.restartRequired ? "accounts.switch_notice" : "accounts.switched"));
        });
        const switchDisabled = !!busy || switching || !!list.switchError || !list.authContext || account.current;
        if (account.authMode === "apikey") return <article key={account.id} data-account-id={account.id} aria-current={account.current ? "true" : undefined} className="account-card">
          <header>
            <div className="account-identity"><h2>{account.email ?? "API Key"}</h2>{account.current ? <span className="account-current" title={t("accounts.current_hint")}><Check aria-hidden="true" />{t("accounts.current")}</span> : null}</div>
            <p className="account-workspace break-all">{account.baseUrl}</p>
          </header>
          <div className="account-membership">
            <span className="account-plan">API Key</span>
            <span className="min-w-0 truncate" title={account.profileName ?? undefined}>{account.profileName ? `-p ${account.profileName}` : t("accounts.api_saved")}</span>
          </div>
          <p className="py-4 text-sm leading-relaxed text-muted-foreground">{t("accounts.api_quota_hint")}</p>
          {profile?.id === account.id ? <div role="status" className="mb-3 space-y-1 text-xs">
            <code className="block select-all break-all rounded bg-background p-2">{profile.command}</code>
            <p>{t(profile.copied ? "accounts.api_copied" : "accounts.api_manual_copy")}</p>
          </div> : null}
          <footer className="account-footer">
            <Button size="sm" variant="secondary" disabled={switchDisabled} onClick={() => setPendingApiId(account.id)}>{t(account.current ? "accounts.current_account" : "accounts.api_default")}</Button>
            <div className="account-actions">
              <Button size="sm" disabled={!!busy || !list.authContext} onClick={() => void copyProfile(account.id)}><Copy className="h-3.5 w-3.5" aria-hidden="true" />{t("accounts.api_copy")}</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" className="account-icon-button" aria-label={t("accounts.more")}><Ellipsis className="h-3.5 w-3.5" aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={!!busy} onSelect={() => openApiKey(account)}>{t("accounts.profile_edit")}</DropdownMenuItem>
                  <DropdownMenuItem className="text-error-foreground" disabled={!!busy} onSelect={() => setPendingRemoval(account)}>{t("accounts.remove")}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </footer>
          {pendingApiId === account.id ? <dialog ref={apiSwitchDialog} role="alertdialog" aria-modal="true" aria-labelledby="api-switch-title" aria-describedby="api-switch-target api-switch-description" className="!m-auto w-[min(28rem,calc(100%-2rem))] space-y-4 rounded-xl border border-border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/40" onCancel={(event) => { event.preventDefault(); setPendingApiId(null); }}>
            <h2 id="api-switch-title" className="text-lg font-semibold">{t("accounts.api_default")}</h2>
            <div id="api-switch-target" className="break-all text-sm">
              <p className="font-medium">{account.email ?? "API Key"}</p>
              <p className="select-text text-muted-foreground">{account.baseUrl}</p>
            </div>
            <p id="api-switch-description" className="text-sm leading-relaxed text-muted-foreground">{t("accounts.api_default_confirm")}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" autoFocus onClick={() => setPendingApiId(null)}>{t("common.cancel")}</Button>
              <Button disabled={switchDisabled} onClick={() => { setPendingApiId(null); setProfile(null); switchToAccount(); }}>{t("accounts.api_default")}</Button>
            </div>
          </dialog> : null}
        </article>;
        return <article key={account.id} data-account-id={account.id} aria-current={account.current ? "true" : undefined} className="account-card">
          <header>
            <div className="account-identity"><h2>{account.email ?? account.identity.userId}</h2>{account.current ? <span className="account-current" title={t("accounts.current_hint")}><Check aria-hidden="true" />{t("accounts.current")}</span> : null}</div>
            <p className="account-workspace">{data?.workspaceName?.trim() || t(personal ? "accounts.personal_workspace" : "accounts.workspace_unknown")}</p>
          </header>
          <div className="account-membership">
            <span className="account-plan">{seat ? `Team · ${t(`accounts.seat_${seat}`)}` : data?.membershipLevel ?? t("accounts.unknown")}</span>
            <span className={!subscriptionStale && !free && data?.subscriptionActive ? "account-active" : undefined}>
              {!subscriptionStale && !free && data?.subscriptionActive ? <span className="account-dot" /> : null}
              {t(subscriptionStale ? "accounts.subscription_pending" : free ? "accounts.not_subscribed" : data?.subscriptionActive == null ? "accounts.unknown" : data.subscriptionActive ? "accounts.active" : "accounts.inactive")}
            </span>
            {free ? <span>· {t("accounts.free_quota")}</span> : <>
              {data?.subscriptionExpiresAt ? <span>{t("accounts.expires_on", { date: new Date(data.subscriptionExpiresAt).toLocaleDateString(locale, { month: "2-digit", day: "2-digit" }) })}{subscriptionStale ? ` · ${t("accounts.last_data")}` : ""}</span> : null}
              {!subscriptionStale && data?.subscriptionWillRenew != null ? <span>· {t(data.subscriptionWillRenew ? "accounts.auto_renew" : "accounts.no_renew")}</span> : null}
            </>}
          </div>
          <div className={`account-quotas${monthly ? " account-quotas-free" : ""}`}>
            {windows.map(({ kind, name, window }) => {
              const remaining = window ? Math.max(0, Math.min(100, Math.round(window.remainingPercent))) : null;
              const low = !limitsStale && !!window && window.remainingPercent < 30;
              return <section key={name} aria-label={t(name)} className={limitsStale ? "account-quota-stale" : low ? "account-quota-low" : undefined}>
                <div className="account-quota-name">{t(name)}{limitsStale ? ` · ${t("accounts.last_data")}` : low ? ` · ${t("accounts.low_quota")}` : ""}</div>
                <div className="account-amount"><span className="account-number">{remaining ?? "—"}{remaining != null ? <small>%</small> : null}</span><span className="account-remaining">{remaining != null ? t("limits.remaining") : t("accounts.unknown")}</span></div>
                <div className="account-meter" data-quota={kind} role="meter" aria-label={t(name)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={remaining ?? undefined} aria-valuetext={remaining == null ? t("accounts.unknown") : `${remaining}% ${t("limits.remaining")}`}><span style={{ width: `${remaining ?? 0}%` }} /></div>
                <p className="account-reset">{limitsStale ? t("accounts.reset_pending") : renderResetTime(window?.resetsAt ?? null, kind !== "5h")}</p>
              </section>;
            })}
          </div>
          <dl className="account-resources">
            <div><dt>{t(limitsStale ? "accounts.last_balance" : "accounts.credits")}</dt><dd>{data?.credits ? data.credits.unlimited ? t("accounts.unlimited") : data.credits.balance != null ? data.credits.balance : t("accounts.unknown") : t("accounts.unknown")}</dd></div>
            <div><dt>{t(resetStale ? "accounts.last_reset_credits" : "accounts.reset_credits")}</dt><dd>
              <details className="account-reset-details">
                <summary aria-label={`${t(resetStale ? "accounts.last_reset_credits" : "accounts.reset_credits")} · ${resetCount == null ? t("accounts.unknown") : t("limits.reset_credits_available", { count: resetCount })}`}>
                  {resetCount ?? t("accounts.unknown")} <small>{resetCount != null ? t(resetStale ? "accounts.reset_count" : "accounts.reset_available") : ""}</small>
                </summary>
                <div className="account-detail-body">
                  {resetCredits.map((credit) => <p key={credit.id}>{t("accounts.reset_credit_expiry", { time: credit.expiresAt ? new Date(credit.expiresAt).toLocaleString(locale) : t("accounts.unknown") })}</p>)}
                  {missingResetDetails > 0 ? <p>{t("limits.reset_credits_details_partial", { count: missingResetDetails })}</p> : null}
                  {!resetCredits.length && !missingResetDetails ? <p>{t(resetCount === 0 ? "limits.reset_credits_none" : "limits.reset_credits_details_unavailable")}</p> : null}
                </div>
              </details>
            </dd></div>
          </dl>
          {status?.needsLogin || stale ? <p role="status" className="account-warning"><TriangleAlert aria-hidden="true" />{t(status?.needsLogin ? "accounts.needs_login" : "accounts.stale")}{Object.keys(status?.errors ?? {}).length ? ` · ${Object.keys(status!.errors).map((part) => t(`accounts.part_${part}`)).join(" / ")}` : ""}</p> : null}
          <footer className="account-footer">
            <details className="account-details">
              <summary>{isRefreshing ? t("accounts.refreshing") : relativeUpdate(updatedAt)} · {t("accounts.data_details")}</summary>
              <div className="account-detail-body">
                {data ? <p>{t("accounts.data_source")} · {data.source}</p> : null}
                {data?.subscriptionExpiresAt ? <p>{t("accounts.expires")} · {new Date(data.subscriptionExpiresAt).toLocaleString(locale)}</p> : null}
                {sharedUpdateTime ? <p>{t("accounts.data_updated")} · {sharedUpdateTime}</p> : partUpdates.map(({ part, time }) => <p key={part}>{t(`accounts.updated_${part}`)} · {time}</p>)}
                {Object.entries(status?.errors ?? {}).map(([part, code]) => <p key={part} className="text-error-foreground">{t(`accounts.part_${part}`)}: {message(code)}</p>)}
              </div>
            </details>
            <div className="account-actions">
              <Button size="sm" variant="ghost" className="account-icon-button" aria-label={t("accounts.refresh")} title={t("accounts.refresh")} aria-busy={isRefreshing} disabled={isRefreshing} onClick={() => void refresh(account)}><RefreshCw className={`h-3.5 w-3.5${isRefreshing ? " animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" /></Button>
              {status?.needsLogin ? <Button size="sm" variant="secondary" disabled={!!busy || loginRunning} onClick={() => void login(false, account.id)}>{t("accounts.relogin")}</Button> : <Button size="sm" variant={account.current ? "secondary" : "primary"} disabled={switchDisabled} onClick={switchToAccount}>{t(account.current ? "accounts.current_account" : "accounts.switch")}</Button>}
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" className="account-icon-button" aria-label={t("accounts.more")} title={t("accounts.more")}><Ellipsis className="h-3.5 w-3.5" aria-hidden="true" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {status?.needsLogin ? <DropdownMenuItem disabled={switchDisabled} onSelect={switchToAccount}>{t("accounts.switch")}</DropdownMenuItem> : <DropdownMenuItem disabled={!!busy || loginRunning} onSelect={() => void login(false, account.id)}>{t("accounts.relogin")}</DropdownMenuItem>}
                  <DropdownMenuItem className="text-error-foreground" disabled={!!busy} onSelect={() => setPendingRemoval(account)}>{t("accounts.remove")}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </footer>
        </article>;
      })}
    </div>
    <p className="accounts-context"><Info aria-hidden="true" /><span>{t("accounts.history_scope")}</span></p>
    {pendingRemoval ? <dialog ref={removalDialog} role="alertdialog" aria-modal="true" aria-labelledby="account-removal-title" aria-describedby="account-removal-description" className="!m-auto w-[min(28rem,calc(100%-2rem))] space-y-4 rounded-xl border border-border bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/40" onCancel={(event) => { event.preventDefault(); setPendingRemoval(null); }}>
      <h2 id="account-removal-title" className="text-lg font-semibold">{t("accounts.remove")}</h2>
      <p className="break-words text-sm font-medium">{pendingRemoval.email ?? pendingRemoval.id}</p>
      <p id="account-removal-description" className="text-sm text-muted-foreground">{t(pendingRemoval.current ? "accounts.remove_current_confirm" : "accounts.remove_confirm")}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" autoFocus onClick={() => setPendingRemoval(null)}>{t("common.cancel")}</Button>
        <Button disabled={!!busy} onClick={() => { const id = pendingRemoval.id; setPendingRemoval(null); void run(id, () => removeCodexAccount(id)); }}>{t("accounts.remove")}</Button>
      </div>
    </dialog> : null}
  </section>;
}
