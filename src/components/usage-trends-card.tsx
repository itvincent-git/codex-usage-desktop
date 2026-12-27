import { Bar, CartesianGrid, ComposedChart, Line, Area, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { createPortal } from "react-dom";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { OverviewResponse } from "@/lib/api";
import { formatCompactNumber, formatCurrencyShort, formatNumber, formatPercent } from "@/lib/formatters";
import { formatTrendDateLabel, getYAxisWidth } from "@/lib/usage-dashboard";
import type { MetricCardData, MetricCardKind } from "@/lib/usage-dashboard";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

type UsageTrendsCardProps = {
  daily: OverviewResponse["daily"];
  metrics: MetricCardData[];
  cacheHitRate: number;
  chartHeight?: number | string;
  className?: string;
  title?: string;
  compact?: boolean;
  viewState?: [TrendView, (view: TrendView) => void];
};

const summaryStyles: Record<MetricCardKind, { accent: string; dot: string }> = {
  tokens: { accent: "group-hover:border-blue-500/30", dot: "bg-blue-500" },
  average: { accent: "group-hover:border-violet-500/30", dot: "bg-violet-500" },
  cache: { accent: "group-hover:border-success/30", dot: "bg-success" },
  costPerMillion: { accent: "group-hover:border-warning/30", dot: "bg-warning" },
};

const chartLegend = [
  { dataKey: "inputTokens", labelKey: "project_modal.input", defaultLabel: "Input", className: "bg-blue-600/75" },
  { dataKey: "cachedInputTokens", labelKey: "project_modal.cached", defaultLabel: "Cached", className: "bg-success/80" },
  { dataKey: "outputTokens", labelKey: "project_modal.output", defaultLabel: "Output", className: "bg-violet-600/70" },
  { dataKey: "costUSD", labelKey: "common.cost", defaultLabel: "Cost", className: "bg-primary" },
] as const;

const quotaLegend = [
  { dataKey: "fiveHourPercent", labelKey: "trends.five_hour_usage", defaultLabel: "5h usage", className: "border-orange-500", stroke: "#f97316", dash: undefined },
  { dataKey: "weeklyPercent", labelKey: "trends.weekly_monthly_usage", defaultLabel: "Weekly/monthly usage", className: "border-rose-500 border-dashed", stroke: "#f43f5e", dash: "5 4" },
] as const;

type ChartSeriesKey = (typeof chartLegend)[number]["dataKey"] | (typeof quotaLegend)[number]["dataKey"];
export type TrendView = "cost" | "quota";

export const UsageTrendTooltip = ({ active, payload, label, t, compact = false, view = "cost" }: any) => {
  if (active && payload && payload.length) {
    const day = payload[0]?.payload;
    const input = day?.inputTokens ?? payload.find((p: any) => p.dataKey === "inputTokens")?.value ?? 0;
    const cached = day?.cachedInputTokens ?? payload.find((p: any) => p.dataKey === "cachedInputTokens")?.value ?? 0;
    const output = day?.outputTokens ?? payload.find((p: any) => p.dataKey === "outputTokens")?.value ?? 0;
    const cost = day?.costUSD ?? payload.find((p: any) => p.dataKey === "costUSD")?.value ?? 0;
    const total = day?.totalTokens ?? payload.find((p: any) => p.dataKey === "totalTokens")?.value ?? input + cached + output;

    return (
      <div className={cn("select-none rounded-lg border border-border/70 bg-surface shadow-xl", compact ? "min-w-36 p-2" : "min-w-[220px] p-3.5")}>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {compact ? label : day?.date ?? label}
        </p>
        <div className="space-y-1.5 text-xs">
          <div className="mb-1.5 flex items-center justify-between gap-4 border-b border-border/60 pb-1.5 font-semibold text-foreground">
            <span>{t("trends.total_tokens", { defaultValue: "Total Tokens" })}</span>
            <span>{formatNumber(total)}</span>
          </div>

          {!compact ? <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-blue-600/75" />
              {t("project_modal.input", { defaultValue: "Input" })}
            </span>
            <span className="font-mono font-medium text-foreground">{formatNumber(input)}</span>
          </div> : null}

          {!compact ? <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-success/80" />
              {t("project_modal.cached", { defaultValue: "Cached" })}
            </span>
            <span className="font-mono font-medium text-foreground">{formatNumber(cached)}</span>
          </div> : null}

          {!compact ? <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-violet-600/70" />
              {t("project_modal.output", { defaultValue: "Output" })}
            </span>
            <span className="font-mono font-medium text-foreground">{formatNumber(output)}</span>
          </div> : null}

          {!compact && view === "quota" ? <div className="mt-1.5 space-y-1.5 border-t border-border/60 pt-1.5">
            {quotaLegend.map((item) => {
              const value = day?.[item.dataKey] ?? payload.find((p: any) => p.dataKey === item.dataKey)?.value;
              return (
                <div key={item.dataKey} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <span className={cn("w-3 border-t-2", item.className)} />
                    {t(item.labelKey)}
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {value == null ? t("trends.no_data") : t("trends.approx_percent", { value: formatPercent(value / 100) })}
                  </span>
                </div>
              );
            })}
            <p className="max-w-64 text-xs leading-relaxed text-muted-foreground">{t("trends.quota_note")}</p>
          </div> : <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-border/60 pt-1.5 font-semibold text-primary">
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-primary" />
              {t("common.cost", { defaultValue: "Cost" })}
            </span>
            <span className="font-mono">{formatCurrencyShort(cost)}</span>
          </div>}
        </div>
      </div>
    );
  }

  return null;
};

export function UsageTrendsCard({ daily, metrics, cacheHitRate, chartHeight = 300, className, title, compact = false, viewState }: UsageTrendsCardProps) {
  const { t } = useTranslation();
  const gradientId = useId().replace(/:/g, "");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const exitButtonRef = useRef<HTMLButtonElement>(null);
  useModalFocus(dialogRef, exitButtonRef, () => setIsFullscreen(false), isFullscreen, {
    isolateBackground: true,
    restoreFocusRef: expandButtonRef,
  });
  const localView = useState<TrendView>("cost");
  const [view, setView] = viewState ?? localView;
  const isQuotaView = !compact && view === "quota";
  const [hiddenSeries, setHiddenSeries] = useState<Set<ChartSeriesKey>>(() => new Set());
  const hasFiveHour = daily.some((day) => day.fiveHourPercent != null);
  const hasWeekly = daily.some((day) => day.weeklyPercent != null);
  const trendData = daily.map((day) => ({
    date: day.date,
    shortDate: formatTrendDateLabel(day.date),
    inputTokens: Math.max(day.inputTokens - day.cachedInputTokens, 0),
    cachedInputTokens: day.cachedInputTokens,
    outputTokens: day.outputTokens,
    totalTokens: day.totalTokens,
    costUSD: day.costUSD,
    fiveHourPercent: day.fiveHourPercent ?? (hasFiveHour && day.totalTokens === 0 ? 0 : null),
    weeklyPercent: day.weeklyPercent ?? (hasWeekly && day.totalTokens === 0 ? 0 : null),
  }));

  const maxDailyTokens = Math.max(...daily.map((day) => day.totalTokens), 1);
  const maxDailyCost = Math.max(...daily.map((day) => day.costUSD), 0);
  const tokenAxisWidth = getYAxisWidth(maxDailyTokens, formatCompactNumber, 64);
  const costAxisWidth = getYAxisWidth(maxDailyCost, formatCurrencyShort, 72);
  const maxDailyQuota = Math.max(...daily.flatMap((day) => [day.fiveHourPercent ?? 0, day.weeklyPercent ?? 0]), 1);
  const quotaAxisWidth = getYAxisWidth(maxDailyQuota, (value) => `${formatNumber(value)}%`, 72);
  const hasQuotaData = hasFiveHour || hasWeekly;

  const toggleSeries = (dataKey: ChartSeriesKey) => {
    setHiddenSeries((current) => {
      const next = new Set(current);
      if (next.has(dataKey)) next.delete(dataKey);
      else next.add(dataKey);
      return next;
    });
  };

  useEffect(() => {
    if (!isFullscreen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isFullscreen]);

  const card = (
    <Card
      data-testid="usage-trends-card"
      className={cn(
        "rounded-lg h-full flex flex-col",
        className,
        isFullscreen && "w-full border-border bg-surface hover:translate-y-0 hover:shadow-none",
      )}
    >
      {compact ? <div className="flex items-center gap-3 px-1 text-xs text-muted-foreground"><span className="sr-only">{title}</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-success/80" />{t("trends.total_tokens")}</span><span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-primary" />{t("common.cost")}</span></div> : <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-end gap-y-2 space-y-0 border-b border-border/80 p-2 sm:px-3 sm:py-1.5">
        {title ? <span className="mr-auto text-xs font-semibold text-foreground">{title}</span> : null}
        <span className="sr-only">{t("trends.total_token_trend", { defaultValue: "Total Token Trend" })}</span>
        <div role="group" aria-label={t("trends.view_label")} className="mr-3 inline-flex shrink-0 rounded-md border border-border/70 p-0.5">
          {(["cost", "quota"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              className={cn(
                "min-h-8 rounded-sm px-2 py-1 text-xs font-semibold transition-colors",
                view === mode ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => setView(mode)}
            >
              {t(`trends.view_${mode}`)}
            </button>
          ))}
        </div>
        <span className="sr-only">{t(isQuotaView ? "trends.quota_trend" : "trends.cost_trend")}</span>
        <div role="group" aria-label={t("trends.legend_label")} className="flex flex-1 flex-wrap items-center justify-end gap-x-2 gap-y-1 text-xs font-semibold text-muted-foreground">
          {chartLegend.filter((item) => !isQuotaView || item.dataKey !== "costUSD").map((item) => (
            <button
              key={item.dataKey}
              type="button"
              aria-pressed={!hiddenSeries.has(item.dataKey)}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded-sm px-1 transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15",
                hiddenSeries.has(item.dataKey) && "opacity-35",
              )}
              onClick={() => toggleSeries(item.dataKey)}
            >
              <span className={cn("h-2 w-2 rounded-full", item.className)} />
              {t(item.labelKey, { defaultValue: item.defaultLabel })}
            </button>
          ))}
          {isQuotaView ? quotaLegend.map((item) => (
            <button
              key={item.dataKey}
              type="button"
              aria-pressed={!hiddenSeries.has(item.dataKey)}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded-sm px-1 transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15",
                hiddenSeries.has(item.dataKey) && "opacity-35",
              )}
              onClick={() => toggleSeries(item.dataKey)}
            >
              <span className={cn("w-3 border-t-2", item.className)} />
              {t(item.labelKey, { defaultValue: item.defaultLabel })}
            </button>
          )) : null}
        </div>
        <button
          ref={isFullscreen ? exitButtonRef : expandButtonRef}
          type="button"
          className="ml-2 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
          aria-label={t(isFullscreen ? "trends.exit_fullscreen" : "trends.enter_fullscreen")}
          title={t(isFullscreen ? "trends.exit_fullscreen" : "trends.enter_fullscreen")}
          onClick={() => setIsFullscreen((fullscreen) => !fullscreen)}
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      </CardHeader>}
      <CardContent className={cn("usage-trends-content flex flex-1 flex-col justify-between", compact ? "p-0" : "space-y-3 p-3 sm:p-3.5")}>
        <div
          style={
            typeof chartHeight === "number"
              ? { height: chartHeight, minHeight: chartHeight }
              : { height: chartHeight }
          }
          onClick={!compact && !isQuotaView ? () => setView("quota") : undefined}
          className={cn("relative min-w-0", !compact && !isQuotaView && "cursor-pointer", typeof chartHeight === "string" && "flex-1 min-h-[145px]")}
        >
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
            <ComposedChart data={trendData} barGap={4} barCategoryGap={compact ? "10%" : "32%"} margin={compact ? { top: 8, right: 4, left: 4, bottom: 0 } : { top: 18, right: 10, left: 4, bottom: 6 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.1} />
                  <stop offset="80%" stopColor="rgb(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              {!compact ? <CartesianGrid stroke="rgb(var(--border) / 0.45)" strokeDasharray="3 8" vertical={false} /> : null}
              <XAxis
                dataKey="shortDate"
                dy={compact ? 2 : 10}
                interval="preserveStartEnd"
                minTickGap={12}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 12 }}
              />
              <YAxis
                yAxisId="tokens"
                hide={compact}
                width={tokenAxisWidth}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "rgb(var(--muted-foreground))", fontSize: 12 }}
                tickFormatter={(value) => formatCompactNumber(Number(value))}
              />
              <YAxis
                yAxisId="metric"
                hide={compact}
                orientation="right"
                width={isQuotaView ? quotaAxisWidth : costAxisWidth}
                domain={isQuotaView ? [0, "auto"] : undefined}
                allowDecimals={!isQuotaView}
                tickLine={false}
                axisLine={false}
                tick={{ fill: isQuotaView ? "rgb(var(--muted-foreground))" : "rgb(var(--primary))", fontSize: 12 }}
                tickFormatter={(value) => isQuotaView ? `${formatNumber(Number(value))}%` : formatCurrencyShort(Number(value))}
              />
              <Tooltip
                content={<UsageTrendTooltip t={t} compact={compact} view={view} />}
                includeHidden
                cursor={{ stroke: "rgb(var(--primary) / 0.22)", strokeDasharray: "4 4", strokeWidth: 1 }}
                wrapperStyle={{ zIndex: 10 }}
              />

              {!compact && !isQuotaView ? <Area
                yAxisId="metric"
                type="monotone"
                dataKey="costUSD"
                fill={`url(#${gradientId})`}
                stroke="none"
                activeDot={false}
                hide={hiddenSeries.has("costUSD")}
                isAnimationActive={false}
              /> : null}

              {compact ? <Bar
                yAxisId="tokens"
                dataKey="totalTokens"
                fill="rgb(var(--success) / 0.78)"
                maxBarSize={20}
                radius={[2, 2, 0, 0]}
                isAnimationActive={false}
              /> : null}
              {!compact ? <Bar
                yAxisId="tokens"
                dataKey="inputTokens"
                name="Input tokens"
                stackId="tokens"
                fill="rgb(37 99 235 / 0.72)"
                maxBarSize={24}
                hide={hiddenSeries.has("inputTokens")}
                isAnimationActive={false}
              /> : null}
              {!compact ? <Bar
                yAxisId="tokens"
                dataKey="cachedInputTokens"
                name="Cached input tokens"
                stackId="tokens"
                fill="rgb(var(--success) / 0.78)"
                maxBarSize={24}
                hide={hiddenSeries.has("cachedInputTokens")}
                isAnimationActive={false}
              /> : null}
              {!compact ? <Bar
                yAxisId="tokens"
                dataKey="outputTokens"
                name="Output tokens"
                stackId="tokens"
                fill="rgb(124 58 237 / 0.72)"
                maxBarSize={24}
                radius={[5, 5, 0, 0]}
                hide={hiddenSeries.has("outputTokens")}
                isAnimationActive={false}
              /> : null}

              {!isQuotaView ? <Line
                yAxisId="metric"
                type="monotone"
                dataKey="costUSD"
                name="Cost (USD)"
                stroke="rgb(var(--primary))"
                strokeWidth={compact ? 2.5 : 2.75}
                dot={compact ? false : { r: 2.8, strokeWidth: 1.5, fill: "rgb(var(--surface))" }}
                activeDot={compact ? { r: 3 } : { r: 5.5, strokeWidth: 2.25, fill: "rgb(var(--surface))" }}
                hide={hiddenSeries.has("costUSD")}
                isAnimationActive={false}
              /> : quotaLegend.map((item) => (
                <Line
                  key={item.dataKey}
                  yAxisId="metric"
                  type="linear"
                  dataKey={item.dataKey}
                  name={t(item.labelKey)}
                  stroke={item.stroke}
                  strokeDasharray={item.dash}
                  strokeWidth={2.5}
                  dot={{ r: 2.8, strokeWidth: 1.5, fill: "rgb(var(--surface))" }}
                  activeDot={{ r: 5.5, strokeWidth: 2.25, fill: "rgb(var(--surface))" }}
                  connectNulls
                  hide={hiddenSeries.has(item.dataKey)}
                  isAnimationActive={false}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          {isQuotaView && !hasQuotaData ? <p role="status" className="pointer-events-none absolute inset-x-0 top-2 text-center text-xs text-muted-foreground">{t("trends.quota_no_data")}</p> : null}
        </div>

        {metrics.length > 0 ? <div className="trend-metrics grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70">
          {metrics.map((metric) => (
            <SummaryCell key={metric.label} metric={metric} cacheHitRate={cacheHitRate} />
          ))}
        </div> : null}
      </CardContent>
    </Card>
  );

  return isFullscreen
    ? createPortal(
        <div
          ref={dialogRef}
          className="absolute inset-0 z-[100] flex bg-background p-3 sm:p-5"
          role="dialog"
          aria-label={title ?? t("trends.title")}
        >
          {card}
        </div>,
        document.querySelector("[data-app-content]") ?? document.body,
      )
    : card;
}

function SummaryCell({
  metric,
  cacheHitRate,
}: {
  metric: MetricCardData;
  cacheHitRate: number;
}) {
  const style = summaryStyles[metric.kind];

  return (
    <div className={cn(
      "group relative min-w-0 bg-surface p-2 sm:p-2.5 transition-all duration-300 hover:bg-muted",
      style.accent,
    )}>
      <div className="flex min-h-[56px] flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 flex-1 min-w-[5rem]">
          <div className="flex items-center gap-2">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", style.dot)} />
            <p className="min-w-0 break-words text-xs uppercase font-bold text-muted-foreground leading-none">
              {metric.label}
            </p>
          </div>
          <div className="pt-0.5">
            <p className="break-words text-base sm:text-lg font-extrabold tracking-tight text-foreground leading-tight" title={metric.value}>
              {metric.value}
            </p>
            <p className="mt-0.5 text-xs leading-tight text-muted-foreground">{metric.detail}</p>
          </div>
        </div>
        {metric.kind === "cache" ? <CacheRing value={cacheHitRate} /> : null}
      </div>
    </div>
  );
}

function CacheRing({ value }: { value: number }) {
  const percent = Math.min(Math.max(value * 100, 0), 100);
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center">
      <svg viewBox="0 0 64 64" className="h-9 w-9" role="img" aria-label={`${Math.round(percent)}% cache hit`}>
        <circle cx="32" cy="32" r={radius} fill="none" stroke="rgb(var(--border))" strokeWidth="7" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgb(var(--success))"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          strokeWidth="7"
          transform="rotate(-90 32 32)"
        />
      </svg>
    </div>
  );
}
