import * as ContextMenu from "@radix-ui/react-context-menu";
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { ArrowLeft, Folder, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { projectLabel } from "@/lib/project-reference";
import type { OverviewResponse, SessionDetailRow } from "@/lib/api";

export type ProjectRow = OverviewResponse["projects"][number];
export type SessionTab = { id: number; session: SessionDetailRow } | { id: number; project: ProjectRow };
export type SessionTabCloseAction = "close" | "others" | "after" | "all";

export function SessionTabs({ tabs, selectedId, onSelect, onClose, onBack }: {
  tabs: SessionTab[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  onClose: (id: number, action?: SessionTabCloseAction) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const selectedRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const tab = selectedRef.current;
    if (!tab) return;
    tab.focus({ preventScroll: true });
    const list = listRef.current;
    if (!list || !tab.parentElement) return;
    const item = tab.parentElement.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    const corner = parseFloat(getComputedStyle(list).paddingLeft);
    if (item.left - corner < viewport.left) list.scrollLeft += item.left - corner - viewport.left;
    else if (item.right + corner > viewport.right) list.scrollLeft += item.right + corner - viewport.right;
  }, [selectedId, tabs.length]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const handleWheel = (event: WheelEvent) => {
      const mode = event.deltaMode;
      if (event.deltaX !== 0 || event.deltaY === 0 || event.ctrlKey || event.shiftKey) return;

      let distance = event.deltaY;
      if (mode === WheelEvent.DOM_DELTA_LINE) distance *= 16;
      else if (mode === WheelEvent.DOM_DELTA_PAGE) distance *= list.clientWidth;

      const previous = list.scrollLeft;
      list.scrollLeft += distance;
      if (list.scrollLeft !== previous) event.preventDefault();
    };

    list.addEventListener("wheel", handleWheel, { passive: false });
    return () => list.removeEventListener("wheel", handleWheel);
  }, []);

  function handleKey(event: KeyboardEvent, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let nextIndex: number;
    switch (event.key) {
      case "ArrowLeft": nextIndex = (index + tabs.length - 1) % tabs.length; break;
      case "ArrowRight": nextIndex = (index + 1) % tabs.length; break;
      case "Home": nextIndex = 0; break;
      case "End": nextIndex = tabs.length - 1; break;
      case "Delete":
        event.preventDefault();
        if (!event.repeat) onClose(tabs[index].id);
        return;
      default: return;
    }
    event.preventDefault();
    onSelect(tabs[nextIndex].id);
  }

  return (
    <div data-session-tabs className="session-tab-strip pointer-events-none relative z-10 flex h-[var(--session-tab-strip-height)] min-w-0 shrink-0 items-center gap-2 bg-muted pl-3 pr-8 pt-1.5">
      {selectedId !== null ? (
        <Button variant="secondary" size="sm" className="pointer-events-auto shrink-0" onClick={onBack}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t("sessions.tabs.back")}
        </Button>
      ) : null}
      <div ref={listRef} role="tablist" aria-label={t("sessions.tabs.label")} className="pointer-events-auto flex h-full min-w-0 overflow-x-auto overflow-y-hidden px-2.5 pt-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab, index) => {
          const { id } = tab;
          const title = "project" in tab ? projectLabel(tab.project) : tab.session.threadName || tab.session.sessionId.replace(/\.jsonl(?:\.zst)?$/, "");
          const selected = id === selectedId;
          const tabbable = selected || (selectedId === null && index === 0);
          const closeActions = [
            { action: "close", disabled: false },
            { action: "others", disabled: tabs.length === 1 },
            { action: "after", disabled: index === tabs.length - 1 },
            { action: "all", disabled: false },
          ] as const;
          return (
            <ContextMenu.Root key={id} modal={false}>
              <ContextMenu.Trigger role="presentation" data-selected={selected ? "" : undefined} className="session-tab relative flex w-max min-w-[4.5rem] max-w-[16rem] items-center border border-transparent text-muted-foreground hover:text-foreground">
                <button
                  ref={selected ? selectedRef : undefined}
                  type="button"
                  id={`session-tab-${id}`}
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`session-panel-${id}`}
                  aria-haspopup="menu"
                  aria-keyshortcuts="Delete"
                  tabIndex={tabbable ? 0 : -1}
                  title={"project" in tab ? tab.project.project : title}
                  className="h-full min-w-0 flex-auto select-none truncate rounded-[inherit] pl-2 pr-7 text-left text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => onSelect(id)}
                  onKeyDown={(event) => handleKey(event, index)}
                >
                  {"project" in tab && <Folder aria-hidden="true" className="mr-1 inline-block size-3.5 align-text-bottom" />}
                  {title}
                </button>
                <button
                  type="button"
                  tabIndex={tabbable ? 0 : -1}
                  aria-label={t("sessions.tabs.close", { title })}
                  title={t("sessions.tabs.close", { title })}
                  className="absolute right-0.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onClose(id)}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content
                  data-session-tab-menu
                  aria-label={title}
                  collisionPadding={8}
                  className="z-50 min-w-[12rem] rounded-sm border border-border bg-background p-1 text-foreground shadow-lg"
                >
                  {closeActions.map(({ action, disabled }) => (
                    <ContextMenu.Item
                      key={action}
                      disabled={disabled}
                      className="cursor-default select-none rounded-sm px-3 py-2 text-sm outline-none data-[highlighted]:bg-muted data-[disabled]:opacity-50"
                      onSelect={() => onClose(id, action)}
                    >
                      {t(`sessions.tabs.menu.${action}`)}
                    </ContextMenu.Item>
                  ))}
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          );
        })}
      </div>
    </div>
  );
}
