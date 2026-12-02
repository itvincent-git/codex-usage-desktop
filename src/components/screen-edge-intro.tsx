import { PanelRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useScreenEdge } from "@/hooks/use-screen-edge";

export function ScreenEdgeIntro() {
  const { t } = useTranslation();
  const { state, busy, error, update } = useScreenEdge();
  if (!state?.showIntro) return null;

  return (
    <section aria-labelledby="screen-edge-intro-title" className="mb-5 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex min-w-0 grow basis-56 items-start gap-3">
          <PanelRight className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 id="screen-edge-intro-title" className="text-sm font-semibold text-foreground">{t("screen_edge.intro_title")}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("screen_edge.intro_description")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => void update({ enabled: true })}>
            {t("screen_edge.try")}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void update({ dismissIntro: true })}>
            {t("screen_edge.dismiss_intro")}
          </Button>
        </div>
      </div>
      {error ? <p className="mt-2 text-sm text-error-foreground dark:text-red-400" role="alert">{t("screen_edge.save_error")}</p> : null}
    </section>
  );
}
