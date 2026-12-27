import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, LoaderCircle, RefreshCw, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ModelUsageCard } from "@/components/model-usage-card";
import { RangeSwitcher } from "@/components/range-switcher";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fetchModelPricingCatalog, refreshModelPricing, type ModelPricingCatalogResponse, type OverviewResponse, type RangeKey } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
// Model makers' direct APIs precede cloud hosts and routing services.
const DIRECT_PROVIDERS = new Set(["ai21", "anthropic", "cohere", "dashscope", "deepseek", "gemini", "minimax", "mistral", "moonshot", "nvidia", "openai", "xai", "z_ai"]);

type ModelsPageProps = {
  overview: Pick<OverviewResponse, "models" | "daily" | "days">;
  selectedModel?: string | null;
  range: RangeKey;
  onRangeChange: (range: RangeKey) => void;
  onPricingRefreshed?: () => void | Promise<void>;
};

export function ModelsPage({ overview, selectedModel, range, onRangeChange, onPricingRefreshed }: ModelsPageProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<"usage" | "catalog">("usage");
  const [catalog, setCatalog] = useState<ModelPricingCatalogResponse | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const [providerOpen, setProviderOpen] = useState(false);
  const [providerQuery, setProviderQuery] = useState("");
  const [activeProvider, setActiveProvider] = useState(0);
  const providerListRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const requestRef = useRef<Promise<ModelPricingCatalogResponse> | null>(null);
  const refreshRequestRef = useRef<Promise<void> | null>(null);

  const loadCatalog = () => {
    if (catalog || requestRef.current) return;
    setError(false);
    requestRef.current = fetchModelPricingCatalog();
    void requestRef.current.then(setCatalog).catch(() => setError(true)).finally(() => {
      requestRef.current = null;
    });
  };

  const providers = useMemo(() => Array.from(new Set(catalog?.models.map((model) => model.provider) ?? []))
    .sort((left, right) => Number(DIRECT_PROVIDERS.has(right)) - Number(DIRECT_PROVIDERS.has(left)) || left.localeCompare(right)), [catalog]);
  const matchingProviders = providers.filter((item) => item.toLowerCase().includes(providerQuery.trim().toLowerCase()));
  const providerOptions = ["all", ...matchingProviders];
  const selectProvider = (value: string) => {
    setProvider(value);
    setPage(1);
    setProviderOpen(false);
  };
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return (catalog?.models ?? []).filter((model) =>
      (provider === "all" || model.provider === provider)
      && (!normalized || model.model.toLowerCase().includes(normalized) || model.provider.toLowerCase().includes(normalized))
    );
  }, [catalog, provider, query]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleModels = useMemo(() => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [currentPage, filtered]);

  const selectView = (nextView: "usage" | "catalog") => {
    setView(nextView);
    if (nextView === "catalog") loadCatalog();
  };
  const refreshCatalog = () => {
    if (refreshRequestRef.current) return;
    setError(false);
    setIsRefreshing(true);
    const request = refreshModelPricing()
      .then(async (nextCatalog) => {
        setCatalog(nextCatalog);
        await onPricingRefreshed?.();
      })
      .catch(() => setError(true))
      .finally(() => {
        setIsRefreshing(false);
        refreshRequestRef.current = null;
      });
    refreshRequestRef.current = request;
  };
  const resetPage = () => setPage(1);
  const price = (value: number | null, status: string) => {
    if (value == null) return "—";
    if (status === "free" && value === 0) return t("models.catalog.free");
    return formatCurrency(value);
  };

  return <div className="space-y-4">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">{t("models.title")}</h2>
        <p className="text-sm text-muted-foreground">{view === "usage" ? t("models.subtitle") : t("models.catalog.subtitle")}</p>
      </div>
      {view === "usage" ? <RangeSwitcher value={range} onChange={onRangeChange} /> : catalog ? <Button data-testid="refresh-pricing" variant="secondary" disabled={isRefreshing} onClick={refreshCatalog}>{isRefreshing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{t("models.catalog.refresh")}</Button> : null}
    </div>

    <div role="tablist" aria-label={t("models.views.label")} className="inline-flex rounded-lg border border-border bg-muted/50 p-1">
      {(["usage", "catalog"] as const).map((item) => <button key={item} id={`models-${item}-tab`} data-testid={`models-${item}-tab`} type="button" role="tab" aria-selected={view === item} aria-controls={`models-${item}-panel`} onClick={() => selectView(item)} className={cn("rounded-md px-3 py-1.5 text-sm font-medium", view === item ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{t(`models.views.${item}`)}</button>)}
    </div>

    {view === "usage" ? <div id="models-usage-panel" role="tabpanel" aria-labelledby="models-usage-tab"><ModelUsageCard overview={overview} selectedModel={selectedModel} /></div> : <div id="models-catalog-panel" role="tabpanel" aria-labelledby="models-catalog-tab" className="space-y-4" data-testid="pricing-catalog">
      {catalog?.isLimited ? <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{t("models.catalog.limited")}</div> : null}
      {catalog ? <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1"><span className="sr-only">{t("models.catalog.search")}</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input data-testid="pricing-search" value={query} onChange={(event) => { setQuery(event.target.value); resetPage(); }} placeholder={t("models.catalog.search")} className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-ring" /></label>
        <Popover open={providerOpen} onOpenChange={(open) => { setProviderOpen(open); setProviderQuery(""); setActiveProvider(0); }}>
          <PopoverTrigger asChild>
            <button type="button" role="combobox" aria-label={t("models.catalog.provider")} aria-expanded={providerOpen} aria-haspopup="listbox" aria-controls={providerOpen ? "pricing-provider-options" : undefined} className="flex h-10 w-full items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring sm:w-[220px]">
              <span className="truncate">{provider === "all" ? t("models.catalog.all_providers") : provider}</span><ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-1">
            <label className="relative mb-1 block border-b border-border">
              <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input role="combobox" aria-label={t("models.catalog.search_providers")} aria-autocomplete="list" aria-expanded="true" aria-controls="pricing-provider-options" aria-activedescendant={`pricing-provider-${activeProvider}`} value={providerQuery} placeholder={t("models.catalog.search_providers")} onChange={(event) => { setProviderQuery(event.target.value); setActiveProvider(0); }} onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const next = (activeProvider + (event.key === "ArrowDown" ? 1 : -1) + providerOptions.length) % providerOptions.length;
                  setActiveProvider(next);
                  providerListRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
                } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  selectProvider(providerOptions[activeProvider]);
                }
              }} className="h-9 w-full bg-transparent pl-8 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </label>
            <div ref={providerListRef} id="pricing-provider-options" role="listbox" aria-label={t("models.catalog.provider")} className="max-h-64 overflow-y-auto">
              {providerOptions.map((item, index) => <button key={item} id={`pricing-provider-${index}`} type="button" role="option" aria-selected={provider === item} tabIndex={-1} onMouseEnter={() => setActiveProvider(index)} onClick={() => selectProvider(item)} className={cn("relative flex w-full items-center rounded-sm py-1.5 pl-8 pr-2 text-left text-sm outline-none hover:bg-muted focus:bg-muted", activeProvider === index && "bg-muted")}>
                {provider === item ? <Check className="absolute left-2 h-4 w-4" /> : null}{item === "all" ? t("models.catalog.all_providers") : item}
              </button>)}
            </div>
            {matchingProviders.length === 0 ? <p role="status" className="px-2 py-3 text-center text-sm text-muted-foreground">{t("models.catalog.no_providers")}</p> : null}
          </PopoverContent>
        </Popover>
      </div> : null}
      {!catalog && !error ? <Card><CardContent className="py-14 text-center text-sm text-muted-foreground">{t("models.catalog.loading")}</CardContent></Card> : null}
      {error ? <Card><CardContent className="py-14 text-center text-sm text-destructive">{t("models.catalog.error")}</CardContent></Card> : null}
      {catalog && filtered.length === 0 ? <Card><CardContent className="py-14 text-center text-sm text-muted-foreground">{t("models.catalog.no_results")}</CardContent></Card> : null}
      {catalog && filtered.length > 0 ? <Card><CardContent className="p-0"><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm"><caption className="sr-only">{t("models.catalog.unit")}</caption><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-4">{t("models.catalog.model")}</th><th className="p-4">{t("models.catalog.provider")}</th><th className="p-4 text-right">{t("models.prices.input")}<span className="block font-normal">{t("models.catalog.unit")}</span></th><th className="p-4 text-right">{t("models.prices.cached")}<span className="block font-normal">{t("models.catalog.unit")}</span></th><th className="p-4 text-right">{t("models.prices.output")}<span className="block font-normal">{t("models.catalog.unit")}</span></th></tr></thead><tbody>{visibleModels.map((model) => <tr key={`${model.model}:${model.provider}`} className="border-b last:border-0"><td className="p-4 font-medium">{model.model}</td><td className="p-4 text-muted-foreground">{model.provider}</td>{[model.inputCostPerMillionTokens, model.cachedInputCostPerMillionTokens, model.outputCostPerMillionTokens].map((value, index) => <td key={index} className="p-4 text-right tabular-nums">{price(value, model.pricingStatus)}</td>)}</tr>)}</tbody></table></div></CardContent></Card> : null}
      {catalog && filtered.length > 0 ? <div className="flex items-center justify-between text-sm text-muted-foreground"><span>{t("models.catalog.count", { count: filtered.length })}</span><div className="flex items-center gap-2"><Button variant="secondary" size="icon" aria-label={t("models.catalog.previous")} disabled={currentPage === 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft className="h-4 w-4" /></Button><span>{t("models.catalog.page", { page: currentPage, pages: pageCount })}</span><Button variant="secondary" size="icon" aria-label={t("models.catalog.next")} disabled={currentPage === pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}><ChevronRight className="h-4 w-4" /></Button></div></div> : null}
    </div>}
  </div>;
}
