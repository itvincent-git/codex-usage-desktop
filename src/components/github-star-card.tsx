import { ArrowUpRight, Star, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { useGithubStar } from "@/hooks/use-github-star";
import { openUrl } from "@/lib/api";
import { Button } from "@/components/ui/button";

const repo = "https://github.com/itvincent-git/codex-usage-desktop";

export function GithubStarCard({ github, settings = false }: { github: ReturnType<typeof useGithubStar>; settings?: boolean }) {
  const { t } = useTranslation();
  const { status, star, dismiss } = github;
  const fallback = status === "unavailable";
  const busy = status === "starring" || status === "thanks";
  const open = () => void openUrl(repo);
  return (
    <section className={`rounded-xl border border-border bg-card p-5 ${settings ? "" : "mb-5"}`}>
      <div className="flex items-start gap-3">
        <Star className="h-5 w-5 shrink-0 fill-amber-400 text-amber-500" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t(settings ? "github.support" : "github.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("github.description")}</p>
        </div>
        {!settings && !busy && (
          <Button variant="ghost" size="sm" aria-label={t("common.close")} onClick={() => dismiss()}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 sm:pl-8">
        <Button size="sm" disabled={!fallback && status !== "unstarred"} onClick={fallback ? open : star}>
          {fallback ? <ArrowUpRight className="h-4 w-4" /> : <Star className="h-4 w-4" />}
          <span aria-live="polite">{t(`github.${status}`)}</span>
        </Button>
        {settings && !fallback && (
          <Button size="sm" variant="ghost" onClick={open}>{t("github.source")} <ArrowUpRight className="h-4 w-4" /></Button>
        )}
        {!settings && !busy && (
          <>
            <Button size="sm" variant="secondary" onClick={() => dismiss()}>{t("github.later")}</Button>
            <Button size="sm" variant="ghost" onClick={() => dismiss(true)}>{t("github.never")}</Button>
          </>
        )}
      </div>
    </section>
  );
}
