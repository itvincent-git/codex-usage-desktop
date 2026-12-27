import { Download, FileSpreadsheet, FileText, Info, RefreshCcw, Cpu, FolderGit2, CalendarDays, User, Sparkles, Building2, Wallet } from "lucide-react";
import { RangeSwitcher } from "@/components/range-switcher";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CodexLimitsResponse, ExportFormat, OverviewResponse, RangeKey } from "@/lib/api";
import { formatCompactNumber, formatCurrencyShort, formatPercent } from "@/lib/formatters";
import { formatDuration, getRangeLabel } from "@/lib/usage-dashboard";
import type { MetricCardData } from "@/lib/usage-dashboard";
import { UsageTrendsCard, type TrendView } from "@/components/usage-trends-card";
import { useState } from "react";
import { cn } from "@/lib/utils";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import { projectLabel } from "@/lib/project-reference";

type Project = OverviewResponse["projects"][number];

type DashboardHeroCardProps = {
  overview: OverviewResponse;
  range: RangeKey;
  isBusy: boolean;
  isExporting: ExportFormat | null;
  onRangeChange: (range: RangeKey) => void;
  onExport: (format: ExportFormat) => void;
  onProjectClick: (project: Project) => void;
  onModelClick: (model: string) => void;
  onDateClick: (date: string) => void;
  metrics: MetricCardData[];
  codexLimits: CodexLimitsResponse | null;
};

export function DashboardHeroCard({
  overview,
  range,
  isBusy,
  isExporting,
  onRangeChange,
  onExport,
  onProjectClick,
  onModelClick,
  onDateClick,
  metrics,
  codexLimits,
}: DashboardHeroCardProps) {
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<"projects" | "models" | "dates">("projects");

  const [trendView, setTrendView] = useState<TrendView>("cost");
  const quotaTotal = (key: "fiveHourPercent" | "weeklyPercent") => {
    const values = overview.daily.map((day) => day[key]).filter((value) => value != null);
    return values.length ? `≈${formatPercent(values.reduce((sum, value) => sum + value, 0) / 100)}` : "—";
  };

  const totalCost = overview.totals.costUSD;
  const models = overview.models ?? [];
  const projects = overview.projects ?? [];

  const buildCostDrivers = (items: Array<{ label: string; costUSD: number; title?: string; onClick: () => void }>) =>
    [...items]
      .sort((left, right) => right.costUSD - left.costUSD)
      .slice(0, 3)
      .map((item) => ({
        ...item,
        share: totalCost > 0 ? item.costUSD / totalCost : 0,
      }));

  const topModels = buildCostDrivers(models.map((model) => ({ label: model.model, costUSD: model.costUSD, onClick: () => onModelClick(model.model) })));
  const topProjects = buildCostDrivers(projects.map((project) => ({ label: projectLabel(project), title: project.project, costUSD: project.costUSD, onClick: () => onProjectClick(project) })));
  const topDates = buildCostDrivers(overview.daily.map((day) => ({ label: day.date, costUSD: day.costUSD, onClick: () => onDateClick(day.date) })));
  const subscriptionExpiryLabel = formatSubscriptionExpiry(codexLimits?.subscriptionExpiresAt ?? null, t);
  const membershipLevel = codexLimits?.membershipLevel?.toLowerCase();
  const membershipLabel = membershipLevel === "team" || membershipLevel === "business"
    ? "Business"
    : codexLimits?.membershipLevel;
  const credits = codexLimits?.credits;
  const creditsBalance = credits?.unlimited
    ? t("limits.credits_unlimited")
    : credits?.balance?.trim() || (credits?.hasCredits === false ? "0" : t("limits.credits_unavailable"));

  const activeTabDrivers = activeTab === "models" 
    ? topModels 
    : activeTab === "projects" 
    ? topProjects 
    : topDates;

  return (
    <Card data-testid="dashboard-hero" className="overflow-hidden rounded-lg border-border/80 bg-gradient-to-br from-surface via-surface to-primary/5">
      <div className="p-4 lg:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{t("hero.overview_label", { defaultValue: "Overview" })}</p>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2.5xl font-bold tracking-display text-foreground sm:text-3xl">
                {t("hero.title")}
              </h1>
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" aria-label={t("hero.total_cost_label")} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                    <Info className="h-4 w-4" aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent aria-label={t("hero.total_cost_label")} className="text-sm">
                  <p className="font-semibold">{t("hero.total_cost_label")} (USD)</p>
                  <p className="mt-1 leading-relaxed text-muted-foreground">{t("hero.subtitle")}</p>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:justify-end">
            <RangeSwitcher value={range} onChange={onRangeChange} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="lg" disabled={isBusy}>
                  <Download className="h-4 w-4" />
                  {isExporting === null ? t("hero.export") : t("hero.exporting")}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onExport("xlsx")}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" />
                  {t("hero.export_excel")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onExport("markdown")}>
                  <FileText className="mr-2 h-4 w-4" />
                  {t("hero.export_markdown")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="mt-3.5 grid gap-4 lg:grid-cols-[0.8fr_1.4fr] lg:gap-5">
          <div className="flex flex-col justify-between gap-3.5">
            <div className="space-y-3.5">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-muted-foreground">{t("hero.total_cost_label")} (USD) · {getRangeLabel(range, t)}</p>
                <div className="flex flex-wrap items-end gap-2.5">
                  <p className="font-display text-4xl font-bold tracking-display text-foreground sm:text-5xl">
                    {formatCurrencyShort(overview.totals.costUSD)}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-sm font-medium">
                    <span className="text-success-foreground">{formatCompactNumber(overview.totals.totalTokens)} tokens</span>
                    <button
                      type="button"
                      data-testid="quota-totals"
                      className="flex flex-1 flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground hover:text-foreground hover:underline"
                      onClick={() => setTrendView("quota")}
                    >
                      <span className="whitespace-nowrap">{t("trends.five_hour_usage")} {quotaTotal("fiveHourPercent")}</span>
                      <span className="whitespace-nowrap">{t("trends.weekly_monthly_usage")} {quotaTotal("weeklyPercent")}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Account and Membership Info */}
              {codexLimits && (
                <div className="pt-2 flex flex-wrap items-center gap-3 border-t border-border/30 text-xs">
                  {codexLimits?.account && (
                    <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                      <User className="h-3.5 w-3.5 text-muted-foreground/60" />
                      <span>{codexLimits.account}</span>
                    </div>
                  )}
                  {codexLimits?.workspaceName && (
                    <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground/60" />
                      <span>{codexLimits.workspaceName}</span>
                    </div>
                  )}
                  {membershipLevel && (
                    <div className="flex items-center gap-1.5">
                      <span className={cn(
                        "rounded-full px-2 py-0.5 text-xs font-semibold uppercase tracking-wider flex items-center gap-1 border",
                        membershipLevel === "plus" || membershipLevel === "pro" || membershipLevel === "prolite"
                          ? "bg-indigo-500/10 border-indigo-500/25 text-indigo-400"
                          : membershipLevel === "team" || membershipLevel === "business" || membershipLevel === "enterprise"
                          ? "bg-purple-500/10 border-purple-500/25 text-purple-400"
                          : "bg-muted/50 border-border/40 text-muted-foreground"
                      )}>
                        {["plus", "pro", "prolite", "team", "business", "enterprise"].includes(membershipLevel) && (
                          <Sparkles className="h-2.5 w-2.5" />
                        )}
                        {membershipLabel}
                      </span>
                    </div>
                  )}
                  {subscriptionExpiryLabel && (
                    <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                      <CalendarDays className="h-3.5 w-3.5 text-muted-foreground/60" />
                      <span>{subscriptionExpiryLabel}</span>
                      {codexLimits?.subscriptionWillRenew === false && (
                        <span className="text-muted-foreground/50">· {t("limits.auto_renew_off", { defaultValue: "Auto-renew off" })}</span>
                      )}
                    </div>
                  )}
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted-foreground font-medium" data-testid="credits-balance">
                    <Wallet className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />
                    <span className="min-w-0">{t("limits.credits_balance")}: <span className="break-all font-mono text-foreground">{creditsBalance}</span></span>
                    {codexLimits.creditsIsMock ? (
                      <span className="rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-xs text-warning-foreground">{t("limits.credits_mock")}</span>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* Cost Drivers tabbed view */}
            <div className="rounded-lg border border-border/60 bg-surface/55 p-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-primary" />
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground">{t("hero.cost_drivers", { defaultValue: "Cost Drivers" })}</span>
                </div>
                
                {/* Tabs */}
                <div className="flex p-0.5 bg-muted/40 rounded-md border border-border/40 text-xs font-medium">
                  {(["projects", "models", "dates"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      aria-pressed={activeTab === tab}
                      onClick={() => setActiveTab(tab)}
                      className={cn(
                        "min-h-8 px-2 py-1 rounded-sm capitalize transition-colors",
                        activeTab === tab 
                          ? "bg-background text-foreground shadow-sm font-semibold" 
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab === "projects" ? t("common.project") : tab === "models" ? t("common.model") : t("common.date")}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tab Contents */}
              <div className="space-y-2">
                {activeTabDrivers.length > 0 ? (
                  activeTabDrivers.map((item, index) => (
                    <button
                      key={`${item.label}-${index}`}
                      type="button"
                      aria-label={item.label}
                      title={item.title ?? item.label}
                      onClick={item.onClick}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-md text-left hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-muted/50 border border-border/40 text-xs font-bold text-muted-foreground">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-foreground">
                            {item.label}
                          </span>
                          <span className="shrink-0 font-mono text-xs font-bold text-foreground">
                            {formatCurrencyShort(item.costUSD)}
                          </span>
                        </span>
                        <span className="mt-1 flex items-center gap-1.5">
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted/60">
                            <span className="block h-full rounded-full bg-gradient-to-r from-primary to-indigo-500 transition-all duration-500" style={{ width: `${Math.min(Math.max(item.share, 0), 1) * 100}%` }} />
                          </span>
                          <span className="w-8 shrink-0 text-right text-xs font-semibold text-muted-foreground">
                            {formatPercent(item.share)}
                          </span>
                        </span>
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="py-2 text-center text-xs text-muted-foreground">{t("project_modal.no_sessions")}</p>
                )}
              </div>
            </div>
          </div>

          <div className="min-w-0 lg:h-full flex flex-col">
            <UsageTrendsCard
              viewState={[trendView, setTrendView]}
              daily={overview.daily}
              metrics={metrics}
              cacheHitRate={overview.totals.cacheHitRate}
              chartHeight="100%"
              className="flex-1 border-border/70 bg-surface/55 hover:translate-y-0 hover:shadow-none shadow-sm"
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

function formatSubscriptionExpiry(expiresAt: string | null, t?: any) {
  if (!expiresAt) {
    return null;
  }

  // ChatGPT's API includes a 24-hour grace period on the token entitlement.
  // Subtract 1 day to match the user's actual billing cycle date.
  const expiresDate = dayjs(expiresAt).subtract(1, "day");
  if (!expiresDate.isValid()) {
    return null;
  }

  const daysLeft = Math.max(0, Math.ceil(expiresDate.diff(dayjs(), "day", true)));
  const daysLeftLabel = t
    ? (daysLeft === 1 ? t("limits.days_left_one") : t("limits.days_left_other", { count: daysLeft }))
    : (daysLeft === 1 ? "1 day left" : `${daysLeft} days left`);

  return t
    ? t("limits.subscription_expires", { date: expiresDate.format("YYYY-MM-DD"), timeLeft: daysLeftLabel })
    : `Expires ${expiresDate.format("YYYY-MM-DD")} (${daysLeftLabel})`;
}
