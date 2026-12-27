import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ModelQuotaEstimate, OverviewResponse } from "@/lib/api";
import {
  buildDonutData,
  modelPageColors,
  priceTones,
  sortModels,
  tokenBreakdown,
  type ModelRow,
  type ModelSort,
  type PriceTone,
} from "@/lib/model-analytics";
import { formatCompactNumber, formatCurrency, formatNumber, formatPercent } from "@/lib/formatters";
import { formatQuotaUsage } from "@/lib/usage-dashboard";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

type ModelUsageCardProps = {
  overview: Pick<OverviewResponse, "models" | "daily" | "days">;
  selectedModel?: string | null;
};

const priceToneClasses: Record<PriceTone, string> = {
  low: "text-sky-600 dark:text-sky-400",
  medium: "text-amber-600 dark:text-amber-400",
  high: "text-rose-600 dark:text-rose-400",
  equal: "text-foreground",
  unavailable: "text-muted-foreground",
};

function TokenBar({ row, label }: { row: Pick<ModelRow, "inputTokens" | "cachedInputTokens" | "outputTokens" | "totalTokens">; label: string }) {
  const parts = tokenBreakdown(row);
  const total = Math.max(row.totalTokens, parts.nonCachedInput + parts.cachedInput + parts.output, 1);
  return (
    <div role="img" aria-label={label} className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
      <span className="bg-sky-500" style={{ width: `${parts.nonCachedInput / total * 100}%` }} />
      <span className="bg-emerald-500" style={{ width: `${parts.cachedInput / total * 100}%` }} />
      <span className="bg-violet-500" style={{ width: `${parts.output / total * 100}%` }} />
    </div>
  );
}

function Price({ value, tone, unavailable }: { value: number | null; tone: PriceTone; unavailable: string }) {
  return (
    <span data-price-tone={tone} className={cn("font-medium tabular-nums", priceToneClasses[tone])}>
      {value == null ? unavailable : formatCurrency(value)}
    </span>
  );
}

function QuotaEstimate({ value }: { value: ModelQuotaEstimate | null | undefined }) {
  const { t } = useTranslation();
  if (!value) return <span className="text-muted-foreground">{t("models.quota.no_sample")}</span>;
  const percent = (amount: number) => formatPercent(amount / 100);
  return <div className="space-y-1 tabular-nums">
    <p>{t("models.quota.total_label")} · {t("models.quota.range", { lower: percent(value.lowerPercent), upper: percent(value.upperPercent) })}</p>
    <p>{t("models.quota.per_million_label")} · {t("models.quota.range", { lower: percent(value.lowerPercentPerMillionTokens), upper: percent(value.upperPercentPerMillionTokens) })}</p>
    <p className="text-xs text-muted-foreground">{t("models.quota.sample", { tokens: formatNumber(value.sampledTokens), count: value.samples })}</p>
  </div>;
}

function QuotaBar({ value, maxPercent, color, label, metric }: { value: ModelQuotaEstimate | null | undefined; maxPercent: number; color: string; label: string; metric: "percent" | "percentPerMillionTokens" }) {
  const { t } = useTranslation();
  const metricLabel = t(metric === "percent" ? "models.quota.total_label" : "models.quota.per_million_label");
  const percent = value?.[metric];
  return <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_5rem] items-center gap-2 text-xs">
    <span className="text-muted-foreground">{metricLabel}</span>
    <div role="img" data-quota-metric={metric} aria-label={`${label} · ${metricLabel}: ${percent == null ? t("models.quota.no_sample") : formatPercent(percent / 100)}`} className="h-3 overflow-hidden rounded-full bg-muted">
      {percent != null ? <div className="h-full rounded-full" style={{ width: `${Math.max(0, percent) / maxPercent * 100}%`, backgroundColor: color, opacity: metric === "percent" ? 1 : 0.55 }} /> : null}
    </div>
    <span className="text-right font-medium tabular-nums">{percent == null ? "—" : formatPercent(percent / 100)}</span>
  </div>;
}

export function ModelUsageCard({ overview, selectedModel }: ModelUsageCardProps) {
  const { models } = overview;
  const selectedRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    selectedRow.current?.scrollIntoView({ block: "center" });
  }, [selectedModel]);

  const { t } = useTranslation();
  const [sort, setSort] = useState<ModelSort>("tokens");
  const totals = useMemo(() => models.reduce((result, model) => ({
    inputTokens: result.inputTokens + model.inputTokens,
    cachedInputTokens: result.cachedInputTokens + model.cachedInputTokens,
    outputTokens: result.outputTokens + model.outputTokens,
    totalTokens: result.totalTokens + model.totalTokens,
    costUSD: result.costUSD + model.costUSD,
  }), { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalTokens: 0, costUSD: 0 }), [models]);
  const sortedModels = useMemo(() => sortModels(models, sort), [models, sort]);
  const modelColors = useMemo(() => modelPageColors(models), [models]);
  const donutData = useMemo(() => buildDonutData(models, t("models.other"), modelColors), [modelColors, models, t]);
  const tones = useMemo(() => ({
    input: priceTones(models, "inputCostPerMillionTokens"),
    cached: priceTones(models, "cachedInputCostPerMillionTokens"),
    output: priceTones(models, "outputCostPerMillionTokens"),
    effective: priceTones(models, "effectiveCostPerMillionTokens"),
  }), [models]);
  const cacheHitRate = totals.inputTokens > 0 ? totals.cachedInputTokens / totals.inputTokens : 0;
  const effectiveRate = totals.totalTokens > 0 && models.some((model) => model.pricingStatus !== "unavailable")
    ? totals.costUSD / totals.totalTokens * 1_000_000
    : null;
  const unavailable = t("models.pricing_unavailable");
  const quotaMaxPercent = Math.max(100, Math.ceil(Math.max(...models.flatMap((model) => [model.fiveHourQuota?.percent ?? 0, model.weeklyQuota?.percent ?? 0])) / 25) * 25);
  const quotaPerMillionMaxPercent = Math.max(100, Math.ceil(Math.max(...models.flatMap((model) => [model.fiveHourQuota?.percentPerMillionTokens ?? 0, model.weeklyQuota?.percentPerMillionTokens ?? 0])) / 25) * 25);

  if (models.length === 0) {
    return <Card><CardContent className="py-14 text-center text-sm text-muted-foreground">{t("models.no_data")}</CardContent></Card>;
  }

  const parts = tokenBreakdown(totals);
  const summary = [
    [t("models.summary.active_models"), formatNumber(models.length)],
    [t("models.summary.total_tokens"), formatCompactNumber(totals.totalTokens), formatNumber(totals.totalTokens)],
    [t("models.summary.estimated_cost"), formatCurrency(totals.costUSD)],
    [t("models.summary.cache_hit"), formatPercent(cacheHitRate)],
    [t("models.summary.effective_price"), effectiveRate == null ? unavailable : formatCurrency(effectiveRate)],
  ];

  return (
    <div className="space-y-4" data-testid="model-analytics">
      <dl data-testid="model-summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border content-sm:grid-cols-5">
        {summary.map(([label, value, title]) => (
          <div key={label} className="grid min-w-0 grid-rows-[1fr_auto] gap-1 bg-surface px-4 py-3 last:col-span-2 content-sm:last:col-span-1">
            <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
            <dd title={title} className="break-words text-lg font-bold tabular-nums leading-6 text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <div data-testid="model-quota-summary" className="grid gap-px overflow-hidden rounded-lg border border-border bg-border content-sm:grid-cols-2">
        {([
          ["fiveHourPercent", t("models.quota.five_hour"), "bg-sky-500"],
          ["weeklyPercent", t("models.quota.weekly"), "bg-violet-500"],
        ] as const).map(([key, label, color]) => (
          <div key={key} role="group" aria-label={label} className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-medium"><i className={cn("h-2.5 w-2.5 rounded-full", color)} />{label}</span>
            <dl className="grid min-w-max flex-1 grid-cols-2 gap-3 text-right tabular-nums">
              <div>
                <dt className="text-xs text-muted-foreground">{t("models.quota.total_usage")}</dt>
                <dd className="text-lg font-bold">{formatQuotaUsage(overview, key)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("metrics.average.label")}</dt>
                <dd className="text-lg font-bold">{formatQuotaUsage(overview, key, overview.days)}</dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      <Card data-testid="model-quota-estimates">
        <CardHeader><CardTitle>{t("models.quota.title")}</CardTitle><CardDescription>{t("models.quota.subtitle")}</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <span>{t("models.quota.scale", { max: formatPercent(quotaMaxPercent / 100) })}</span>
            <span>{t("models.quota.per_million_scale", { max: formatPercent(quotaPerMillionMaxPercent / 100) })}</span>
          </div>
          <div className="divide-y divide-border/70">
            {sortedModels.map((model) => <details key={model.model} data-quota-model={model.model} className="group">
              <summary className="grid cursor-pointer list-none gap-3 py-4 focus-visible:rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring content-md:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)] content-md:items-center [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 items-center gap-2 font-medium"><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /><span className="truncate" title={model.model}>{model.model}</span></span>
                <div className="grid gap-3">
                  <div className="grid gap-1">
                    <span className="text-xs font-medium text-sky-600 dark:text-sky-400">{t("models.quota.five_hour")}</span>
                    <QuotaBar value={model.fiveHourQuota} maxPercent={quotaMaxPercent} color="#0ea5e9" label={t("models.quota.five_hour")} metric="percent" />
                    <QuotaBar value={model.fiveHourQuota} maxPercent={quotaPerMillionMaxPercent} color="#0ea5e9" label={t("models.quota.five_hour")} metric="percentPerMillionTokens" />
                  </div>
                  <div className="grid gap-1">
                    <span className="text-xs font-medium text-violet-600 dark:text-violet-400">{t("models.quota.weekly")}</span>
                    <QuotaBar value={model.weeklyQuota} maxPercent={quotaMaxPercent} color="#8b5cf6" label={t("models.quota.weekly")} metric="percent" />
                    <QuotaBar value={model.weeklyQuota} maxPercent={quotaPerMillionMaxPercent} color="#8b5cf6" label={t("models.quota.weekly")} metric="percentPerMillionTokens" />
                  </div>
                </div>
              </summary>
              <div data-quota-details className="grid gap-4 rounded-md bg-muted/40 p-4 text-sm content-md:ml-[15rem] content-md:grid-cols-2">
                <div><h4 className="mb-2 font-medium">{t("models.quota.five_hour")}</h4><QuotaEstimate value={model.fiveHourQuota} /></div>
                <div><h4 className="mb-2 font-medium">{t("models.quota.weekly")}</h4><QuotaEstimate value={model.weeklyQuota} /></div>
              </div>
            </details>)}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 content-lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>{t("models.composition.title")}</CardTitle><CardDescription>{t("models.composition.subtitle")}</CardDescription></CardHeader>
          <CardContent className="space-y-5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">{t("models.composition.input_total")}</span>
              <span className="font-bold tabular-nums">{formatNumber(totals.inputTokens)}</span>
            </div>
            <TokenBar row={totals} label={t("models.composition.bar_label", { input: formatNumber(parts.nonCachedInput), cached: formatNumber(parts.cachedInput), output: formatNumber(parts.output), total: formatNumber(totals.totalTokens) })} />
            <dl className="space-y-3 text-sm">
              {([
                [t("models.composition.uncached"), parts.nonCachedInput, "bg-sky-500"],
                [t("models.composition.cached"), parts.cachedInput, "bg-emerald-500"],
                [t("models.composition.output"), parts.output, "bg-violet-500"],
              ] as const).map(([label, value, color]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-2 text-muted-foreground"><i className={cn("h-2 w-2 rounded-full", color)} />{label}</dt>
                  <dd className="font-bold tabular-nums">{formatNumber(value)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>{t("models.distribution.title")}</CardTitle><CardDescription>{t("models.distribution.subtitle")}</CardDescription></CardHeader>
          <CardContent className="flex min-h-[240px] flex-col items-center gap-3 sm:flex-row">
            <div className="h-48 w-full min-w-0 sm:w-1/2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart><Pie data={donutData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={78} paddingAngle={2}>{donutData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}</Pie><Tooltip formatter={(value) => formatNumber(Number(value))} /></PieChart>
              </ResponsiveContainer>
            </div>
            <div className="grid w-full gap-2 text-xs sm:w-1/2">
              {donutData.map((entry) => <div key={entry.name} data-model-legend={entry.name} data-model-color={entry.color} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate"><i className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />{entry.name}</span><span className="tabular-nums text-muted-foreground">{formatPercent(entry.value / Math.max(totals.totalTokens, 1))}</span></div>)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><CardTitle>{t("models.comparison.title")}</CardTitle><CardDescription>{t("models.comparison.subtitle")}</CardDescription></div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>{t("models.sort.label")}</span>
            <Select value={sort} onValueChange={(value) => setSort(value as ModelSort)}>
              <SelectTrigger aria-label={t("models.sort.label")} className="w-[180px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tokens">{t("models.sort.tokens")}</SelectItem>
                <SelectItem value="cost">{t("models.sort.cost")}</SelectItem>
                <SelectItem value="effective">{t("models.sort.effective")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex flex-wrap gap-3 text-[11px] text-muted-foreground" aria-label={t("models.price_legend.label")}>
            {(["low", "medium", "high", "equal"] as const).map((tone) => <span key={tone} className={priceToneClasses[tone]}>● {t(`models.price_legend.${tone}`)}</span>)}
          </div>
          <div className="-mx-2 px-2">
            <table className="w-full table-fixed border-separate border-spacing-0 break-words text-sm">
              <colgroup><col className="w-[22%]" /><col className="w-[30%]" /><col className="w-[34%]" /><col className="w-[14%]" /></colgroup>
              <thead><tr className="text-left text-[10px] uppercase tracking-[0.12em] text-muted-foreground"><th className="border-b border-border pb-2">{t("models.groups.model")}</th><th className="border-b border-border px-4 pb-2">{t("models.groups.tokens")}</th><th className="border-b border-border px-4 pb-2">{t("models.groups.prices")}</th><th className="border-b border-border pb-2">{t("models.groups.cost")}</th></tr></thead>
              <tbody>{sortedModels.map((model) => {
                const modelColor = modelColors.get(model.model)!;
                const parts = tokenBreakdown(model);
                const modelCacheHitRate = model.inputTokens > 0 ? model.cachedInputTokens / model.inputTokens : 0;
                const usageShare = model.totalTokens / Math.max(totals.totalTokens, 1);
                const costShare = totals.costUSD > 0 ? model.costUSD / totals.costUSD : 0;
                return <tr key={model.model} data-model-row={model.model} data-model-color={modelColor}
                  ref={model.model === selectedModel ? selectedRow : undefined}
                  aria-current={model.model === selectedModel || undefined}
                  className="align-top aria-[current=true]:bg-primary/10">
                  <td className="border-b border-border/70 py-4 pr-4"><div className="flex items-center gap-2"><span data-model-swatch className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: modelColor }} /><span data-model-badge className="min-w-0 rounded-full border px-2 py-0.5 font-semibold text-foreground" style={{ borderColor: `${modelColor}66`, backgroundColor: `${modelColor}1a` }}>{model.model}</span></div><p className="mt-2 text-xs tabular-nums text-muted-foreground">{formatPercent(usageShare)} {t("models.of_usage")}</p></td>
                  <td className="border-b border-border/70 px-4 py-4">
                    <div className="mb-2 flex flex-col gap-1">
                      <strong className="tabular-nums">{formatNumber(model.totalTokens)}</strong>
                      <span className="text-xs text-muted-foreground">{t("models.composition.input_total")} {formatNumber(model.inputTokens)} · {t("models.composition.cached")} {formatNumber(model.cachedInputTokens)} · {t("models.composition.output")} {formatNumber(model.outputTokens)}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{t("models.summary.cache_hit")} {formatPercent(modelCacheHitRate)}</span>
                    </div>
                    <TokenBar row={model} label={t("models.composition.bar_label", { input: formatNumber(parts.nonCachedInput), cached: formatNumber(parts.cachedInput), output: formatNumber(parts.output), total: formatNumber(model.totalTokens) })} />
                  </td>
                  <td className="border-b border-border/70 px-4 py-4"><div className="grid grid-cols-2 gap-3 text-xs content-lg:grid-cols-4"><div title={t("models.prices.input_tooltip")}><p className="mb-1 text-muted-foreground">{t("models.prices.input")}</p><Price value={model.inputCostPerMillionTokens} tone={tones.input.get(model.model)!} unavailable={unavailable} /></div><div title={t("models.prices.cached_tooltip")}><p className="mb-1 text-muted-foreground">{t("models.prices.cached")}</p><Price value={model.cachedInputCostPerMillionTokens} tone={tones.cached.get(model.model)!} unavailable={unavailable} /></div><div title={t("models.prices.output_tooltip")}><p className="mb-1 text-muted-foreground">{t("models.prices.output")}</p><Price value={model.outputCostPerMillionTokens} tone={tones.output.get(model.model)!} unavailable={unavailable} /></div><div title={t("models.prices.effective_tooltip")}><p className="mb-1 text-muted-foreground">{t("models.prices.effective")}</p><Price value={model.effectiveCostPerMillionTokens} tone={tones.effective.get(model.model)!} unavailable={unavailable} /></div></div></td>
                  <td className="border-b border-border/70 py-4 text-right"><p data-effective-tone={tones.effective.get(model.model)} className={cn("font-bold tabular-nums", priceToneClasses[tones.effective.get(model.model)!])}>{formatCurrency(model.costUSD)}</p><p className="mt-1 text-xs tabular-nums text-muted-foreground">{formatPercent(costShare)} {t("models.of_cost")}</p></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
