import { useEffect, useEffectEvent, useState } from "react";
import { ArrowRightLeft, ChevronDown, LoaderCircle, LogIn, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CodexSidebarLimits, hasShortQuotaWindows, isAccountConfigError, type CodexSidebarLimitsProps } from "@/components/codex-limits-card";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { accountVersionKey, type CodexAccounts } from "@/hooks/use-codex-accounts";
import { getAccountQuota, type CodexAccount, type getCurrentCodexQuota } from "@/lib/codex-accounts";
import { cn } from "@/lib/utils";

type QuotaAccount = { id: string; name: string; saved: CodexAccount | null; current: boolean };

function remaining(value?: number) {
  return value == null ? "—" : `${Math.max(0, Math.min(100, Math.round(value)))}%`;
}

export function CodexSidebarAccounts({ accounts, selectedId, onSelect, currentQuota, ...live }: Omit<CodexSidebarLimitsProps, "limits"> & {
  accounts: CodexAccounts;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  currentQuota: ReturnType<typeof getCurrentCodexQuota>;
}) {
  const { t } = useTranslation();
  const { list, listError, refresh, refreshing, refreshError, switching } = accounts;
  const [switchError, setSwitchError] = useState<string | null>(null);
  const pages: QuotaAccount[] = (list?.accounts ?? [])
    .filter((account) => account.authMode !== "apikey")
    .map((account) => ({ id: account.id, name: account.email ?? account.identity.userId, saved: account, current: account.current }));
  const currentIndex = pages.findIndex((page) => page.current);
  if (currentIndex > 0) pages.unshift(pages.splice(currentIndex, 1)[0]);
  if (currentIndex < 0 && list?.currentChatgpt) {
    const identity = list.currentIdentity;
    pages.unshift({
      id: `current:${JSON.stringify(identity ?? list.authContext)}`,
      name: list.currentChatgpt.email ?? identity?.userId ?? "ChatGPT",
      saved: null,
      current: true,
    });
  }

  const currentId = pages[0]?.current ? pages[0].id : null;
  const selectedIndex = pages.findIndex((page) => page.id === selectedId);
  useEffect(() => {
    if (selectedId && (selectedIndex < 0 || selectedId === currentId)) onSelect(null);
  }, [selectedId, selectedIndex, currentId, onSelect]);
  const index = Math.max(0, selectedIndex);
  const page = pages[index];
  const saved = page?.saved && (!page.current || page.saved.credentialVersion === list?.currentCredentialVersion) ? page.saved : null;
  const isCurrentQuota = !saved || page?.current;
  const { status, limits } = isCurrentQuota ? currentQuota : getAccountQuota(saved);
  const failure = saved && refreshError(saved);
  // A blocked snapshot cannot identify the current account, even if its quota is cached.
  const configError = list?.switchError && isAccountConfigError(list.switchError) ? list.switchError : null;
  const needsQuota = !configError && !!saved && !page?.current && !failure && (!status || status.credentialVersion < saved.credentialVersion);
  const versionKey = saved && accountVersionKey(saved);
  const fetchMissing = useEffectEvent(() => { if (saved && needsQuota) void refresh(saved, true); });
  useEffect(() => { fetchMissing(); }, [needsQuota, versionKey]);

  const select = (target: QuotaAccount) => {
    setSwitchError(null);
    onSelect(target.current ? null : target.id);
  };
  const switchToPreview = async () => {
    if (!saved || page.current) return;
    setSwitchError(null);
    if (status?.needsLogin) {
      accounts.setReloginId(saved.id);
      live.onManageAccounts?.();
      return;
    }
    try {
      const result = await accounts.switchAccount(saved.id);
      if (result && !result.verified) setSwitchError("generic");
    } catch (error) {
      setSwitchError(String(error).split(":")[0]);
    } finally {
      await accounts.reload();
    }
  };
  const name = page && <span className={cn("block min-w-0 truncate font-medium", live.compact && "text-[10px] leading-6")} title={page.name}>{page.name}</span>;
  const loadingQuota = !!versionKey && (refreshing.has(versionKey) || needsQuota && !listError);
  const actionLabel = t(status?.needsLogin ? "accounts.relogin" : "accounts.switch");
  const ActionIcon = switching ? LoaderCircle : status?.needsLogin ? LogIn : ArrowRightLeft;
  const account = page && {
    selector: pages.length < 2 ? name : <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={switching} aria-label={`${t("limits.select_account")} · ${page.name}`} className="flex min-w-0 max-w-full items-center gap-0.5 rounded-sm hover:text-primary focus-visible:ring-2 focus-visible:ring-ring">
          {name}
          {!live.compact ? <ChevronDown className="size-3 shrink-0" aria-hidden="true" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" collisionPadding={8} className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto">
        {pages.map((target) => {
          const quota = target.current ? currentQuota : getAccountQuota(target.saved);
          const { limits, status } = quota;
          const short = hasShortQuotaWindows(limits) || limits?.session?.windowMinutes === 300 || limits?.weekly?.windowMinutes === 10080;
          const duplicate = pages.some((other) => other !== target && other.name === target.name);
          const workspace = limits?.workspaceName || target.saved?.identity.workspaceId || list?.currentIdentity?.workspaceId;
          return <DropdownMenuItem key={target.id} onSelect={() => select(target)} className={cn("flex-col items-stretch gap-1 text-xs focus:bg-muted", target.id === page.id && "bg-primary/5")}>
            <span className="flex items-center gap-2 font-medium">
              <span className="truncate" title={target.name}>{target.name}</span>
              {target.current ? <span className="shrink-0 text-primary">{t("limits.current_account")}</span> : null}
            </span>
            {duplicate ? <span className="truncate text-muted-foreground" title={workspace}>{workspace}</span> : null}
            <span className="flex flex-wrap gap-x-3 tabular-nums text-muted-foreground">
              {status?.needsLogin ? t("accounts.relogin") : !limits ? "—" : short ? <>
                <span>{t("accounts.window_5hour")} {remaining(limits.session?.remainingPercent)}</span>
                <span>{t("accounts.window_weekly")} {remaining(limits.weekly?.remainingPercent)}</span>
              </> : <span>{t("accounts.window_monthly")} {remaining((limits.weekly ?? limits.session)?.remainingPercent)}</span>}
            </span>
          </DropdownMenuItem>;
        })}
        <DropdownMenuItem className="gap-2 border-t border-border text-xs focus:bg-muted" onSelect={live.onManageAccounts}>
          <Users className="size-3.5" aria-hidden="true" />{t("limits.manage_accounts")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>,
    current: page.current,
    switching,
    onPageChange: pages.length > 1 ? (step: number) => select(pages[(index + step + pages.length) % pages.length]) : undefined,
    action: !page.current && saved ? (
      <Button type="button" size="sm" className="h-8 min-w-0 flex-1 gap-1 px-1.5 text-xs" aria-label={actionLabel} title={`${actionLabel} · ${page.name}`} aria-busy={switching}
        disabled={switching || !!list?.switchError || !list?.authContext || loadingQuota || live.isWindowActivating || list.loginTask?.state === "running"} onClick={switchToPreview}>
        <ActionIcon className={cn("size-3 shrink-0", switching && "animate-spin")} aria-hidden="true" />
        <span className="truncate">{status?.needsLogin ? actionLabel : t("limits.switch_account")}</span>
      </Button>
    ) : null,
    switchError: !page.current && switchError ? t(`accounts.errors.${switchError}`, { defaultValue: t("accounts.errors.generic") }) : null,
  };
  const error = failure || status?.errors.credentials || status?.errors.limits || (needsQuota ? listError : null);
  if (isCurrentQuota) {
    return <CodexSidebarLimits
      {...live}
      account={account}
      limits={limits}
      error={configError || (currentQuota.newerLive ? live.error : error || (currentQuota.showLive || !status ? live.error : null))}
      isLimitsRefreshing={live.isLimitsRefreshing || !!versionKey && refreshing.has(versionKey)}
    />;
  }

  return <CodexSidebarLimits
    compact={live.compact}
    account={account}
    limits={limits}
    error={configError || error}
    isLimitsRefreshing={configError ? live.isLimitsRefreshing : loadingQuota}
    onRefreshLimits={configError ? live.onRefreshLimits : () => void refresh(saved)}
  />;
}
