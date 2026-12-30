// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ProjectSessionsModal } from "./project-sessions-modal";
import { SessionDetailModal } from "./session-detail-modal";
import { SessionDayQuotaSummary, SessionUsageTable } from "./session-usage-table";
import type { SessionDetailRow, SessionReplayDetail } from "@/lib/api";
import i18n from "@/i18n";

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

function session(overrides: Partial<SessionDetailRow>): SessionDetailRow {
  return {
    path: "/tmp/rollout.jsonl",
    sessionId: "fallback-session.jsonl",
    threadName: null,
    modifiedAtMs: new Date("2026-07-15T08:00:00Z").getTime(),
    sizeBytes: 1024,
    turnCount: 0,
    inputTokens: 100,
    cachedInputTokens: 20,
    outputTokens: 40,
    reasoningOutputTokens: 0,
    totalTokens: 140,
    costUSD: 0.001,
    models: ["gpt-5"],
    projects: ["/repo/app"],
    dailyUsage: [
      {
        date: "2026-07-15",
        inputTokens: 100,
        cachedInputTokens: 20,
        outputTokens: 40,
        reasoningOutputTokens: 0,
        totalTokens: 140,
        costUSD: 0.001,
        models: ["gpt-5"],
        projects: ["/repo/app"],
      },
    ],
    ...overrides,
  };
}

function projectSessionsResult(command: string, args: { project: string; query: string; date?: string; before?: string | null }, rows: SessionDetailRow[], startDate = "2026-07-10", endDate = "2026-07-16") {
  const scoped = rows.filter((row) => row.projects.includes(args.project) && row.dailyUsage.some((day) => day.date >= startDate && day.date <= endDate && day.projects.includes(args.project)));
  const matches = scoped.filter((row) => [row.threadName, row.sessionId, ...row.models, ...row.projects, ...(row.projectReferences ?? []).map((reference) => reference.codexProjectName)].some((value) => value?.toLowerCase().includes(args.query.toLowerCase())));
  if (command === "fetch_project_day_sessions") return matches.filter((row) => row.dailyUsage.some((day) => day.date === args.date)).map((row) => ({ ...row, dailyUsage: row.dailyUsage.filter((day) => day.date === args.date) }));
  const dates = [...new Set(matches.flatMap((row) => row.dailyUsage.filter((day) => day.date >= startDate && day.date <= endDate && day.projects.includes(args.project)).map((day) => day.date)))].sort().reverse();
  const remaining = dates.filter((date) => !args.before || date < args.before);
  const days = remaining.slice(0, 7).map((date) => {
    const usage = matches.flatMap((row) => row.dailyUsage.filter((day) => day.date === date));
    return { date, sessionCount: usage.length, totalTokens: usage.reduce((sum, day) => sum + day.totalTokens, 0), costUSD: usage.reduce((sum, day) => sum + day.costUSD, 0) };
  });
  return { startDate, endDate, timezone: "UTC", totalSessions: scoped.length, matchingSessions: matches.length, days, nextBefore: remaining.length > 7 ? days.at(-1)!.date : null };
}

function replayDetail(overrides: Partial<SessionReplayDetail>): SessionReplayDetail {
  return {
    path: "/tmp/root.jsonl",
    sessionId: "root-id",
    threadName: "Root session",
    modifiedAtMs: 0,
    sizeBytes: 0,
    agents: [],
    summary: {
      startTime: null, endTime: null, durationMs: null, timeToFirstTokenMs: null,
      cwd: null, projects: [], models: [], cliVersion: null, git: {}, inputTokens: 0,
      cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 0,
      costUSD: 0, turnCount: 0, messageCount: 0, toolCallCount: 0, patchCount: 0, errorCount: 0,
    },
    turns: [],
    ...overrides,
  };
}

function replayAgent(overrides: Partial<SessionReplayDetail["agents"][number]>): SessionReplayDetail["agents"][number] {
  return {
    path: "/tmp/root.jsonl",
    sessionId: "root-id",
    parentSessionId: null,
    depth: 0,
    agentPath: "/root",
    nickname: null,
    role: null,
    threadName: "Root task",
    inputTokens: 100,
    cachedInputTokens: 20,
    outputTokens: 40,
    costUSD: 0.001,
    ...overrides,
  };
}

describe("session daily usage", () => {
  it.each([0, 1, 3])("shows %i total turns in both list layouts", (turnCount) => {
    const row = session({ turnCount });
    const { rerender } = render(<SessionUsageTable sessions={[row]} />);
    const label = `${turnCount} ${turnCount === 1 ? "turn" : "turns"}`;
    expect(screen.getByTestId("session-turn-count")).toHaveTextContent(label);
    rerender(<SessionUsageTable sessions={[row]} selectedProject="/repo/app" embedded projectDay />);
    expect(screen.getByTestId("session-turn-count")).toHaveTextContent(label);
  });

  it("keeps backend quota baselines without reprocessing project-day snapshots", () => {
    const parse = vi.spyOn(Date, "parse");
    onTestFinished(() => parse.mockRestore());
    const row = session({});
    row.dailyUsage[0].quotaUsage = { fiveHour: [], weekly: [{
      windowMinutes: 10_080, resetsAt: "2026-07-20T00:00:00Z",
      observedStartAt: "2026-07-14T23:00:00Z", observedEndAt: "2026-07-15T08:00:00Z",
      observedStartPercent: 31, observedEndPercent: 37, observedDeltaPercent: 6, belowResolution: false,
    }] };
    render(<>
      <SessionDayQuotaSummary sessions={row.dailyUsage} showLabel={false} />
      <SessionUsageTable sessions={[row]} selectedProject="/repo/app" embedded projectDay />
    </>);
    expect(screen.getByTestId("day-quota-summary")).toHaveTextContent("Weekly Used Approx. 6% • 69% → 63%");
    expect(parse).not.toHaveBeenCalled();
  });

  it("hides duplicate embedded controls while keeping project filtering and date expansion", () => {
    const recent = session({ path: "/tmp/recent.jsonl", threadName: "Recent" });
    const historical = session({ path: "/tmp/history.jsonl", threadName: "Historical", dailyUsage: [{ ...recent.dailyUsage[0], date: "2026-01-01" }] });
    const other = session({ path: "/tmp/other.jsonl", threadName: "Other project", projects: ["/repo/other"], dailyUsage: [{ ...recent.dailyUsage[0], projects: ["/repo/other"] }] });
    const { rerender } = render(<SessionUsageTable sessions={[recent, historical, other]} selectedProject="/repo/app" embedded />);
    expect(screen.getByText("Recent")).toBeInTheDocument();
    expect(screen.getByText("Historical")).toBeInTheDocument();
    expect(screen.queryByText("Other project")).not.toBeInTheDocument();
    expect(screen.queryByText("Session Usage Details")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear Filters" })).not.toBeInTheDocument();
    rerender(<SessionUsageTable sessions={[recent, historical]} embedded />);
    expect(screen.getByText("Historical")).toBeInTheDocument();
  });

  it("shows an optional Codex project label without changing the cwd", () => {
    render(<SessionUsageTable sessions={[session({
      projectReferences: [{
        path: "/repo/codex-usage-desktop",
        displayName: "codex-usage-desktop",
        codexProjectId: "local-app",
        codexProjectName: "Codex Usage Desktop",
        codexProjectRoot: "/repo/codex-usage-desktop",
      }],
      projects: ["/repo/codex-usage-desktop"],
    })]} />);

    expect(screen.getByText("Codex Usage Desktop").closest("[title]"))
      .toHaveAttribute("title", "/repo/codex-usage-desktop");
    expect(screen.getByText("codex-usage-desktop")).toBeInTheDocument();
    expect(screen.getByText("Codex project")).toBeInTheDocument();
  });

  it("summarizes the 5-hour and weekly quota consumed by every session in a day", () => {
    const quotaWindow = (delta: number, startPercent: number, hour: number) => ({
      windowMinutes: 300,
      resetsAt: "2026-07-15T13:00:00Z",
      observedStartAt: `2026-07-15T${String(hour).padStart(2, "0")}:00:00Z`,
      observedEndAt: `2026-07-15T${String(hour + 1).padStart(2, "0")}:00:00Z`,
      observedStartPercent: startPercent,
      observedEndPercent: startPercent + delta,
      observedDeltaPercent: delta,
      belowResolution: false,
    });
    const dailyUsage = (
      fiveHour: number,
      weekly: number,
      fiveHourStartPercent: number,
      weeklyStartPercent: number,
      hour: number,
    ) => [{
      date: "2026-07-15",
      inputTokens: 100,
      cachedInputTokens: 20,
      outputTokens: 40,
      reasoningOutputTokens: 0,
      totalTokens: 140,
      costUSD: 0.001,
      models: ["gpt-5"],
      projects: ["/repo/app"],
      quotaUsage: {
        fiveHour: [quotaWindow(fiveHour, fiveHourStartPercent, hour)],
        weekly: [{ ...quotaWindow(weekly, weeklyStartPercent, hour), windowMinutes: 10_080 }],
      },
    }];

    render(<SessionUsageTable sessions={[
      session({ path: "/tmp/first.jsonl", dailyUsage: dailyUsage(2, 1, 10, 30, 8) }),
      session({ path: "/tmp/second.jsonl", dailyUsage: dailyUsage(3, 4, 12, 31, 9) }),
    ]} />);

    const day = document.getElementById("date-group-2026-07-15")!;
    const summary = within(day).getByTestId("day-quota-summary");
    expect(summary).toHaveTextContent("5h Used Approx. 5% • 90% → 85%");
    expect(summary).toHaveTextContent("Weekly Used Approx. 5% • 70% → 65%");
  });

  it("uses the preceding session snapshot after a session resumes", () => {
    const quotaWindow = (startAt: string, endAt: string, startPercent: number, endPercent: number) => ({
      windowMinutes: 300,
      resetsAt: "2026-08-28T09:14:31Z",
      observedStartAt: startAt,
      observedEndAt: endAt,
      observedStartPercent: startPercent,
      observedEndPercent: endPercent,
      observedDeltaPercent: endPercent - startPercent,
      belowResolution: false,
    });
    const dailyUsage = (quotaUsage: ReturnType<typeof quotaWindow>) => [{
      date: "2026-08-28",
      inputTokens: 100,
      cachedInputTokens: 20,
      outputTokens: 40,
      reasoningOutputTokens: 0,
      totalTokens: 140,
      costUSD: 0.001,
      models: ["gpt-5"],
      projects: ["/repo/app"],
      quotaUsage: { fiveHour: [quotaUsage], weekly: [] },
    }];

    render(<SessionUsageTable sessions={[
      session({
        path: "/tmp/resumed.jsonl",
        threadName: "Resumed session",
        modifiedAtMs: new Date("2026-08-28T08:55:38Z").getTime(),
        dailyUsage: dailyUsage(quotaWindow(
          "2026-08-28T05:34:31Z",
          "2026-08-28T08:55:38Z",
          0,
          37,
        )),
      }),
      session({
        path: "/tmp/preceding.jsonl",
        threadName: "Preceding session",
        modifiedAtMs: new Date("2026-08-28T08:30:48Z").getTime(),
        dailyUsage: dailyUsage(quotaWindow(
          "2026-08-28T08:24:01Z",
          "2026-08-28T08:30:48Z",
          11,
          31,
        )),
      }),
    ]} />);

    const card = screen.getByText("Resumed session").closest("article")!;
    expect(within(card).getByText("5h").parentElement).toHaveTextContent("Approx. 6% · 63% left");
  });

  it("parses quota window timestamps once before rebasing many sessions", () => {
    const parseSpy = vi.spyOn(Date, "parse");
    const sessions = Array.from({ length: 40 }, (_, index) => {
      const observedStartAt = new Date(Date.UTC(2026, 6, 1 + index, 8)).toISOString();
      const observedEndAt = new Date(Date.UTC(2026, 6, 1 + index, 9)).toISOString();
      const quotaWindow = (windowMinutes: number) => ({
        windowMinutes,
        resetsAt: new Date(Date.UTC(2026, 6, 1 + index, 13)).toISOString(),
        observedStartAt,
        observedEndAt,
        observedStartPercent: index,
        observedEndPercent: index + 1,
        observedDeltaPercent: 1,
        belowResolution: false,
      });

      return session({
        path: `/tmp/quota-${index}.jsonl`,
        modifiedAtMs: new Date(Date.UTC(2026, 6, 1 + index)).getTime(),
        totalTokens: 0,
        dailyUsage: [],
        quotaUsage: {
          fiveHour: [quotaWindow(300)],
          weekly: [quotaWindow(10_080)],
        },
      });
    });

    try {
      const { rerender } = render(<SessionUsageTable sessions={sessions} />);
      expect(parseSpy.mock.calls.length).toBeLessThan(500);
      parseSpy.mockClear();
      rerender(<SessionUsageTable sessions={[...sessions.slice(0, -1), { ...sessions.at(-1)!, turnCount: 2 }]} />);
      expect(parseSpy.mock.calls.length).toBeLessThan(20);
    } finally {
      parseSpy.mockRestore();
    }
  });

  it("shows quota color scales, low-resolution values, and multiple resets", () => {
    const window = (delta: number, belowResolution = false) => ({
      windowMinutes: 300,
      resetsAt: "2026-07-15T13:00:00Z",
      observedStartAt: "2026-07-15T08:00:00Z",
      observedEndAt: "2026-07-15T09:00:00Z",
      observedStartPercent: 10,
      observedEndPercent: 10 + delta,
      observedDeltaPercent: delta,
      belowResolution,
    });
    render(<SessionUsageTable sessions={[session({
      threadName: "Quota session",
      quotaUsage: { fiveHour: [window(99)], weekly: [] },
      dailyUsage: [{
        date: "2026-07-15",
        inputTokens: 100,
        cachedInputTokens: 20,
        outputTokens: 40,
        reasoningOutputTokens: 0,
        totalTokens: 140,
        costUSD: 0.001,
        models: ["gpt-5"],
        projects: ["/repo/app"],
        quotaUsage: { fiveHour: [window(2), window(0, true)], weekly: [window(75)] },
      }],
    })]} />);

    const card = screen.getByText("Quota session").closest("article")!;
    const fiveHourValues = within(card).getByText("5h").nextElementSibling;
    expect(fiveHourValues).toHaveClass("flex-col");
    expect(fiveHourValues).toHaveTextContent("Approx. 2% · 88% left<1% · 90% left");
    expect(within(card).getByText("Weekly").parentElement).toHaveTextContent("Approx. 75% · 15% left");
    expect(card).not.toHaveTextContent("99%");
    expect(within(card).getByRole("img", { name: "5h usage Approx. 2%, remaining 88%" })).toHaveAttribute("data-quota-tone", "high");
    expect(within(card).getByRole("img", { name: "5h usage <1%, remaining 90%" })).toHaveAttribute("data-quota-tone", "high");
    expect(within(card).getByRole("img", { name: "Weekly usage Approx. 75%, remaining 15%" })).toHaveAttribute("data-quota-tone", "low");
    expect(within(card).getByLabelText("Estimated 5-hour and weekly quota usage and remaining quota")).toHaveAttribute("title", expect.stringContaining("latest observed snapshot"));
  });

  it("splits resumed usage by rollup date and opens the complete session", async () => {
    const onSessionClick = vi.fn();
    const resumed = session({
      inputTokens: 300,
      cachedInputTokens: 60,
      outputTokens: 120,
      totalTokens: 420,
      costUSD: 0.003,
      models: ["gpt-5", "gpt-5-mini"],
      projects: ["/repo/first", "/repo/second"],
      dailyUsage: [
        {
          date: "2026-07-01",
          inputTokens: 100,
          cachedInputTokens: 20,
          outputTokens: 40,
          reasoningOutputTokens: 0,
          totalTokens: 140,
          costUSD: 0.001,
          models: ["gpt-5"],
          projects: ["/repo/first"],
        },
        {
          date: "2026-07-02",
          inputTokens: 200,
          cachedInputTokens: 40,
          outputTokens: 80,
          reasoningOutputTokens: 0,
          totalTokens: 280,
          costUSD: 0.002,
          models: ["gpt-5-mini"],
          projects: ["/repo/second"],
        },
      ],
    });

    const { rerender } = render(
      <SessionUsageTable sessions={[resumed]} onSessionClick={onSessionClick} />,
    );

    const firstDay = document.getElementById("date-group-2026-07-01");
    const secondDay = document.getElementById("date-group-2026-07-02");
    expect(firstDay).not.toBeNull();
    expect(secondDay).not.toBeNull();
    expect(firstDay).toHaveTextContent("140");
    expect(firstDay).toHaveTextContent("gpt-5");
    expect(firstDay).not.toHaveTextContent("420");
    expect(secondDay).toHaveTextContent("280");
    expect(secondDay).toHaveTextContent("gpt-5-mini");
    expect(secondDay).not.toHaveTextContent("420");

    const sessionCard = within(secondDay!).getByText("fallback-session").closest("article");
    expect(sessionCard).not.toBeNull();
    expect(sessionCard!.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe(`${(160 / 280) * 100}%`);
    expect(within(sessionCard!).getByTestId("session-cost")).toHaveTextContent("$0.002");

    await userEvent.click(within(firstDay!).getByRole("button"));
    const firstDayCard = within(firstDay!).getByText("fallback-session").closest("article")!;
    expect(firstDayCard.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe(`${(80 / 140) * 100}%`);
    expect(within(firstDayCard).getByTestId("token-total")).toHaveTextContent("140");
    expect(within(firstDayCard).getByTestId("session-cost")).toHaveTextContent("$0.001");

    await userEvent.click(sessionCard!);
    expect(onSessionClick).toHaveBeenCalledWith(resumed);

    sessionCard!.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onSessionClick).toHaveBeenCalledTimes(3);

    rerender(
      <SessionUsageTable
        sessions={[resumed]}
        selectedProject="/repo/first"
        onSessionClick={onSessionClick}
      />,
    );
    expect(document.getElementById("date-group-2026-07-01")).not.toBeNull();
    expect(document.getElementById("date-group-2026-07-02")).toBeNull();
  });

  it("keeps sessions without usage on their modified date", () => {
    render(<SessionUsageTable sessions={[session({
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      dailyUsage: [{
        date: "2026-07-01",
        inputTokens: 0,
        cachedInputTokens: 0,
        outputTokens: 0,
        reasoningOutputTokens: 0,
        totalTokens: 0,
        costUSD: 0,
        models: [],
        projects: [],
      }],
    })]} />);

    expect(document.getElementById("date-group-2026-07-15")).not.toBeNull();
    expect(document.getElementById("date-group-2026-07-01")).toBeNull();
    expect(screen.getAllByText("No activity").length).toBeGreaterThan(0);
  });
});

describe("session titles", () => {
  it("orders subagents beneath their parent and shows their hierarchy metadata", () => {
    render(<SessionUsageTable sessions={[
      session({
        path: "/tmp/child.jsonl",
        sessionId: "child.jsonl",
        threadName: "Child task",
        agentSessionId: "child-id",
        parentSessionId: "root-id",
        agentDepth: 1,
        agentPath: "/root/researcher",
        agentNickname: "researcher",
        agentRole: "Research",
        modifiedAtMs: new Date("2026-07-15T09:00:00Z").getTime(),
      }),
      session({
        path: "/tmp/root.jsonl",
        sessionId: "root.jsonl",
        threadName: "Parent task",
        agentSessionId: "root-id",
        agentDepth: 0,
        agentPath: "/root",
        modifiedAtMs: new Date("2026-07-15T08:00:00Z").getTime(),
      }),
    ]} />);

    const cards = screen.getAllByTestId("session-card");
    expect(cards[0]).toHaveTextContent("Parent task");
    expect(cards[1]).toHaveTextContent("Child task");
    expect(cards[1].parentElement).toHaveAttribute("data-agent-depth", "1");
    expect(within(cards[1]).getByText("Subagent · researcher · Research")).toHaveAttribute(
      "title",
      "/root/researcher",
    );
    expect(within(cards[0]).queryByText("Subagent")).not.toBeInTheDocument();
    expect(within(cards[0].parentElement!).getByTestId("agent-child-stem")).toBeInTheDocument();
    expect(within(cards[1].parentElement!).getByTestId("agent-branch")).toBeInTheDocument();
  });

  it("shows the subagent summary inside the parent card and keeps one child visible when collapsed", async () => {
    const onSessionClick = vi.fn();
    const members = [
      session({ path: "/tmp/root.jsonl", sessionId: "root.jsonl", threadName: "Parent", agentSessionId: "root-id", costUSD: 1, dailyUsage: [] }),
      ...Array.from({ length: 4 }, (_, index) => session({
        path: `/tmp/child-${index}.jsonl`,
        sessionId: `child-${index}.jsonl`,
        threadName: `Child ${index}`,
        agentSessionId: `child-${index}`,
        parentSessionId: "root-id",
        agentDepth: 1,
        costUSD: index + 2,
        dailyUsage: [],
      })),
    ];

    render(<SessionUsageTable sessions={members} onSessionClick={onSessionClick} />);

    const group = screen.getByTestId("subagent-group");
    const parentCard = within(group).getByText("Parent").closest("article")!;
    expect(within(group).getAllByTestId("session-card")).toHaveLength(2);
    expect(within(parentCard).getByTestId("subagent-summary")).toHaveTextContent("4 subagents");
    expect(within(group).getByTestId("subagent-group-input")).toHaveTextContent("500");
    expect(within(group).getByTestId("subagent-group-cache")).toHaveTextContent("100");
    expect(within(group).getByTestId("subagent-group-output")).toHaveTextContent("200");
    expect(within(group).getByTestId("subagent-group-cost")).toHaveTextContent("$15.00");

    const summary = within(parentCard).getByTestId("subagent-summary");
    await userEvent.click(summary);
    expect(within(group).getAllByTestId("session-card")).toHaveLength(5);
    const branches = within(group).getAllByTestId("agent-branch");
    expect(branches).toHaveLength(4);
    expect(within(group).getAllByTestId("agent-sibling-stem")).toHaveLength(3);
    expect(onSessionClick).not.toHaveBeenCalled();

    await userEvent.click(summary);
    expect(within(group).getAllByTestId("session-card")).toHaveLength(2);
    expect(onSessionClick).not.toHaveBeenCalled();
  });

  it.each([".jsonl", ".jsonl.zst"])("shows names and file metadata without repeating a fallback ID (%s)", (extension) => {
    render(
      <SessionUsageTable
        sessions={[
          session({ path: `/tmp/titled${extension}`, sessionId: `titled-session${extension}`, threadName: "Fix login flow", sizeBytes: 2048 }),
          session({ path: `/tmp/fallback${extension}`, sessionId: `fallback-session${extension}`, sizeBytes: 3072 }),
        ]}
      />,
    );

    const titledCard = screen.getByText("Fix login flow").closest("article")!;
    const fallbackCard = screen.getByText("fallback-session").closest("article")!;
    expect(within(titledCard).getByText("titled-session")).toBeInTheDocument();
    expect(within(titledCard).getByText("2 KB")).toHaveAttribute("title", `/tmp/titled${extension}`);
    expect(within(fallbackCard).getAllByText("fallback-session")).toHaveLength(1);
    expect(within(fallbackCard).getByText("3 KB")).toHaveAttribute("title", `/tmp/fallback${extension}`);
  });

  it.each(["en", "zh", "ja"])("shows the modified time and complete tooltip in the %s interface language", async (language) => {
    const previousLanguage = i18n.language;
    onTestFinished(async () => {
      unmount();
      await i18n.changeLanguage(previousLanguage);
    });
    await i18n.changeLanguage(language);
    const modifiedAtMs = new Date("2026-07-15T08:23:47Z").getTime();
    const { unmount } = render(<SessionUsageTable sessions={[session({ modifiedAtMs })]} />);

    const expectedTime = new Date(modifiedAtMs).toLocaleTimeString(language, {
      hour: "2-digit",
      minute: "2-digit",
    });
    const time = screen.getByText(expectedTime);
    expect(time).toHaveAttribute("title", new Date(modifiedAtMs).toLocaleString(language));
    expect(time).not.toHaveTextContent("47");
  });

  it("limits project and model metadata and exposes complete lists in tooltips", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Badge limits",
      projects: ["/repo/one", "/repo/two", "/repo/three"],
      models: ["model-one", "model-two", "model-three", "model-four"],
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Badge limits").closest("article")!;
    expect(within(card).getByText("one")).toBeInTheDocument();
    expect(within(card).getByText("two")).toBeInTheDocument();
    expect(within(card).queryByText("three")).not.toBeInTheDocument();
    expect(within(card).getAllByText("+1")[0]).toHaveAttribute("title", "/repo/one\n/repo/two\n/repo/three");
    expect(within(card).getByText("model-one")).toBeInTheDocument();
    expect(within(card).getByText("model-three")).toBeInTheDocument();
    expect(within(card).queryByText("model-four")).not.toBeInTheDocument();
    expect(within(card).getAllByText("+1")[1].parentElement).toHaveAttribute("title", "model-one, model-two, model-three, model-four");
  });

  it("uses non-cached input, cached input, and output as non-overlapping token segments", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Token segments",
      inputTokens: 100,
      cachedInputTokens: 20,
      outputTokens: 40,
      totalTokens: 140,
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Token segments").closest("article")!;
    const input = card.querySelector<HTMLElement>("[data-token-segment='input']")!;
    const cached = card.querySelector<HTMLElement>("[data-token-segment='cached']")!;
    const output = card.querySelector<HTMLElement>("[data-token-segment='output']")!;
    expect(input.style.width).toBe(`${(80 / 140) * 100}%`);
    expect(cached.style.width).toBe(`${(20 / 140) * 100}%`);
    expect(output.style.width).toBe(`${(40 / 140) * 100}%`);
    expect(within(card).getByRole("img", { name: /80 non-cached input, 20 cached input, 40 output, 140 total/ })).toBeInTheDocument();
    expect(within(card).getByText("20", { selector: "strong" })).toBeInTheDocument();
  });

  it("keeps tiny non-zero token composition segments visible", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Tiny cached segment",
      inputTokens: 999,
      cachedInputTokens: 1,
      outputTokens: 1_000,
      totalTokens: 1_999,
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Tiny cached segment").closest("article")!;
    const cached = card.querySelector<HTMLElement>("[data-token-segment='cached']")!;
    expect(parseFloat(cached.style.width)).toBeCloseTo((1 / 1_999) * 100);
    expect(cached).toHaveStyle({ minWidth: "2px" });
  });

  it("normalizes token composition and shows total tokens and cost inline", () => {
    render(<SessionUsageTable sessions={[
      session({
        path: "/tmp/smaller.jsonl",
        sessionId: "smaller.jsonl",
        threadName: "Smaller session",
        inputTokens: 60,
        cachedInputTokens: 20,
        outputTokens: 40,
        totalTokens: 100,
        costUSD: 0.001,
        dailyUsage: [],
      }),
      session({
        path: "/tmp/larger.jsonl",
        sessionId: "larger.jsonl",
        threadName: "Larger session",
        inputTokens: 120,
        cachedInputTokens: 20,
        outputTokens: 80,
        totalTokens: 200,
        costUSD: 0.004,
        dailyUsage: [],
      }),
    ]} />);

    const smaller = screen.getByText("Smaller session").closest("article")!;
    const larger = screen.getByText("Larger session").closest("article")!;
    expect(smaller.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe("40%");
    expect(smaller.querySelector<HTMLElement>("[data-token-segment='cached']")!.style.width).toBe("20%");
    expect(smaller.querySelector<HTMLElement>("[data-token-segment='output']")!.style.width).toBe("40%");
    expect(larger.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe("50%");
    expect(larger.querySelector<HTMLElement>("[data-token-segment='cached']")!.style.width).toBe("10%");
    expect(larger.querySelector<HTMLElement>("[data-token-segment='output']")!.style.width).toBe("40%");
    expect(within(smaller).getByTestId("token-total")).toHaveTextContent("100");
    expect(within(larger).getByTestId("token-total")).toHaveTextContent("200");
    expect(within(smaller).getByTestId("session-cost")).toHaveTextContent("$0.001");
    expect(within(larger).getByTestId("session-cost")).toHaveTextContent("$0.004");
    expect(within(smaller).getByText("Cost")).toBeInTheDocument();
    expect(i18n.t("sessions.cols.cost", { lng: "zh" })).toBe("成本");
    expect(i18n.t("sessions.cols.cost", { lng: "ja" })).toBe("料金");
    expect(within(smaller).getByTestId("token-total").querySelector<HTMLElement>("[aria-hidden='true']")).toHaveStyle({ width: "50%" });
    expect(within(larger).getByTestId("token-total").querySelector<HTMLElement>("[aria-hidden='true']")).toHaveStyle({ width: "100%" });
    expect(within(smaller).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "low");
    expect(within(larger).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "high");
    expect(within(smaller).getByRole("img", { name: /Token breakdown: 40 non-cached input, 20 cached input, 40 output, 100 total$/ })).toBeInTheDocument();
  });

  it("uses compact numbers for million-token session totals", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Large session",
      inputTokens: 11_330_000,
      cachedInputTokens: 11_120_000,
      outputTokens: 28_100,
      totalTokens: 11_360_000,
      costUSD: 7.46,
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Large session").closest("article")!;
    expect(within(card).getByTestId("token-total")).toHaveTextContent("11.36M");
    expect(card).toHaveTextContent("Output 28.1K");
    expect(within(card).getByTestId("session-cost")).toHaveTextContent("$7.46");
  });

  it("keeps token composition independent of collapsed dates", () => {
    render(<SessionUsageTable sessions={[
      session({
        path: "/tmp/newer.jsonl",
        sessionId: "newer.jsonl",
        threadName: "Visible newer session",
        modifiedAtMs: new Date("2026-07-15T08:00:00Z").getTime(),
        inputTokens: 50,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 50,
        costUSD: 0.001,
        dailyUsage: [{
          date: "2026-07-15",
          inputTokens: 50,
          cachedInputTokens: 0,
          outputTokens: 0,
          reasoningOutputTokens: 0,
          totalTokens: 50,
          costUSD: 0.001,
          models: ["gpt-5"],
          projects: ["/repo/app"],
        }],
      }),
      session({
        path: "/tmp/older.jsonl",
        sessionId: "older.jsonl",
        threadName: "Collapsed older maximum",
        modifiedAtMs: new Date("2026-07-14T08:00:00Z").getTime(),
        inputTokens: 100,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 100,
        costUSD: 0.002,
        dailyUsage: [{
          date: "2026-07-14",
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 0,
          reasoningOutputTokens: 0,
          totalTokens: 100,
          costUSD: 0.002,
          models: ["gpt-5"],
          projects: ["/repo/app"],
        }],
      }),
    ]} />);

    expect(screen.queryByText("Collapsed older maximum")).not.toBeInTheDocument();
    const visible = screen.getByText("Visible newer session").closest("article")!;
    expect(visible.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe("100%");
    expect(within(visible).getByTestId("token-total")).toHaveTextContent("50");
    expect(within(visible).getByTestId("session-cost")).toHaveTextContent("$0.001");
  });

  it("shows inline totals after applying the project filter", () => {
    render(<SessionUsageTable
      selectedProject="/repo/selected"
      sessions={[
        session({
          path: "/tmp/selected.jsonl",
          sessionId: "selected.jsonl",
          threadName: "Selected project session",
          inputTokens: 50,
          cachedInputTokens: 0,
          outputTokens: 0,
          totalTokens: 50,
          costUSD: 0.001,
          projects: ["/repo/selected"],
          dailyUsage: [],
        }),
        session({
          path: "/tmp/other.jsonl",
          sessionId: "other.jsonl",
          threadName: "Other project maximum",
          inputTokens: 100,
          cachedInputTokens: 0,
          outputTokens: 0,
          totalTokens: 100,
          costUSD: 0.002,
          projects: ["/repo/other"],
          dailyUsage: [],
        }),
      ]}
    />);

    const selected = screen.getByText("Selected project session").closest("article")!;
    expect(screen.queryByText("Other project maximum")).not.toBeInTheDocument();
    expect(selected.querySelector<HTMLElement>("[data-token-segment='input']")!.style.width).toBe("100%");
    expect(within(selected).getByTestId("token-total")).toHaveTextContent("50");
    expect(within(selected).getByTestId("session-cost")).toHaveTextContent("$0.001");
  });

  it("keeps zero bars empty and makes tiny non-zero values visible", () => {
    render(<SessionUsageTable sessions={[
      session({
        path: "/tmp/zero.jsonl",
        sessionId: "zero.jsonl",
        threadName: "Zero comparison session",
        inputTokens: 0,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUSD: 0,
        dailyUsage: [],
      }),
      session({
        path: "/tmp/tiny.jsonl",
        sessionId: "tiny.jsonl",
        threadName: "Tiny comparison session",
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 1,
        costUSD: 0.000001,
        dailyUsage: [],
      }),
      session({
        path: "/tmp/maximum.jsonl",
        sessionId: "maximum.jsonl",
        threadName: "Maximum comparison session",
        inputTokens: 10_000,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 10_000,
        costUSD: 1,
        dailyUsage: [],
      }),
    ]} />);

    const zero = screen.getByText("Zero comparison session").closest("article")!;
    const tiny = screen.getByText("Tiny comparison session").closest("article")!;
    expect(within(zero).getByTestId("token-bar")).toBeEmptyDOMElement();
    expect(within(zero).getByTestId("token-total")).toHaveTextContent("0");
    expect(within(zero).getByTestId("session-cost")).toHaveTextContent("$0.00");
    expect(zero.innerHTML).not.toContain("NaN");
    expect(tiny.querySelector<HTMLElement>("[data-token-segment='input']")).toHaveStyle({ width: "100%", minWidth: "2px" });
    expect(within(tiny).getByTestId("token-total")).toHaveTextContent("1");
    expect(within(tiny).getByTestId("session-cost")).toHaveTextContent("$0.00");
  });

  it("shows the complete model name in a session card", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Long model name",
      models: ["gpt-5.6-sol"],
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Long model name").closest("article")!;
    const model = within(card).getByText("gpt-5.6-sol", { selector: "span" });
    expect(model).not.toHaveClass("truncate");
    expect(model.className).not.toContain("max-w-");
  });

  it("renders an empty neutral token bar and neutral cost for an inactive session", () => {
    render(<SessionUsageTable sessions={[session({
      threadName: "Inactive session",
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      costUSD: 0,
      dailyUsage: [],
    })]} />);

    const card = screen.getByText("Inactive session").closest("article")!;
    expect(within(card).getByRole("img", { name: "No token activity" })).toBeEmptyDOMElement();
    expect(within(card).getByTestId("token-total")).toHaveTextContent("0");
    expect(within(card).getByTestId("session-cost")).toHaveTextContent("$0.00");
    expect(within(card).getByText("No activity")).toBeInTheDocument();
  });

  it("adds stable model colors and relative cost tones", () => {
    const costSession = (threadName: string, path: string, costUSD: number, model: string) => session({
      threadName,
      path,
      sessionId: `${threadName}.jsonl`,
      costUSD,
      models: [model],
      dailyUsage: [],
    });
    render(<SessionUsageTable sessions={[
      costSession("Zero", "/tmp/zero.jsonl", 0, "shared-model"),
      costSession("Low", "/tmp/low.jsonl", 0.001, "shared-model"),
      costSession("Medium", "/tmp/medium.jsonl", 0.002, "other-model"),
      costSession("High", "/tmp/high.jsonl", 0.003, "third-model"),
    ]} />);

    const card = (name: string) => screen.getByText(name, { selector: "h3" }).closest("article")!;
    expect(within(card("Zero")).getByTestId("session-cost")).toHaveTextContent("$0.00");
    expect(within(card("Low")).getByTestId("session-cost")).toHaveTextContent("$0.001");
    expect(within(card("Medium")).getByTestId("session-cost")).toHaveTextContent("$0.002");
    expect(within(card("High")).getByTestId("session-cost")).toHaveTextContent("$0.003");
    expect(within(card("Zero")).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "zero");
    expect(within(card("Low")).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "low");
    expect(within(card("Medium")).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "medium");
    expect(within(card("High")).getByTestId("session-cost")).toHaveAttribute("data-cost-tone", "high");
    const sharedModels = screen.getAllByText("shared-model", { selector: "article span" });
    expect(sharedModels).toHaveLength(2);
    expect(sharedModels[0]).toHaveAttribute("data-model-tone", sharedModels[1].getAttribute("data-model-tone"));
    expect(sharedModels[0]).toHaveClass("rounded-full", "border");
  });

  it("filters project sessions by summary name", async () => {
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_session_days" || command === "fetch_project_day_sessions") return projectSessionsResult(command, args, [
        session({ path: "/tmp/alpha.jsonl", sessionId: "alpha-id.jsonl", threadName: "Alpha launch notes" }),
        session({ path: "/tmp/beta.jsonl", sessionId: "beta-id.jsonl", threadName: "Beta cleanup" }),
      ]);
      if (command === "fetch_project_analytics") return {
        project: "/repo/app", displayName: "app", range: "30d", startDate: "2026-07-01", endDate: "2026-07-30", timezone: "UTC",
        summary: { project: "/repo/app", displayName: "app", inputTokens: 200, cachedInputTokens: 40, outputTokens: 80, totalTokens: 280, costUSD: 0.002 },
        models: Array.from({ length: 7 }, (_, index) => ({ model: `model-${index + 1}`, totalTokens: 70 - index * 10 })),
        daily: [{ date: "2026-07-30", inputTokens: 200, cachedInputTokens: 40, outputTokens: 80, totalTokens: 280, costUSD: 0.002 }],
      };
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(
      <ProjectSessionsModal
        project={{ project: "/repo/app", displayName: "app", totalTokens: 280, costUSD: 0.002 }}
        range="30d"
        onClose={vi.fn()}
        onGoToSessions={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Alpha launch notes")).toBeInTheDocument());
    const header = screen.getByTestId("project-modal-header");
    for (const [label, value] of [["Uncached", "160"], ["Input (including cache)", "200"], ["Cached", "40"], ["Output", "80"]]) {
      expect(within(header).getByText(label).parentElement).toHaveTextContent(value);
    }
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Session Usage Details" })).not.toBeInTheDocument();
    expect(screen.queryByText("Model token share")).not.toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("fetch_project_analytics", { project: "/repo/app", range: "30d" });
    expect(screen.getByText("Daily token and cost trend")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Search title, session ID, model, or project..."), "alpha launch");

    await waitFor(() => {
      expect(screen.queryByText("Beta cleanup")).not.toBeInTheDocument();
      expect(screen.getByText("Alpha launch notes")).toBeInTheDocument();
    });
    expect(screen.getByText("Alpha launch notes")).toBeInTheDocument();
    expect(screen.getByText(/alpha-id/)).toBeInTheDocument();
    expect(screen.queryByText("Beta cleanup")).not.toBeInTheDocument();
  });

  it("shows and searches Codex project labels while retaining cwd filtering", async () => {
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_session_days" || command === "fetch_project_day_sessions") return projectSessionsResult(command, args, [session({
        path: "/tmp/codex.jsonl",
        sessionId: "codex-id.jsonl",
        threadName: "Usage work",
        projects: ["/repo/codex-usage-desktop"],
        dailyUsage: [{ ...session({}).dailyUsage[0], projects: ["/repo/codex-usage-desktop"] }],
        projectReferences: [{
          path: "/repo/codex-usage-desktop",
          displayName: "codex-usage-desktop",
          codexProjectId: "local-app",
          codexProjectName: "Codex Usage Desktop",
          codexProjectRoot: "/repo/codex-usage-desktop",
        }],
      })]);
      if (command === "fetch_project_analytics") return {
        project: "/repo/codex-usage-desktop", displayName: "codex-usage-desktop",
        codexProjectName: "Codex Usage Desktop", range: "30d", startDate: "2026-07-01", endDate: "2026-07-30", timezone: "UTC",
        summary: { project: "/repo/codex-usage-desktop", displayName: "codex-usage-desktop", codexProjectName: "Codex Usage Desktop", inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, totalTokens: 2, costUSD: 0 },
        models: [], daily: [],
      };
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<ProjectSessionsModal project={{ project: "/repo/codex-usage-desktop", displayName: "codex-usage-desktop", codexProjectName: "Codex Usage Desktop", totalTokens: 2, costUSD: 0 }} range="30d" onClose={vi.fn()} onGoToSessions={vi.fn()} />);

    expect(await screen.findByRole("dialog", { name: "Codex Usage Desktop" })).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Search title, session ID, model, or project..."), "Codex Usage");
    expect(await screen.findByText("Usage work")).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("fetch_project_analytics", { project: "/repo/codex-usage-desktop", range: "30d" });
  });

  it("keeps sessions usable when project analytics fails", async () => {
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_analytics") throw new Error("analytics offline");
      if (command === "fetch_project_session_days" || command === "fetch_project_day_sessions") return projectSessionsResult(command, args, [session({ threadName: "Available session" })]);
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<ProjectSessionsModal project={{ project: "/repo/app", displayName: "app", totalTokens: 140, costUSD: 0.001 }} range="7d" onClose={vi.fn()} onGoToSessions={vi.fn()} />);

    expect(await screen.findByText("Available session")).toBeInTheDocument();
    expect(await screen.findByText(/analytics offline/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search title, session ID, model, or project...")).toBeEnabled();
  });

  it("restricts days to the selected range and counts resumed sessions once", async () => {
    const recent = session({ path: "/tmp/recent.jsonl", threadName: "Recent work" });
    const earlierDay = { ...recent.dailyUsage[0], date: "2026-07-14" };
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_session_days" || command === "fetch_project_day_sessions") return projectSessionsResult(command, args, [
        { ...recent, dailyUsage: [...recent.dailyUsage, earlierDay] },
        session({ path: "/tmp/history.jsonl", threadName: "Historical work", dailyUsage: [{ ...earlierDay, date: "2026-01-01" }] }),
        session({ path: "/tmp/other.jsonl", threadName: "Other project", projects: ["/repo/other"], dailyUsage: [{ ...earlierDay, projects: ["/repo/other"] }] }),
      ]);
      if (command === "fetch_project_analytics") return {
        project: "/repo/app", displayName: "app", range: "7d", startDate: "2026-07-10", endDate: "2026-07-16", timezone: "UTC",
        summary: { project: "/repo/app", displayName: "app", inputTokens: 100, cachedInputTokens: 20, outputTokens: 40, totalTokens: 140, costUSD: 0.001 },
        models: [], daily: [],
      };
      throw new Error(`Unexpected invoke: ${command}`);
    });
    const onSessionClick = vi.fn();
    render(<ProjectSessionsModal project={{ project: "/repo/app", displayName: "app", totalTokens: 140, costUSD: 0.001 }} range="7d" onClose={vi.fn()} onGoToSessions={vi.fn()} onSessionClick={onSessionClick} />);

    expect(await screen.findByText("Recent work")).toBeInTheDocument();
    expect(screen.getAllByText("Recent work", { selector: "h3" })).toHaveLength(1);
    expect(screen.queryByText("Historical work")).not.toBeInTheDocument();
    expect(screen.queryByText("Other project")).not.toBeInTheDocument();
    expect(screen.getByText("Sessions", { selector: "header span" }).parentElement).toHaveTextContent("Sessions1");
    expect(screen.getByText(/Sessions within the selected date range/)).toBeInTheDocument();
    expect(screen.getByText("Statistics: 2026-07-10 – 2026-07-16 · UTC")).toBeInTheDocument();
    const olderGroup = document.getElementById("date-group-2026-07-14")!;
    const dateToggle = within(olderGroup).getAllByRole("button")[0];
    expect(dateToggle).toHaveAttribute("aria-expanded", "false");
    expect(invokeMock).not.toHaveBeenCalledWith("fetch_project_day_sessions", expect.objectContaining({ date: "2026-07-14" }));
    await userEvent.click(dateToggle);
    await waitFor(() => expect(screen.getAllByText("Recent work", { selector: "h3" })).toHaveLength(2));
    await userEvent.click(within(olderGroup).getByText("Recent work"));
    expect(onSessionClick.mock.calls[0][0]).toMatchObject({ path: "/tmp/recent.jsonl", totalTokens: 140 });
    expect(invokeMock).not.toHaveBeenCalledWith("fetch_session_details");
  });

  it("reuses subagent expansion and searches session IDs, models and project paths", async () => {
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_analytics") throw new Error("analytics offline");
      if (command === "fetch_project_session_days" || command === "fetch_project_day_sessions") return projectSessionsResult(command, args, [
        session({ path: "/tmp/root.jsonl", sessionId: "root-id.jsonl", threadName: "Root task", agentSessionId: "root" }),
        session({ path: "/tmp/child.jsonl", threadName: "Child task", agentSessionId: "child", parentSessionId: "root", agentDepth: 1 }),
        session({ path: "/tmp/second.jsonl", threadName: "Second child", agentSessionId: "second", parentSessionId: "root", agentDepth: 1 }),
      ]);
      throw new Error(`Unexpected invoke: ${command}`);
    });
    render(<ProjectSessionsModal project={{ project: "/repo/app", displayName: "app", totalTokens: 420, costUSD: 0.003 }} range="7d" onClose={vi.fn()} onGoToSessions={vi.fn()} />);
    expect(await screen.findByText("Root task")).toBeInTheDocument();
    expect(screen.queryByText("Second child")).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId("subagent-summary"));
    expect(screen.getByText("Second child")).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search project sessions" });
    for (const query of ["ROOT-ID", "gpt-5", "/repo/app"]) {
      await userEvent.clear(search);
      await userEvent.type(search, query);
      expect(await screen.findByText("Root task")).toBeInTheDocument();
    }
    await userEvent.clear(search);
    await userEvent.type(search, "missing");
    expect(await screen.findByText("No sessions match your search query")).toBeInTheDocument();
  });

  it.each(["empty", "error", "loading"])("shows the %s session state independently of analytics", async (state) => {
    invokeMock.mockImplementation(async (command: string, args: any) => {
      if (command === "fetch_project_analytics") throw new Error("analytics offline");
      if (command === "fetch_project_session_days") {
        if (state === "error") throw new Error("sessions offline");
        if (state === "loading") return new Promise(() => {});
        return projectSessionsResult(command, args, []);
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });
    render(<ProjectSessionsModal project={{ project: "/repo/app", displayName: "app", totalTokens: 0, costUSD: 0 }} range="7d" onClose={vi.fn()} onGoToSessions={vi.fn()} />);
    const expected = state === "empty" ? "No sessions found for this project." : state === "error" ? "sessions offline" : "Loading Session Details";
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(await screen.findByText(/analytics offline/)).toBeInTheDocument();
  });

  it("shows the Codex project name in session details while retaining the cwd", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await i18n.changeLanguage("en");
    invokeMock.mockResolvedValue(replayDetail({
      threadName: "Usage work",
      summary: {
        ...replayDetail({}).summary,
        projects: ["/repo/codex-usage-desktop"],
      },
    }));

    render(<SessionDetailModal session={session({
      threadName: "Usage work",
      projects: ["/repo/codex-usage-desktop"],
      projectReferences: [{
        path: "/repo/codex-usage-desktop",
        displayName: "codex-usage-desktop",
        codexProjectId: "local-app",
        codexProjectName: "Codex Usage Desktop",
        codexProjectRoot: "/repo/codex-usage-desktop",
      }],
    })} onClose={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Details" }));
    const project = screen.getByTitle("/repo/codex-usage-desktop");
    expect(within(project).getByText("Codex Usage Desktop")).toBeInTheDocument();
    expect(project).toHaveAttribute("title", "/repo/codex-usage-desktop");
    expect(project).toHaveTextContent("/repo/codex-usage-desktop");
    expect(within(project).getByText("Codex project")).toBeInTheDocument();
    await user.click(project);
    expect(writeText).toHaveBeenCalledWith("/repo/codex-usage-desktop");
    expect(project).toHaveAccessibleName("Project path copied: /repo/codex-usage-desktop");
  });

  it("shows summary input and output tokens before and after replay loads", async () => {
    let resolveDetail!: (detail: SessionReplayDetail) => void;
    invokeMock.mockReturnValue(new Promise<SessionReplayDetail>((resolve) => { resolveDetail = resolve; }));
    render(<SessionDetailModal session={session({})} onClose={vi.fn()} />);
    const summary = screen.getByRole("region", { name: "Session summary" });
    expect(within(summary).getByText("Input tokens").parentElement).toHaveTextContent("100");
    expect(within(summary).getByText("Output tokens").parentElement).toHaveTextContent("40");
    resolveDetail(replayDetail({ summary: { ...replayDetail({}).summary, inputTokens: 250, outputTokens: 75 } }));
    await waitFor(() => expect(within(summary).getByText("Input tokens").parentElement).toHaveTextContent("250"));
    expect(within(summary).getByText("Output tokens").parentElement).toHaveTextContent("75");
  });

  it("navigates to message starts by scrolling only the replay viewport", async () => {
    const scrollIntoView = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView;
    await i18n.changeLanguage("en");
    invokeMock.mockResolvedValue(replayDetail({
      turns: [
        { turnId: "turn-1", prompt: "Investigate the sync issue" },
        { turnId: "turn-2", prompt: "Apply the verified fix" },
      ].map(({ turnId, prompt }) => ({
        turnId,
        startedAt: null,
        completedAt: null,
        durationMs: null,
        systemMessages: [],
        userMessages: [{ timestamp: null, kind: "message", text: prompt }],
        assistantMessages: turnId === "turn-2" ? [
          { timestamp: null, kind: "message", text: "Checking the fix now" },
          { timestamp: null, kind: "message", text: "The fix passed verification" },
          { timestamp: null, kind: "message", text: "  " },
        ] : [],
        reasoningSummaries: [],
        toolCalls: [],
        patchResults: [],
        tokenEvents: [],
        errors: [],
        items: [],
      })),
    }));

    render(<SessionDetailModal session={session({})} onClose={vi.fn()} />);

    const navigation = await screen.findByRole("navigation", { name: "Quick navigation" });
    expect(within(navigation).getByRole("button", { name: /Navigate to prompt in turn turn-1.*Investigate the sync issue/ }).parentElement).toHaveAttribute("aria-current", "location");
    const secondTurn = within(navigation).getByRole("button", { name: /Navigate to prompt in turn turn-2.*Apply the verified fix/ });
    expect(within(navigation).getByText("The fix passed verification")).toBeVisible();
    expect(within(navigation).queryByText("Checking the fix now")).not.toBeInTheDocument();
    expect(within(navigation).getByRole("button", { name: /Navigate to end of turn turn-1.*Investigate the sync issue/ })).toBeInTheDocument();
    const scroll = screen.getByTestId("session-detail-scroll");
    const scrollTo = vi.fn();
    scroll.scrollTo = scrollTo;
    vi.spyOn(scroll, "scrollHeight", "get").mockReturnValue(1800);
    vi.spyOn(scroll, "clientHeight", "get").mockReturnValue(400);
    scroll.scrollTop = 200;
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue({ top: 100, bottom: 500 } as DOMRect);
    const turnToggle = screen.getByRole("button", { name: /Turn turn-2.*Collapse/ });
    const section = turnToggle.parentElement!;
    section.style.scrollMarginTop = "20px";
    const prompt = within(section).getByText("Apply the verified fix").closest("article")!;
    vi.spyOn(prompt, "getBoundingClientRect").mockReturnValue({ top: 900 } as DOMRect);
    vi.spyOn(section, "getBoundingClientRect").mockReturnValue({ top: 800, bottom: 1400 } as DOMRect);
    await userEvent.click(secondTurn);
    expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: 980 });
    expect(secondTurn.parentElement).toHaveAttribute("aria-current", "location");
    scroll.scrollTop = 300;
    fireEvent.scroll(scroll);
    expect(secondTurn.parentElement).toHaveAttribute("aria-current", "location");
    scroll.scrollTop = 980;
    fireEvent.scroll(scroll);
    expect(secondTurn.parentElement).toHaveAttribute("aria-current", "location");
    scroll.scrollTop = 200;
    fireEvent.scroll(scroll);
    expect(secondTurn.parentElement).not.toHaveAttribute("aria-current");
    const reply = within(section).getByText("The fix passed verification").closest("article")!;
    vi.spyOn(reply, "getBoundingClientRect").mockReturnValue({ top: 1200 } as DOMRect);
    const replyToggle = within(reply).getByRole("button", { name: /Assistant.*Collapse/ });
    await userEvent.click(replyToggle);
    expect(replyToggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(within(navigation).getByRole("button", { name: /Navigate to last reply in turn turn-2.*The fix passed verification/ }));
    expect(replyToggle).toHaveAttribute("aria-expanded", "true");
    expect(scrollTo).toHaveBeenLastCalledWith({ behavior: "smooth", top: 1280 });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it.each([".jsonl", ".jsonl.zst"])("falls back to the session ID in session details (%s)", async (extension) => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    invokeMock.mockResolvedValue({
      path: `/tmp/fallback${extension}`,
      sessionId: `rollout-2026-10-15T09-00-00-fallback-session${extension}`,
      threadName: null,
      modifiedAtMs: new Date("2026-07-15T08:00:00Z").getTime(),
      sizeBytes: 1024,
      summary: {
        startTime: null,
        endTime: null,
        durationMs: null,
        timeToFirstTokenMs: null,
        cwd: null,
        projects: [],
        models: [],
        cliVersion: null,
        git: {},
        inputTokens: 100,
        cachedInputTokens: 20,
        outputTokens: 40,
        reasoningOutputTokens: 0,
        totalTokens: 140,
        costUSD: 0.001,
        turnCount: 0,
        messageCount: 0,
        toolCallCount: 0,
        patchCount: 0,
        errorCount: 0,
      },
      turns: [],
    });

    render(<SessionDetailModal session={session({ sessionId: `rollout-2026-10-15T09-00-00-fallback-session${extension}` })} onClose={vi.fn()} />);

    const dialog = await screen.findByRole("dialog", { name: "fallback-session" });
    const sessionIdButton = within(dialog).getByRole("button", { name: "Copy /resume command" });
    await userEvent.click(sessionIdButton);
    expect(writeText).toHaveBeenCalledWith("/resume fallback-session ");
  });

  it.each(["\nProcess exited with code 0", ""])("renders command exit states without treating source text as metadata (%s)", async (exitMarker) => {
    await i18n.changeLanguage("en");
    invokeMock.mockResolvedValue(replayDetail({
      turns: [{
        turnId: "turn-1",
        startedAt: "2026-09-07T11:09:30.000Z",
        completedAt: "2026-09-07T11:09:56.797Z",
        durationMs: 26_797,
        systemMessages: [],
        userMessages: [],
        assistantMessages: [],
        reasoningSummaries: [],
        toolCalls: [{
          callId: "call-start",
          name: "exec",
          status: "failed",
          arguments: JSON.stringify({ cmd: "pnpm tauri dev", workdir: "/repo/app" }),
          output: "{\"exit_code\":0}\n\u001b[31mError: Port 5273 is already in use\u001b[39m\nCommand failed with exit code 7.",
          stderr: null,
          startedAt: "2026-09-07T11:09:31.000Z",
          completedAt: "2026-09-07T11:09:56.793Z",
          durationMs: 25_793,
          isError: true,
        }, {
          callId: "call-source-preview",
          name: "exec",
          status: "completed",
          arguments: JSON.stringify({ cmd: "rtk sed -n '1,20p' src/example.test.ts" }),
          output: `const fixture = 'Command failed with exit code 7.';${exitMarker}`,
          stderr: null,
          startedAt: "2026-09-07T11:09:57.000Z",
          completedAt: "2026-09-07T11:09:58.000Z",
          durationMs: 1_000,
          isError: false,
        }],
        patchResults: [],
        tokenEvents: [{
          timestamp: "2026-09-07T11:09:56.797Z",
          model: "gpt-5.5",
          inputTokens: 86_948,
          cachedInputTokens: 86_400,
          outputTokens: 53,
          reasoningOutputTokens: 6,
          totalTokens: 87_001,
        }],
        errors: [],
        items: [{
          kind: "toolCall",
          callId: "call-start",
          name: "exec",
          status: "failed",
          arguments: JSON.stringify({ cmd: "pnpm tauri dev", workdir: "/repo/app" }),
          output: "{\"exit_code\":0}\n\u001b[31mError: Port 5273 is already in use\u001b[39m\nCommand failed with exit code 7.",
          stderr: null,
          startedAt: "2026-09-07T11:09:31.000Z",
          completedAt: "2026-09-07T11:09:56.793Z",
          durationMs: 25_793,
          isError: true,
        }, {
          kind: "tokenUsage",
          timestamp: "2026-09-07T11:09:56.797Z",
          model: "gpt-5.5",
          inputTokens: 86_948,
          cachedInputTokens: 86_400,
          outputTokens: 53,
          reasoningOutputTokens: 6,
          totalTokens: 87_001,
        }, {
          kind: "toolCall",
          callId: "call-source-preview",
          name: "exec",
          status: "completed",
          arguments: JSON.stringify({ cmd: "rtk sed -n '1,20p' src/example.test.ts" }),
          output: `const fixture = 'Command failed with exit code 7.';${exitMarker}`,
          stderr: null,
          startedAt: "2026-09-07T11:09:57.000Z",
          completedAt: "2026-09-07T11:09:58.000Z",
          durationMs: 1_000,
          isError: false,
        }],
      }],
    }));

    render(<SessionDetailModal session={session({})} onClose={vi.fn()} />);

    const tokenMetadata = await screen.findByText("87k tokens");
    const activityButton = tokenMetadata.closest("button");
    expect(activityButton).toHaveTextContent("Ran");
    expect(activityButton).not.toHaveTextContent("exit 7");
    expect(activityButton).toHaveTextContent("pnpm tauri dev");
    expect(document.body).not.toHaveTextContent("[31m");
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining("Input (incl. cache): 86,948"));
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining("Cached: 86,400"));
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining("Output: 53"));
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining("Reasoning: 6"));
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining("Total tokens: 87,001"));
    await userEvent.click(screen.getByRole("button", { name: /Explored/ }));
    const successfulActivity = screen.getByRole("button", { name: /Ran rtk sed/ });
    expect(successfulActivity).not.toHaveTextContent("exit 0");

    await i18n.changeLanguage("zh");
    expect(activityButton).toHaveTextContent("Ran");
    expect(activityButton).not.toHaveTextContent("执行失败");
    await i18n.changeLanguage("en");
  });

  it("shows the parent-child agent hierarchy and opens a subagent replay", async () => {
    await i18n.changeLanguage("en");
    const agents = [
      replayAgent({ path: "/tmp/child.jsonl", sessionId: "child-id", parentSessionId: "root-id", depth: 1, agentPath: "/root", nickname: "Curie", threadName: "Research task", costUSD: 0.002 }),
      replayAgent({ path: "/tmp/grandchild.jsonl", sessionId: "grandchild-id", parentSessionId: "child-id", depth: 2, agentPath: "/root", role: "Tester", threadName: "Test task", costUSD: 0.003 }),
      replayAgent({ path: "/tmp/root.jsonl", sessionId: "root-id" }),
      replayAgent({ path: "/tmp/child-2.jsonl", sessionId: "child-2-id", parentSessionId: "root-id", depth: 1, agentPath: "/root/reviewer", nickname: "Reviewer", threadName: "Review task", costUSD: 0.004 }),
      replayAgent({ path: "/tmp/child-3.jsonl", sessionId: "child-3-id", parentSessionId: "root-id", depth: 1, agentPath: "/root/writer", nickname: "Writer", threadName: "Write task", costUSD: 0.005 }),
    ];
    invokeMock.mockImplementation(async (command: string, args?: { path?: string }) => {
      if (command !== "fetch_session_detail") throw new Error(`Unexpected invoke: ${command}`);
      return replayDetail({
        path: args?.path ?? "/tmp/root.jsonl",
        threadName: args?.path === "/tmp/child.jsonl" ? "Research task" : "Root task",
        agents,
      });
    });

    render(<SessionDetailModal session={session({ path: "/tmp/root.jsonl", threadName: "Root task" })} onClose={vi.fn()} />);

    const hierarchy = await screen.findByRole("region", { name: "4 subagents" });
    expect(within(hierarchy).getByText("4 subagents")).toBeInTheDocument();
    const rootButton = within(hierarchy).getByRole("button", { name: /root.*Root task.*Root.*Current/ });
    const childButton = within(hierarchy).getByRole("button", { name: /Curie.*Research task.*Subagent/ });
    const grandchildButton = within(hierarchy).getByRole("button", { name: /Tester.*Test task.*Subagent/ });
    expect(within(childButton).getAllByText("Curie")).toHaveLength(1);
    expect(rootButton).toHaveStyle({ paddingLeft: "8px" });
    expect(childButton).toHaveStyle({ paddingLeft: "32px" });
    expect(grandchildButton).toHaveStyle({ paddingLeft: "56px" });
    expect(within(rootButton).getByTestId("agent-tree-trunk")).toHaveStyle({ left: "15px" });
    expect(within(childButton).getByTestId("agent-tree-connector")).toHaveStyle({ left: "15px" });
    expect(within(grandchildButton).getByTestId("agent-tree-connector")).toHaveStyle({ left: "39px" });
    expect(within(hierarchy).getAllByRole("button")).toHaveLength(4);
    expect(within(hierarchy).getAllByRole("button")[1]).toBe(rootButton);
    expect(within(hierarchy).getByTestId("agent-group-input")).toHaveTextContent("500");
    expect(within(hierarchy).getByTestId("agent-group-cache")).toHaveTextContent("100");
    expect(within(hierarchy).getByTestId("agent-group-output")).toHaveTextContent("200");
    expect(within(hierarchy).getByTestId("agent-group-cost")).toHaveTextContent("$0.015");

    await userEvent.click(within(hierarchy).getByRole("button", { name: /4 subagents/ }));
    expect(within(hierarchy).getAllByRole("button")).toHaveLength(6);

    await userEvent.click(childButton);
    expect(await screen.findByRole("dialog", { name: "Research task" })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenLastCalledWith("fetch_session_detail", { path: "/tmp/child.jsonl" });
  });

  it("ends the last visible agent connector with a corner when collapsed", async () => {
    await i18n.changeLanguage("en");
    const agents = [
      replayAgent({ path: "/tmp/root.jsonl", sessionId: "root-id" }),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...replayAgent({
          path: `/tmp/child-${index}.jsonl`,
          sessionId: `child-${index}-id`,
          parentSessionId: "root-id",
          depth: 1,
          agentPath: `/root/child-${index}`,
          threadName: `Child ${index}`,
        }),
      })),
    ];
    invokeMock.mockResolvedValue(replayDetail({ agents }));

    render(<SessionDetailModal session={session({ path: "/tmp/root.jsonl", threadName: "Root task" })} onClose={vi.fn()} />);

    const hierarchy = await screen.findByRole("region", { name: "4 subagents" });
    const firstChild = within(hierarchy).getByRole("button", { name: /child-0.*Child 0.*Subagent/ });
    const lastVisibleChild = within(hierarchy).getByRole("button", { name: /child-1.*Child 1.*Subagent/ });
    expect(within(firstChild).getByTestId("agent-tree-connector")).toHaveClass("-bottom-0.5");
    expect(within(lastVisibleChild).getByTestId("agent-tree-connector")).toHaveClass("bottom-1/2");
    expect(within(lastVisibleChild).getByTestId("agent-tree-connector")).not.toHaveClass("-bottom-0.5");
  });

  it("shows complete quota windows and localized estimation guidance in session details", async () => {
    await i18n.changeLanguage("zh");
    invokeMock.mockResolvedValue({
      path: "/tmp/fallback.jsonl",
      sessionId: "fallback-session.jsonl",
      threadName: null,
      modifiedAtMs: 0,
      sizeBytes: 0,
      summary: {
        startTime: null, endTime: null, durationMs: null, timeToFirstTokenMs: null,
        cwd: null, projects: [], models: [], cliVersion: null, git: {}, inputTokens: 0,
        cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 0,
        costUSD: 0, turnCount: 0, messageCount: 0, toolCallCount: 0, patchCount: 0, errorCount: 0,
      },
      turns: [],
    });
    const quotaWindow = {
      windowMinutes: 300,
      resetsAt: "2026-07-15T13:00:00Z",
      observedStartAt: "2026-07-15T08:00:00Z",
      observedEndAt: "2026-07-15T09:00:00Z",
      observedStartPercent: 10,
      observedEndPercent: 14,
      observedDeltaPercent: 4,
      belowResolution: false,
    };

    render(<SessionDetailModal session={session({ quotaUsage: { fiveHour: [quotaWindow, { ...quotaWindow, observedEndPercent: 12, observedDeltaPercent: 2 }], weekly: [] } })} onClose={vi.fn()} />);

    expect(await screen.findByText("观测到的限额消耗")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "会话摘要" })).getByText("观测到的限额消耗")).toBeInTheDocument();
    expect(screen.getByText("5h")).toBeInTheDocument();
    expect(screen.getByText("周")).toBeInTheDocument();
    expect(screen.getByText("使用了 4% • 90% → 86%")).toBeInTheDocument();
    expect(screen.getByText("使用了 2% • 90% → 88%")).toBeInTheDocument();
    expect(screen.getByText(/列表显示最近一次观测快照时的剩余额度/)).toBeInTheDocument();
    await i18n.changeLanguage("en");
  });
});


describe("session refresh", () => {
  beforeEach(() => { invokeMock.mockReset(); });
  const scan = { importedDays: 1, scannedAt: "2026-09-01", timezone: "UTC" };
  const turn = (turnId: string): SessionReplayDetail["turns"][number] => ({
    turnId, startedAt: null, completedAt: null, durationMs: null, systemMessages: [],
    userMessages: [], assistantMessages: [], reasoningSummaries: [], toolCalls: [],
    patchResults: [], tokenEvents: [], errors: [], items: [],
  });

  it("releases a cold replay and restores its scroll and collapsed turns when selected again", async () => {
    await i18n.changeLanguage("en");
    const row = session({});
    const replay = replayDetail({ path: row.path, turns: [turn("old"), turn("next")] });
    invokeMock.mockResolvedValue(replay);
    const tab = (active: boolean) =>
      <SessionDetailModal session={row} isActive={active} retainReplay={active} onClose={vi.fn()} />;
    const { rerender } = render(tab(true));
    await userEvent.click(await screen.findByRole("button", { name: /Turn old/, expanded: true }));
    const scroll = screen.getByTestId("session-detail-scroll");
    scroll.scrollTop = 123;
    fireEvent.scroll(scroll);
    rerender(tab(false));
    expect(scroll.querySelector("section")).toBeNull();
    scroll.scrollTop = 0;
    rerender(tab(true));
    await screen.findByRole("button", { name: /Turn old/, expanded: false });
    expect(scroll.scrollTop).toBe(123);
    expect(invokeMock.mock.calls.filter(([name]) => name === "fetch_session_detail")).toHaveLength(2);
  });

  it("keeps content while busy, retries failure and preserves tab, scroll and turn expansion", async () => {
    await i18n.changeLanguage("en");
    let complete!: (value: unknown) => void;
    const initial = replayDetail({ path: "/tmp/rollout.jsonl", turns: [turn("old")] });
    const next = { ...initial, turns: [turn("old"), turn("new")] };
    let attempts = 0;
    invokeMock.mockImplementation((command: string) => {
      if (command === "fetch_session_detail") return Promise.resolve(initial);
      if (command === "fetch_session_raw") return Promise.resolve(attempts === 2 ? "after refresh" : "before");
      if (command === "rescan_session") {
        if (++attempts === 1) return Promise.reject(new Error("disk unavailable"));
        return new Promise((resolve) => { complete = resolve; });
      }
      throw new Error(command);
    });
    const onScanComplete = vi.fn().mockResolvedValue(undefined);
    render(<SessionDetailModal session={session({})} onClose={vi.fn()} onScanComplete={onScanComplete} />);
    const oldTurn = await screen.findByRole("button", { name: /Turn old/, expanded: true });
    await userEvent.click(oldTurn);
    await userEvent.click(screen.getByRole("button", { name: "Raw JSONL" }));
    const refresh = screen.getByRole("button", { name: "Refresh this session" });
    await userEvent.click(refresh);
    expect(await screen.findByRole("alert")).toHaveTextContent("disk unavailable");
    expect(screen.getByText("before")).toBeInTheDocument();
    await userEvent.click(refresh);
    expect(refresh).toBeDisabled();
    expect(refresh).toHaveAttribute("aria-busy", "true");
    expect(refresh.querySelector(".animate-spin")).toBeInTheDocument();
    expect(screen.getByText("before")).toBeInTheDocument();
    const scroll = document.querySelector('[class*="overflow-y-auto"][class*="flex-1"]')!;
    scroll.scrollTop = 123;
    await act(async () => complete({ scan, session: session({}), detail: next }));
    expect(screen.getByText("after refresh")).toBeInTheDocument();
    expect(scroll.scrollTop).toBe(123);
    expect(refresh).toBeEnabled();
    expect(onScanComplete).toHaveBeenCalledWith(session({}), initial.path, scan);
    await userEvent.click(screen.getByRole("button", { name: "Timeline" }));
    expect(screen.getByRole("button", { name: /Turn old/, expanded: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Turn new/, expanded: true })).toBeInTheDocument();
  });

  it("discards a refresh response after switching sessions", async () => {
    await i18n.changeLanguage("en");
    let complete!: (value: unknown) => void;
    invokeMock.mockImplementation((command: string, args: { path: string }) => {
      if (command === "fetch_session_detail") return Promise.resolve(replayDetail({ path: args.path, threadName: args.path }));
      if (command === "rescan_session") return new Promise((resolve) => { complete = resolve; });
      throw new Error(command);
    });
    const { rerender } = render(<SessionDetailModal session={session({})} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh this session" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Refresh this session" }));
    rerender(<SessionDetailModal session={session({ path: "/tmp/new.jsonl" })} onClose={vi.fn()} />);
    await screen.findByRole("heading", { name: "/tmp/new.jsonl" });
    await act(async () => complete({ scan, session: session({}), detail: replayDetail({ threadName: "stale result" }) }));
    expect(screen.getByRole("heading", { name: "/tmp/new.jsonl" })).toBeInTheDocument();
    expect(screen.queryByText("stale result")).not.toBeInTheDocument();
  });

  it("refreshes only the agent currently shown and ignores responses after closing", async () => {
    await i18n.changeLanguage("en");
    let complete!: (value: unknown) => void;
    const agents = [replayAgent({}), replayAgent({ path: "/tmp/agent.jsonl", sessionId: "agent", parentSessionId: "root-id", depth: 1, nickname: "Worker" })];
    invokeMock.mockImplementation((command: string, args: { path: string }) => {
      if (command === "fetch_session_detail") return Promise.resolve(replayDetail({ path: args.path, agents }));
      if (command === "rescan_session") return new Promise((resolve) => { complete = resolve; });
      throw new Error(command);
    });
    const { unmount } = render(<SessionDetailModal session={session({ path: "/tmp/root.jsonl" })} onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /Worker/ }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("fetch_session_detail", { path: "/tmp/agent.jsonl" }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh this session" }));
    expect(invokeMock).toHaveBeenCalledWith("rescan_session", { path: "/tmp/agent.jsonl" });
    unmount();
    await act(async () => complete({ scan, session: session({ path: "/tmp/agent.jsonl" }), detail: replayDetail({}) }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("session detail credits", () => {
  beforeEach(async () => { invokeMock.mockReset(); await i18n.changeLanguage("en"); });

  it("does not request or display credits when the preference is off", async () => {
    invokeMock.mockResolvedValue(replayDetail({ path: "/tmp/root.jsonl" }));
    render(<SessionDetailModal session={session({ path: "/tmp/root.jsonl", threadId: "root-id" })} onClose={vi.fn()} />);
    await screen.findByText("Observed quota usage");
    expect(screen.queryByTestId("session-credits")).not.toBeInTheDocument();
    expect(invokeMock.mock.calls.every(([command]) => command === "fetch_session_detail")).toBe(true);
  });

  it("shows lifetime credits after quota with the same partial, cached and mock labels", async () => {
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "fetch_session_detail") return replayDetail({ path: "/tmp/root.jsonl" });
      if (command === "session_credits_identity") return "account";
      if (command === "fetch_session_credits") return { identity: "account", requestStatus: null, retryAt: null, rows: [{
        threadId: "root-id", dataStatus: "partial", balanceUsageCredits: "12.34", usageSource: "credits", dataAsOf: null, fetchedAt: "now", stale: true, isMock: true,
      }] };
    });
    render(<SessionDetailModal showSessionCredits session={session({ path: "/tmp/root.jsonl", threadId: "root-id" })} onClose={vi.fn()} />);
    const credits = await screen.findByTestId("session-credits");
    await waitFor(() => expect(credits).toHaveTextContent("12.34 credits"));
    expect(credits).toHaveTextContent("Partial data");
    expect(credits).toHaveTextContent("Cached data");
    expect(credits).toHaveTextContent("Simulated data");
    const summary = screen.getByRole("region", { name: "Session summary" });
    expect(summary).toContainElement(credits);
    const quota = within(summary).getByText("Observed quota usage");
    expect(quota.compareDocumentPosition(credits) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("queries the selected subagent instead of showing its parent's amount", async () => {
    const agents = [
      replayAgent({ path: "/tmp/root.jsonl", sessionId: "root-id" }),
      replayAgent({ path: "/tmp/child.jsonl", sessionId: "child-id", parentSessionId: "root-id", depth: 1, nickname: "Curie", threadName: "Child task" }),
    ];
    invokeMock.mockImplementation(async (command: string, args?: { path?: string; threads?: { threadId: string }[] }) => {
      if (command === "fetch_session_detail") return replayDetail({ path: args!.path, threadName: args!.path === "/tmp/child.jsonl" ? "Child task" : "Root task", agents });
      if (command === "session_credits_identity") return "account";
      if (command === "fetch_session_credits") return { identity: "account", requestStatus: null, retryAt: null, rows: args!.threads!.map(({ threadId }) => ({
        threadId, dataStatus: "available", balanceUsageCredits: threadId === "root-id" ? "12.34" : "2.50", usageSource: "credits", dataAsOf: null, fetchedAt: "now", stale: false, isMock: false,
      })) };
    });
    render(<SessionDetailModal showSessionCredits session={session({ path: "/tmp/root.jsonl", threadId: "root-id" })} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId("session-credits")).toHaveTextContent("12.34 credits"));
    const hierarchy = await screen.findByRole("region", { name: "1 subagent" });
    await userEvent.click(within(hierarchy).getByRole("button", { name: /Curie.*Child task/ }));
    await waitFor(() => expect(screen.getByTestId("session-credits")).toHaveTextContent("2.50 credits"));
    expect(screen.getByTestId("session-credits")).not.toHaveTextContent("12.34");
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_session_credits").at(-1)?.[1].threads).toEqual([{ threadId: "child-id", modifiedAtMs: 0 }]);
  });
});
