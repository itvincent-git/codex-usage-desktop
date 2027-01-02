import { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { getGithubStarStatus, starGithubRepo, type GithubStarStatus } from "@/lib/api";

const key = "github_star_reminder";
const thresholds = [3, 7, 14];
const initial = { activeDays: 0, lastActiveDate: "", dismissCount: 0, nextReminderAt: 0, neverRemind: false, starred: false };
type Reminder = typeof initial;
type Status = GithubStarStatus | "checking" | "starring" | "thanks";

function readReminder(): Reminder {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return initial;
  }
}

export function useGithubStar(dashboardReady: boolean, hasUpdate: boolean, settings: boolean) {
  const [reminder, setReminder] = useState(readReminder);
  const [status, setStatus] = useState<Status>("checking");
  const checked = useRef(false);
  const enabled = !reminder.neverRemind && !reminder.starred && reminder.dismissCount < thresholds.length;
  const due = enabled && dashboardReady && !hasUpdate &&
    reminder.activeDays >= thresholds[reminder.dismissCount] && Date.now() >= reminder.nextReminderAt;

  useEffect(() => {
    if (!dashboardReady || !enabled) return;
    function recordDay() {
      if (document.hidden || !document.hasFocus()) return;
      const today = dayjs().format("YYYY-MM-DD");
      setReminder((prev) => prev.lastActiveDate === today ? prev :
        { ...prev, lastActiveDate: today, activeDays: prev.activeDays + 1 });
    }
    recordDay();
    window.addEventListener("focus", recordDay);
    document.addEventListener("visibilitychange", recordDay);
    return () => {
      window.removeEventListener("focus", recordDay);
      document.removeEventListener("visibilitychange", recordDay);
    };
  }, [dashboardReady, enabled]);

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(reminder));
    } catch {
      // Keep the reminder state in memory when storage is unavailable.
    }
  }, [reminder]);

  useEffect(() => {
    if ((!due && !settings) || checked.current) return;
    checked.current = true;
    void getGithubStarStatus().then(setStatus).catch(() => setStatus("unavailable"));
  }, [due, settings]);

  useEffect(() => {
    if (status !== "starred" && status !== "thanks") return;
    setReminder((prev) => prev.starred ? prev : { ...prev, starred: true });
    if (status === "thanks") {
      const timer = window.setTimeout(() => setStatus("starred"), 2000);
      return () => window.clearTimeout(timer);
    }
  }, [status]);

  async function star() {
    if (status !== "unstarred") return;
    setStatus("starring");
    const result = await starGithubRepo().catch(() => "unavailable");
    setStatus(result === "starred" ? "thanks" : "unavailable");
  }

  function dismiss(neverRemind = false) {
    const nextReminderAt = dayjs().add(3, "day").valueOf();
    setReminder((prev) => ({ ...prev, activeDays: 0, dismissCount: prev.dismissCount + 1, nextReminderAt, neverRemind }));
  }

  return {
    status, star, dismiss,
    showReminder: dashboardReady && !hasUpdate && (status === "thanks" || (due && status !== "checking" && status !== "starred")),
  };
}
