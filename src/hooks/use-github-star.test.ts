// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getGithubStarStatus, starGithubRepo } from "@/lib/api";
import { useGithubStar } from "./use-github-star";

vi.mock("@/lib/api", () => ({ getGithubStarStatus: vi.fn(), starGithubRepo: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 1, 12));
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.mocked(getGithubStarStatus).mockResolvedValue("unstarred");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function visit(day: number) {
  await act(async () => {
    vi.setSystemTime(new Date(2027, 0, day, 12));
    window.dispatchEvent(new Event("focus"));
  });
}

it("counts each active day once and waits another 7 then 14 days after dismissal", async () => {
  const { result } = renderHook(() => useGithubStar(true, false, false));
  await visit(1);
  await visit(2);
  expect(getGithubStarStatus).not.toHaveBeenCalled();
  await visit(3);
  expect(result.current.showReminder).toBe(true);
  for (const [start, end] of [[3, 10], [10, 24], [24, 50]]) {
    act(() => result.current.dismiss());
    for (let day = start; day < end; day++) {
      await visit(day);
      expect(result.current.showReminder).toBe(false);
    }
    await visit(end);
    expect(result.current.showReminder).toBe(end !== 50);
  }
  expect(getGithubStarStatus).toHaveBeenCalledTimes(1);
});

it("prioritizes updates, persists opt-out and still allows starring in settings", async () => {
  localStorage.setItem("github_star_reminder", JSON.stringify({ activeDays: 3 }));
  const hook = renderHook((update) => useGithubStar(true, update, false), { initialProps: true });
  expect(getGithubStarStatus).not.toHaveBeenCalled();
  await act(async () => hook.rerender(false));
  expect(hook.result.current.showReminder).toBe(true);
  act(() => hook.result.current.dismiss(true));
  hook.unmount();
  const { result, rerender } = renderHook((settings) => useGithubStar(!settings, false, settings), { initialProps: false });
  await visit(30);
  expect(result.current.showReminder).toBe(false);
  expect(getGithubStarStatus).toHaveBeenCalledTimes(1);
  await act(async () => rerender(true));
  expect(result.current.status).toBe("unstarred");
  vi.mocked(starGithubRepo).mockRejectedValueOnce(new Error("timeout"));
  await act(() => result.current.star());
  expect(result.current.status).toBe("unavailable");
});

it.each(["starred", "unavailable"] as const)("handles %s without writing to GitHub", async (status) => {
  vi.mocked(getGithubStarStatus).mockResolvedValueOnce(status);
  localStorage.setItem("github_star_reminder", JSON.stringify({ activeDays: 3 }));
  const { result } = renderHook(() => useGithubStar(true, false, false));
  await visit(1);
  expect(result.current.showReminder).toBe(status === "unavailable");
  expect(result.current.status).toBe(status);
  expect(starGithubRepo).not.toHaveBeenCalled();
});

it("blocks early reminders during cooldown and saves a successful star across restarts", async () => {
  localStorage.setItem("github_star_reminder", JSON.stringify({
    activeDays: 7, dismissCount: 1, nextReminderAt: new Date(2027, 0, 4).valueOf(),
  }));
  const { result, unmount } = renderHook(() => useGithubStar(true, false, false));
  await visit(3);
  expect(getGithubStarStatus).not.toHaveBeenCalled();
  await visit(4);
  expect(result.current.showReminder).toBe(true);
  let complete!: () => void;
  vi.mocked(starGithubRepo).mockImplementationOnce(() => new Promise((resolve) => {
    complete = () => resolve("starred");
  }));
  act(() => { void result.current.star(); });
  expect(result.current.status).toBe("starring");
  await act(() => result.current.star());
  expect(starGithubRepo).toHaveBeenCalledTimes(1);
  await act(async () => complete());
  expect(result.current.status).toBe("thanks");
  act(() => { vi.advanceTimersByTime(2000); });
  expect(result.current.showReminder).toBe(false);
  unmount();
  renderHook(() => useGithubStar(true, false, false));
  await visit(30);
  expect(getGithubStarStatus).toHaveBeenCalledTimes(1);
  expect(starGithubRepo).toHaveBeenCalledTimes(1);
});
