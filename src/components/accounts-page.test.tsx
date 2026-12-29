// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountRestartReminder, AccountsPage as AccountCards } from "./accounts-page";
import { useCodexAccounts } from "@/hooks/use-codex-accounts";
import * as api from "@/lib/codex-accounts";
import type { CodexLimitsResponse } from "@/lib/api";
import i18n from "@/i18n";

const events = vi.hoisted(() => new Map<string, (event?: { payload: api.AccountList["localQuota"] }) => void>());
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async (name: string, fn: () => void) => { events.set(name, fn); return () => events.delete(name); }) }));
vi.mock("@/lib/codex-accounts");
vi.mock("@/lib/api", () => ({ openUrl: vi.fn() }));

function data(plan: string, remaining: number): CodexLimitsResponse {
  return { session: { usedPercent: 100 - remaining, remainingPercent: remaining, windowMinutes: 300, resetsAt: "2030-01-01T00:00:00Z" }, weekly: null, membershipLevel: plan, subscriptionActive: true, credits: { hasCredits: true, unlimited: false, balance: "17.5" }, updatedAt: new Date().toISOString(), source: "oauth" };
}
function account(id: string, plan: string, remaining: number): api.CodexAccount {
  const identity = { userId: `user-${id}`, workspaceId: "shared-workspace" };
  return { id, email: `${id}@example.test`, identity, current: id === "a", credentialVersion: 1, lastRefresh: null,
    status: { accountId: id, identity, credentialVersion: 1, data: data(plan, remaining), errors: {}, updatedAt: { limits: new Date().toISOString() }, needsLogin: false } };
}
let list: api.AccountList;
function AccountsPage({ currentLimits }: { currentLimits?: CodexLimitsResponse } = {}) {
  const accounts = useCodexAccounts();
  return <>
    <AccountCards {...accounts} currentLimits={currentLimits ?? accounts.list?.accounts.find((account) => account.current)?.status?.data ?? null} />
    {accounts.showRestartReminder ? <AccountRestartReminder onDismiss={accounts.dismissRestartReminder} /> : null}
  </>;
}

function commitStatus(status: api.AccountStatus) {
  const owner = list.accounts.find((account) => account.id === status.accountId);
  if (owner?.credentialVersion === status.credentialVersion) owner.status = status;
  return status;
}

beforeEach(async () => {
  vi.resetAllMocks(); events.clear(); await i18n.changeLanguage("en");
  localStorage.clear();
  // jsdom does not implement the native dialog API.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  list = { accounts: [account("a", "plus", 80), account("b", "pro", 25)], environment: "/isolated/codex", authContext: "context-a", currentIdentity: { userId: "user-a", workspaceId: "shared-workspace" }, currentChatgpt: { email: "a@example.test" }, switchError: null, recoveryConflict: false };
  vi.mocked(api.listCodexAccounts).mockImplementation(async () => structuredClone(list));
});
const card = (email: string) => screen.getByRole("heading", { name: email }).closest("article")!;

describe("saved Codex accounts", () => {
  it("uses the sidebar quota only for the signed-in account", async () => {
    render(<AccountsPage currentLimits={data("plus", 48)} />);
    await screen.findByRole("heading", { name: "a@example.test" });
    expect(within(card("a@example.test")).getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "48");
    expect(within(card("b@example.test")).getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "25");
  });

  it("applies only newer quota pushes from the current login without reloading accounts", async () => {
    list.localQuota = { enabled: true, scopeId: "login-a", revision: 0, session: null, weekly: null };
    const { result } = renderHook(() => useCodexAccounts());
    await waitFor(() => expect(result.current.list?.localQuota?.enabled).toBe(true));
    const push = events.get("codex-local-quota-updated")!;
    const quota = { ...list.localQuota, revision: 2, session: {
      window: data("plus", 48).session!, observedAt: "2026-12-01T00:00:00Z", membershipLevel: "plus",
    } };
    act(() => {
      push({ payload: quota });
      push({ payload: { ...quota, scopeId: "login-b", revision: 3 } });
      push({ payload: { ...quota, revision: 1 } });
    });
    expect(result.current.list?.localQuota).toEqual(quota);
    expect(api.listCodexAccounts).toHaveBeenCalledOnce();
    await act(() => result.current.reload());
    expect(result.current.list?.localQuota).toEqual(quota);
  });

  it("saves an API Key without switching or fetching ChatGPT quotas", async () => {
    vi.mocked(api.addCodexApiKey).mockImplementation(async (name, _key, baseUrl) => {
      list.accounts.push({ id: "api", email: name, identity: { userId: "opaque-key", workspaceId: baseUrl }, authMode: "apikey", baseUrl, current: false, credentialVersion: 1, lastRefresh: null, status: null });
      return "api";
    });
    render(<AccountsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add account" }));
    await userEvent.click(screen.getByRole("button", { name: "Add API Key" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add API Key" }));
    expect(dialog.getByRole("button", { name: "Save API Key" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Name"), "Gateway");
    await userEvent.type(dialog.getByLabelText("API Key"), "private-key");
    expect(dialog.getByLabelText("API Key")).toHaveAttribute("type", "password");
    await userEvent.type(dialog.getByLabelText("Base URL"), "https://gateway.example.test/v1");
    await userEvent.type(dialog.getByLabelText("Profile name"), "work");
    await userEvent.click(dialog.getByRole("button", { name: "Save API Key" }));
    const saved = within((await screen.findByRole("heading", { name: "Gateway" })).closest("article")!);
    expect(api.addCodexApiKey).toHaveBeenCalledExactlyOnceWith("Gateway", "private-key", "https://gateway.example.test/v1", "work");
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
    expect(api.fetchCodexAccountStatus).not.toHaveBeenCalled();
    expect(saved.queryByRole("meter")).not.toBeInTheDocument();
    expect(saved.queryByRole("button", { name: "Refresh" })).not.toBeInTheDocument();
    expect(saved.getByText(i18n.t("accounts.api_quota_hint"))).toBeVisible();
    vi.mocked(api.fetchCodexAccountStatus).mockImplementation(async (id) => list.accounts.find((account) => account.id === id)!.status!);
    await userEvent.click(screen.getByRole("button", { name: "Refresh all" }));
    expect(vi.mocked(api.fetchCodexAccountStatus).mock.calls.map(([id]) => id)).not.toContain("api");
  });

  it("shows the profile command if copying fails and keeps the default login", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Clipboard denied")).mockResolvedValue(undefined);
    list.accounts.push({ ...account("api", "", 0), authMode: "apikey", status: null });
    vi.mocked(api.prepareCodexApiProfile).mockResolvedValue("codex -p api-example");
    render(<AccountsPage />);
    const button = await screen.findByRole("button", { name: "Copy CLI command" });
    await user.click(button);
    expect(api.prepareCodexApiProfile).toHaveBeenCalledWith("api", "context-a");
    expect(await screen.findByText("codex -p api-example")).toBeVisible();
    expect(screen.getByText(i18n.t("accounts.api_manual_copy"))).toBeVisible();
    await user.click(button);
    expect(await screen.findByText(i18n.t("accounts.api_copied"))).toBeVisible();
    expect(writeText).toHaveBeenLastCalledWith("codex -p api-example");
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
    writeText.mockRestore();
  });

  it("only changes the default API login after confirming the endpoint and impact", async () => {
    list.accounts.push({ ...account("api", "", 0), authMode: "apikey", baseUrl: "https://gateway.example.test/v1", status: null });
    vi.mocked(api.switchCodexAccount).mockResolvedValue({ verified: true, restartRequired: true, authContext: "context-api" });
    render(<AccountsPage />);
    const button = await screen.findByRole("button", { name: "Set as default" });
    await userEvent.click(button);
    const dialog = within(screen.getByRole("alertdialog"));
    expect(dialog.getByText("api@example.test")).toBeVisible();
    expect(dialog.getByText("https://gateway.example.test/v1")).toBeVisible();
    expect(dialog.getByText(/other terminals/)).toBeVisible();
    expect(dialog.getByText(/\/resume/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
    await userEvent.click(button);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Set as default" }));
    expect(api.switchCodexAccount).toHaveBeenCalledExactlyOnceWith("api", "context-a");
    expect(api.prepareCodexApiProfile).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("offers API Key entry for the first account and clears secrets on close", async () => {
    list.accounts = []; list.currentIdentity = null;
    render(<AccountsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add API Key" }));
    await userEvent.type(within(screen.getByRole("dialog")).getByLabelText("API Key"), "private-key");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Add API Key" }));
    expect(within(screen.getByRole("dialog")).getByLabelText("API Key")).toHaveValue("");
  });

  it.each([false, true])("shows loading until the first account list resolves (empty: %s)", async (empty) => {
    let resolveList!: (value: api.AccountList) => void;
    vi.mocked(api.listCodexAccounts).mockReturnValue(new Promise((resolve) => { resolveList = resolve; }));
    if (empty) list.accounts = [];
    render(<AccountsPage />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeVisible();
    expect(screen.queryByText(i18n.t("accounts.empty"))).not.toBeInTheDocument();
    await act(async () => { resolveList(list); });
    expect(screen.queryByRole("status", { name: "Loading" })).not.toBeInTheDocument();
    if (empty) expect(screen.getByText(i18n.t("accounts.empty"))).toBeVisible();
    else expect(screen.getByRole("heading", { name: "a@example.test" })).toBeVisible();
  });

  it("replaces initial loading with an error when the list request fails", async () => {
    vi.mocked(api.listCodexAccounts).mockRejectedValue(new Error("accountNetworkError"));
    render(<AccountsPage />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeVisible();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByRole("status", { name: "Loading" })).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t("accounts.empty"))).not.toBeInTheDocument();
  });

  it("keeps cached accounts visible while reloading", async () => {
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    let resolveList!: (value: api.AccountList) => void;
    vi.mocked(api.listCodexAccounts).mockReturnValue(new Promise((resolve) => { resolveList = resolve; }));
    act(() => { events.get("codex-accounts-changed")!(); });
    expect(screen.getByRole("heading", { name: "a@example.test" })).toBeVisible();
    expect(screen.queryByRole("status", { name: "Loading" })).not.toBeInTheDocument();
    await act(async () => { resolveList(list); });
  });

  it.each(["en", "zh"])("groups ChatGPT login methods separately from API Key setup in %s", async (language) => {
    await i18n.changeLanguage(language);
    render(<AccountsPage />);
    await userEvent.click(await screen.findByRole("button", { name: i18n.t("accounts.add") }));
    const dialog = within(screen.getByRole("dialog"));
    const chatgpt = within(dialog.getByRole("region", { name: i18n.t("accounts.chatgpt_account") }));
    expect(chatgpt.getByRole("button", { name: i18n.t("accounts.browser_login") })).toBeVisible();
    const device = chatgpt.getByRole("button", { name: i18n.t("accounts.device_login") });
    expect(device).toBeVisible();
    expect(device.querySelector("svg")).toHaveClass("lucide-monitor-smartphone");
    expect(chatgpt.queryByRole("button", { name: i18n.t("accounts.api_add") })).not.toBeInTheDocument();
    const apiKey = within(dialog.getByRole("region", { name: "API Key" }));
    expect(apiKey.getByText(i18n.t("accounts.api_intro"))).toBeVisible();
    const addKey = apiKey.getByRole("button", { name: i18n.t("accounts.api_add") });
    expect(addKey.querySelector("svg")).toHaveClass("lucide-key-round");
    expect(apiKey.queryByRole("button", { name: i18n.t("accounts.device_login") })).not.toBeInTheDocument();
    await userEvent.click(addKey);
    expect(screen.getByRole("dialog", { name: i18n.t("accounts.api_add") })).toBeVisible();
    expect(api.startCodexAccountLogin).not.toHaveBeenCalled();
  });

  it("separates current-account import from the dismissible login dialog", async () => {
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    expect(screen.getByRole("button", { name: "Add current Codex account" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign in with browser" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add account" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add another account" }));
    expect(dialog.getByRole("button", { name: "Sign in with browser" })).toHaveClass("bg-primary");
    expect(dialog.getByRole("button", { name: "Use device code" })).not.toHaveClass("bg-primary");
    expect(dialog.queryByRole("button", { name: "Add current Codex account" })).not.toBeInTheDocument();
    expect(dialog.getByText(i18n.t("accounts.add_hint"))).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add account" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([false, true])("guides the first account with a current Codex sign-in: %s", async (signedIn) => {
    list.accounts = [];
    if (!signedIn) list.currentIdentity = null;
    const task: api.LoginTask = { id: "first-login", state: "running", authorizationUrl: "https://auth.openai.com/authorize", deviceCode: null, accountId: null, error: null };
    vi.mocked(api.startCodexAccountLogin).mockResolvedValue(task);
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue(task);
    render(<AccountsPage />);
    const empty = within(await screen.findByRole("region", { name: i18n.t(signedIn ? "accounts.empty" : "accounts.empty_first") }));
    expect(empty.getByText(i18n.t(signedIn ? "accounts.empty_import_hint" : "accounts.empty_login_hint"))).toBeVisible();
    expect(empty.getByText(i18n.t("accounts.add_hint"))).toBeVisible();
    expect(empty.queryByRole("button", { name: "Add current Codex account" }) !== null).toBe(signedIn);
    expect(screen.queryByRole("button", { name: "Add account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh all" })).not.toBeInTheDocument();
    expect(api.importCurrentCodexAccount).not.toHaveBeenCalled();
    expect(api.startCodexAccountLogin).not.toHaveBeenCalled();
    await userEvent.click(empty.getByRole("button", { name: signedIn ? "Add another account" : "Sign in with browser" }));
    const dialog = within(screen.getByRole("dialog", { name: signedIn ? "Add another account" : "Add your first Codex account" }));
    if (signedIn) {
      expect(api.startCodexAccountLogin).not.toHaveBeenCalled();
      expect(dialog.queryByRole("button", { name: "Add current Codex account" })).not.toBeInTheDocument();
      await userEvent.click(dialog.getByRole("button", { name: "Sign in with browser" }));
    }
    expect(api.startCodexAccountLogin).toHaveBeenCalledExactlyOnceWith(false, null);
    expect(dialog.getByText(i18n.t("accounts.login_close_hint"))).toBeVisible();
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
  });

  it("shows import progress, allows retry, and saves the first account without switching Codex", async () => {
    list.accounts = [];
    let rejectImport!: (error: Error) => void;
    vi.mocked(api.importCurrentCodexAccount).mockReturnValueOnce(new Promise((_, reject) => { rejectImport = reject; })).mockImplementationOnce(async () => {
      list.accounts = [account("a", "plus", 80)];
      return "a";
    });
    render(<AccountsPage />);
    const empty = await screen.findByRole("region", { name: i18n.t("accounts.empty") });
    await userEvent.click(within(empty).getByRole("button", { name: "Add current Codex account" }));
    expect(within(empty).getByRole("button", { name: "Adding account…" })).toBeDisabled();
    expect(within(empty).getByRole("button", { name: "Add another account" })).toBeDisabled();
    await act(async () => rejectImport(new Error("accountNetworkError")));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(empty).toBeVisible();
    await userEvent.click(within(empty).getByRole("button", { name: "Add current Codex account" }));
    expect(await screen.findByRole("heading", { name: "a@example.test" })).toBeVisible();
    expect(screen.queryByRole("region", { name: i18n.t("accounts.empty") })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("accounts.added"));
    expect(api.importCurrentCodexAccount).toHaveBeenCalledTimes(2);
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
    expect(api.startCodexAccountLogin).not.toHaveBeenCalled();
  });

  it.each([false, true])("starts login with device auth %s and preserves progress when reopening", async (device) => {
    const task: api.LoginTask = { id: "login", state: "running", authorizationUrl: "https://auth.openai.com/codex/device", deviceCode: device ? "1234-56789" : null, accountId: null, error: null };
    vi.mocked(api.startCodexAccountLogin).mockResolvedValue(task);
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue(task);
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    await userEvent.click(await screen.findByRole("button", { name: "Add account" }));
    await userEvent.click(screen.getByRole("button", { name: device ? "Use device code" : "Sign in with browser" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add another account" }));
    expect(api.startCodexAccountLogin).toHaveBeenCalledExactlyOnceWith(device, null);
    expect(dialog.getByRole("button", { name: "Open authorization" })).toBeVisible();
    expect(dialog.queryByRole("button", { name: "Sign in with browser" })).not.toBeInTheDocument();
    expect(dialog.getByText(i18n.t("accounts.login_close_hint"))).toBeVisible();
    if (device) expect(dialog.getByText("1234-56789")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: "Open authorization" })).not.toBeInTheDocument();
    expect(api.cancelCodexAccountLogin).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Continue sign-in" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Continue sign-in" }));
    expect(screen.getByRole("button", { name: "Open authorization" })).toBeVisible();
    expect(api.startCodexAccountLogin).toHaveBeenCalledOnce();
  });

  it("imports the current sign-in from the saved-account toolbar", async () => {
    vi.mocked(api.importCurrentCodexAccount).mockResolvedValue("imported");
    render(<AccountsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add current Codex account" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Account saved");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.importCurrentCodexAccount).toHaveBeenCalledOnce();
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
  });

  it("finishes authorization with a direct path to the saved accounts", async () => {
    const task: api.LoginTask = { id: "login", state: "running", authorizationUrl: null, deviceCode: null, accountId: null, error: null };
    vi.mocked(api.startCodexAccountLogin).mockResolvedValue(task);
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue({ ...task, state: "completed", accountId: "c" });
    render(<AccountsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Add account" }));
    await userEvent.click(screen.getByRole("button", { name: "Sign in with browser" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add another account" }));
    expect(await dialog.findByText("Login completed")).toBeVisible();
    expect(dialog.queryByRole("button", { name: "Sign in with browser" })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "View account quotas" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps re-login tied to the original account when retrying a failed authorization", async () => {
    list.accounts[1].status!.needsLogin = true;
    const task: api.LoginTask = { id: "relogin", state: "running", authorizationUrl: null, deviceCode: null, accountId: null, error: null };
    vi.mocked(api.startCodexAccountLogin).mockResolvedValue(task);
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue({ ...task, state: "failed", error: "accountLoginFailed" });
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    await userEvent.click(within(card("b@example.test")).getByRole("button", { name: "Sign in again" }));
    const dialog = within(screen.getByRole("dialog", { name: "Sign in again" }));
    expect(await dialog.findByText("Login failed")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Sign in with browser" }));
    expect(api.startCodexAccountLogin).toHaveBeenNthCalledWith(1, false, "b");
    expect(api.startCodexAccountLogin).toHaveBeenNthCalledWith(2, false, "b");
  });

  it.each(["a", "b"])("requires confirmation before removing account %s", async (id) => {
    vi.mocked(api.removeCodexAccount).mockImplementation(async (removedId) => { list.accounts = list.accounts.filter((a) => a.id !== removedId); });
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: `${id}@example.test` });
    const openRemoval = async () => {
      await userEvent.click(within(card(`${id}@example.test`)).getByRole("button", { name: "More" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
      return within(screen.getByRole("alertdialog", { name: "Remove" }));
    };
    const dialog = await openRemoval();
    expect(dialog.getByText(`${id}@example.test`)).toBeVisible();
    expect(dialog.getByText(id === "a" ? "Remove this saved account and its cache? Codex will remain signed in to this account." : "Remove this saved account and its cache?")).toBeVisible();
    expect(api.removeCodexAccount).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(card(`${id}@example.test`)).toBeVisible();
    expect(api.removeCodexAccount).not.toHaveBeenCalled();
    await openRemoval();
    fireEvent(screen.getByRole("alertdialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(api.removeCodexAccount).not.toHaveBeenCalled();
    const reopened = await openRemoval();
    await userEvent.click(reopened.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: `${id}@example.test` })).not.toBeInTheDocument());
    expect(api.removeCodexAccount).toHaveBeenCalledExactlyOnceWith(id);
  });

  it.each([null, "1234-56789"])("copies the authorization link and allows retrying with device code %s", async (deviceCode) => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Clipboard denied")).mockResolvedValue(undefined);
    list.loginTask = { id: "login", state: "running", authorizationUrl: "https://auth.openai.com/authorize?state=test&code_challenge=challenge", deviceCode, accountId: null, error: null };
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue(list.loginTask);
    render(<AccountsPage />);
    await user.click(await screen.findByRole("button", { name: "Add account" }));
    const copy = await screen.findByRole("button", { name: "Copy link" });
    expect(copy.previousElementSibling).toHaveTextContent("Open authorization");
    await user.click(copy);
    expect(screen.getByRole("alert")).toHaveTextContent("Failed to copy the authorization link");
    expect(screen.queryByRole("button", { name: "Link copied" })).not.toBeInTheDocument();
    await user.click(copy);
    expect(writeText).toHaveBeenLastCalledWith(list.loginTask.authorizationUrl);
    expect(screen.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    if (deviceCode) expect(screen.getByRole("button", { name: "Copy device code" })).toBeVisible();
    list.loginTask.state = "completed";
    await act(async () => events.get("codex-accounts-changed")!());
    expect(screen.queryByRole("button", { name: "Link copied" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open authorization" })).not.toBeInTheDocument();
  });

  it("allows retrying when copying an authorization code fails", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("Clipboard denied")).mockResolvedValue(undefined);
    list.loginTask = { id: "device-login", state: "running", authorizationUrl: "https://auth.openai.com/codex/device", deviceCode: "1234-56789", accountId: null, error: null };
    vi.mocked(api.getCodexAccountLogin).mockResolvedValue(list.loginTask);
    render(<AccountsPage />);
    await user.click(await screen.findByRole("button", { name: "Add account" }));
    await user.click(await screen.findByRole("button", { name: "Copy device code" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Copy failed");
    expect(screen.queryByRole("button", { name: "Copied" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy device code" }));
    expect(writeText).toHaveBeenLastCalledWith("1234-56789");
    expect(screen.getByRole("button", { name: "Copied" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows distinct users in the same workspace and refreshes without switching", async () => {
    let resolve!: (status: api.AccountStatus) => void;
    vi.mocked(api.fetchCodexAccountStatus).mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    expect(within(card("a@example.test")).getByText("plus")).toBeInTheDocument();
    expect(within(card("b@example.test")).getByText("pro")).toBeInTheDocument();
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Refresh" }));
    expect(within(card("b@example.test")).getByText(/Refreshing…/)).toBeInTheDocument();
    expect(within(card("a@example.test")).getByRole("button", { name: "Refresh" })).toBeEnabled();
    expect(api.switchCodexAccount).not.toHaveBeenCalled();
    await act(async () => resolve(commitStatus({ ...list.accounts[1].status!, data: data("pro", 60) })));
    expect(within(card("b@example.test")).getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "60");
    expect(within(card("a@example.test")).getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "80");
  });
  it("retains successful data and shows independent errors without inventing zero or inactive values", async () => {
    list.accounts[1].status = { ...list.accounts[1].status!, errors: { subscription: "accountNetworkError", limits: "accountRateLimited" } };
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const b = within(card("b@example.test"));
    expect(b.getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "25");
    expect(b.getByText("Subscription unconfirmed")).toBeInTheDocument();
    expect(b.getByText("17.5")).toBeInTheDocument();
    fireEvent.click(b.getByText(/Data details/));
    expect(b.getByText(/Stale data/)).toBeInTheDocument();
    expect(b.getByText(/Rate limited/)).toBeInTheDocument();
    expect(b.getByText(/Subscription: Could not update/)).toBeInTheDocument();
  });
  it("shows the applicable monthly window for a free account", async () => {
    list.accounts[1].status!.data = data("free", 40);
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const b = within(card("b@example.test"));
    expect(b.getByText("Monthly quota")).toBeInTheDocument();
    expect(b.getByRole("meter", { name: "Monthly quota" })).toHaveAttribute("aria-valuenow", "40");
    expect(b.queryByRole("meter", { name: "5-hour quota" })).not.toBeInTheDocument();
  });
  it("switches with the expected context and displays the restart requirement", async () => {
    vi.mocked(api.switchCodexAccount).mockResolvedValue({ verified: true, restartRequired: true, authContext: "context-b" });
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Codex sign-in configuration updated" }));
    expect(dialog.getByText("Restart the Codex client (desktop app or IDE) to load the new account.")).toBeVisible();
    expect(dialog.getByText(/exit the current session and restart in non-daemon mode/)).toBeVisible();
    expect(dialog.getByText("codex --no-daemon")).toBeVisible();
    expect(dialog.getByText(/stop the Codex background server/)).toBeVisible();
    expect(dialog.getByText("codex app-server daemon stop")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Got it" })).toHaveFocus();
    expect(api.switchCodexAccount).toHaveBeenCalledWith("b", "context-a");
    await userEvent.click(dialog.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(i18n.t("accounts.switch_notice"));
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" }));
    await screen.findByRole("dialog", { name: "Codex sign-in configuration updated" });
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("remembers the choice to hide restart reminders after remounting", async () => {
    vi.mocked(api.switchCodexAccount).mockResolvedValue({ verified: true, restartRequired: true, authContext: "context-b" });
    const view = render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Codex sign-in configuration updated" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Don't remind me again" }));
    await userEvent.click(dialog.getByRole("button", { name: "Got it" }));
    view.unmount();
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" }));
    await screen.findByText(i18n.t("accounts.switch_notice"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.switchCodexAccount).toHaveBeenCalledTimes(2);
  });
  it.each(["failed", "unverified", "no restart"])("does not show a restart reminder when switching is %s", async (result) => {
    if (result === "failed") vi.mocked(api.switchCodexAccount).mockRejectedValue(new Error("accountAuthChanged"));
    else vi.mocked(api.switchCodexAccount).mockResolvedValue({ verified: result !== "unverified", restartRequired: result !== "no restart", authContext: "context-b" });
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" }));
    await waitFor(() => expect(within(card("b@example.test")).getByRole("button", { name: "Switch Codex sign-in" })).toBeEnabled());
    expect(api.switchCodexAccount).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    if (result !== "no restart") expect(screen.queryByText(i18n.t("accounts.switch_notice"))).not.toBeInTheDocument();
  });
  it("does not resurrect a removed account from an in-flight query", async () => {
    let resolve!: (status: api.AccountStatus) => void;
    vi.mocked(api.fetchCodexAccountStatus).mockReturnValue(new Promise((done) => { resolve = done; }));
    vi.mocked(api.removeCodexAccount).mockImplementation(async () => { list.accounts = list.accounts.filter((a) => a.id !== "b"); });
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const previous = list.accounts[1].status!;
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Refresh" }));
    await userEvent.click(within(card("b@example.test")).getByRole("button", { name: "More" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "b@example.test" })).not.toBeInTheDocument());
    await act(async () => resolve(previous));
    expect(screen.queryByRole("heading", { name: "b@example.test" })).not.toBeInTheDocument();
  });
  it("ignores a response from an older credential generation after re-login", async () => {
    let resolve!: (status: api.AccountStatus) => void;
    vi.mocked(api.fetchCodexAccountStatus).mockReturnValue(new Promise((done) => { resolve = done; }));
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const previous = list.accounts[1].status!;
    fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Refresh" }));
    list.accounts[1] = { ...list.accounts[1], credentialVersion: 2, status: { ...previous, credentialVersion: 2, data: data("new-plan", 70) } };
    await act(async () => events.get("codex-accounts-changed")!());
    await screen.findByText("new-plan");
    await act(async () => resolve(previous));
    expect(screen.getByText("new-plan")).toBeInTheDocument();
  });

  it.each([false, true])("refreshes cached status after re-login while an old query is pending: %s", async (pending) => {
    let resolveOld!: (status: api.AccountStatus) => void;
    let resolveNew!: (status: api.AccountStatus) => void;
    const fetch = vi.mocked(api.fetchCodexAccountStatus);
    if (pending) fetch.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }));
    fetch.mockReturnValueOnce(new Promise((resolve) => { resolveNew = resolve; }));
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const previous = structuredClone(list.accounts[1].status!);
    if (pending) fireEvent.click(within(card("b@example.test")).getByRole("button", { name: "Refresh" }));
    list.accounts[1] = { ...list.accounts[1], credentialVersion: 2 };
    await act(async () => events.get("codex-accounts-changed")!());
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(pending ? 2 : 1));
    expect(fetch).toHaveBeenLastCalledWith("b", true);
    const b = within(card("b@example.test"));
    expect(b.getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "25");
    expect(b.getByRole("meter", { name: "5-hour quota" }).closest("section")).toHaveClass("account-quota-stale");
    if (pending) {
      await act(async () => resolveOld({ ...previous, needsLogin: true, errors: { credentials: "accountLoginRequired" } }));
      expect(b.queryByRole("button", { name: "Sign in again" })).not.toBeInTheDocument();
      expect(b.getByRole("button", { name: "Refresh" })).toBeDisabled();
    }
    await act(async () => resolveNew(commitStatus({ ...previous, credentialVersion: 2, data: data("new-plan", 70) })));
    expect(b.getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "70");
    expect(b.getByRole("meter", { name: "5-hour quota" }).closest("section")).not.toHaveClass("account-quota-stale");
    expect(b.getByRole("button", { name: "Refresh" })).toBeEnabled();
  });
});

describe("account card presentation", () => {
  it.each([
    [null, "Reset unavailable"],
    ["invalid", "Reset unavailable"],
    ["2000-01-01T00:00:00Z", "Resetting soon"],
  ])("shows the appropriate message for reset time %s", async (resetsAt, message) => {
    list.accounts[0].status!.data!.session!.resetsAt = resetsAt;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    const quota = within(card("a@example.test")).getByRole("region", { name: "5-hour quota" });
    expect(within(quota).getByText(message)).toBeVisible();
    expect(quota.querySelector("time")).toBeNull();
  });

  it.each(["matching", "different", "missing"])("shows %s update times without hiding older or missing data", async (state) => {
    const status = list.accounts[0].status!;
    status.updatedAt = { limits: "2030-01-01T00:00:00.100Z", subscription: "2030-01-01T00:00:00.200Z", resetCredits: "2030-01-01T00:00:00.300Z" };
    if (state === "different") {
      status.updatedAt.subscription = "2029-12-31T23:00:00Z";
      status.errors.subscription = "accountNetworkError";
    }
    if (state === "missing") delete status.updatedAt.subscription;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    const a = within(card("a@example.test"));
    fireEvent.click(a.getByText(/Data details/));
    if (state === "matching") {
      expect(a.getByText(`Data updated · ${new Date(status.updatedAt.limits).toLocaleString("en")}`)).toBeVisible();
      expect(a.queryByText(/Quota and balance updated/)).not.toBeInTheDocument();
      expect(a.queryByText(/Subscription info updated/)).not.toBeInTheDocument();
      expect(a.queryByText(/Reset credits updated/)).not.toBeInTheDocument();
    } else {
      expect(a.queryByText(/^Data updated/)).not.toBeInTheDocument();
      expect(a.getByText(/^Quota and balance updated/)).toBeVisible();
      expect(a.getByText(/^Reset credits updated/)).toBeVisible();
      if (state === "different") expect(a.getByText(`Subscription info updated · ${new Date(status.updatedAt.subscription).toLocaleString("en")}`)).toBeVisible();
      else expect(a.queryByText(/Subscription info updated/)).not.toBeInTheDocument();
    }
  });

  it.each([
    [{ hasCredits: false, unlimited: false, balance: "0" }, "0"],
    [{ hasCredits: true, unlimited: false, balance: "1250.500001" }, "1250.500001"],
    [{ hasCredits: true, unlimited: true, balance: null }, "Unlimited"],
    [{ hasCredits: true, unlimited: false, balance: null }, "Unknown"],
  ])("displays credits balance %j without assuming a currency", async (credits, expected) => {
    list.accounts[0].status!.data!.credits = credits;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    const balance = within(card("a@example.test")).getByText("Credits balance").nextElementSibling;
    expect(balance?.textContent).toBe(expected);
  });

  it("shows workspace names and personal workspace labels without exposing workspace IDs", async () => {
    list.accounts[1].status!.data!.workspaceName = "Example workspace";
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    expect(within(card("a@example.test")).getByText("Personal workspace")).toBeInTheDocument();
    expect(within(card("b@example.test")).getByText("Example workspace")).toBeInTheDocument();
    expect(screen.queryByText("shared-workspace")).not.toBeInTheDocument();
    expect(screen.queryByText(/Credentials are stored locally/)).not.toBeInTheDocument();
    expect(document.querySelector(".accounts-environment")).toBeNull();
  });
  it.each([
    ["team", "Standard seat"],
    ["self_serve_business_prolite", "Premium seat"],
    ["self_serve_business_usage_based", "Codex seat"],
  ])("shows the seat level for %s", async (plan, seat) => {
    list.accounts[1].status!.data!.membershipLevel = plan;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    expect(within(card("b@example.test")).getByText(`Team · ${seat}`)).toBeInTheDocument();
    expect(within(card("b@example.test")).getByText("Workspace unavailable")).toBeInTheDocument();
  });
  it("uses remaining quota and the existing 30 percent warning boundary", async () => {
    list.accounts[0].status!.data = data("plus", 30);
    list.accounts[1].status!.data = data("pro", 29.9);
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const a = within(card("a@example.test"));
    const b = within(card("b@example.test"));
    expect(a.queryByText(/Low remaining quota/)).not.toBeInTheDocument();
    expect(b.getByText(/Low remaining quota/)).toBeInTheDocument();
    expect(b.getByRole("meter", { name: "5-hour quota" }).firstElementChild).toHaveStyle({ width: "30%" });
    expect(a.getByRole("button", { name: "Configured account" })).toBeDisabled();
  });
  it("keeps unknown quotas and balances distinct from zero", async () => {
    list.accounts[1].status!.data = null;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const b = within(card("b@example.test"));
    expect(b.getByRole("meter", { name: "5-hour quota" })).not.toHaveAttribute("aria-valuenow");
    expect(b.getByText("Credits balance").nextElementSibling).toHaveTextContent("Unknown");
    expect(b.queryByText("Inactive")).not.toBeInTheDocument();
  });
  it("marks only failed parts as cached and keeps renewal cancellation separate from subscription status", async () => {
    const status = list.accounts[1].status!;
    status.errors = { resetCredits: "accountNetworkError" };
    status.data!.subscriptionWillRenew = false;
    status.data!.resetCreditsAvailableCount = 2;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const b = within(card("b@example.test"));
    expect(b.getByText("Active")).toBeInTheDocument();
    expect(b.getByText(/Does not renew/)).toBeInTheDocument();
    expect(b.getByText("Last reset credits")).toBeInTheDocument();
    expect(b.getByText("Credits balance")).toBeInTheDocument();
    expect(b.getByRole("meter", { name: "5-hour quota" }).closest("section")).toHaveClass("account-quota-low");
    expect(b.getByRole("status")).toHaveTextContent("Reset credits");
  });
  it("uses the oldest part timestamp and exposes relogin while keeping cached data", async () => {
    const status = list.accounts[1].status!;
    status.updatedAt.subscription = new Date(Date.now() - 3 * 3600_000).toISOString();
    status.needsLogin = true;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "b@example.test" });
    const b = within(card("b@example.test"));
    expect(b.getByText(/3 hours ago · Data details/)).toBeInTheDocument();
    expect(b.getByText("Subscription unconfirmed")).toBeInTheDocument();
    expect(b.getByRole("meter", { name: "5-hour quota" })).toHaveAttribute("aria-valuenow", "25");
    expect(b.getByRole("meter", { name: "5-hour quota" }).closest("section")).toHaveClass("account-quota-stale");
    expect(b.queryByRole("button", { name: "Switch Codex sign-in" })).not.toBeInTheDocument();
    vi.mocked(api.startCodexAccountLogin).mockResolvedValue({ id: "login", state: "completed", authorizationUrl: null, deviceCode: null, accountId: "b", error: null });
    await userEvent.click(b.getByRole("button", { name: "Sign in again" }));
    expect(api.startCodexAccountLogin).toHaveBeenCalledWith(false, "b");
  });
  it("expands reset credit expiries from the available count", async () => {
    list.accounts[0].status!.data!.resetCreditsAvailableCount = 2;
    list.accounts[0].status!.data!.resetCredits = [{ id: "one", expiresAt: "2030-01-01T00:00:00Z" }];
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    const a = within(card("a@example.test"));
    const expiry = a.getByText(/Reset credit expires/);
    expect(expiry).not.toBeVisible();
    fireEvent.click(a.getByLabelText("Reset credits · 2 available"));
    expect(expiry).toBeVisible();
    expect(a.getByText("Expiration details were not returned for 1 more credits")).toBeVisible();
    fireEvent.click(a.getByLabelText("Reset credits · 2 available"));
    expect(expiry).not.toBeVisible();
  });
  it.each([0, null])("shows an explicit reset details state for count %s", async (count) => {
    list.accounts[0].status!.data!.resetCreditsAvailableCount = count;
    render(<AccountsPage />);
    await screen.findByRole("heading", { name: "a@example.test" });
    const a = within(card("a@example.test"));
    const text = count === 0 ? "No reset credits available" : "Expiration details are temporarily unavailable";
    expect(a.getByText(text)).not.toBeVisible();
    fireEvent.click(a.getByLabelText(`Reset credits · ${count === 0 ? "0 available" : "Unknown"}`));
    expect(a.getByText(text)).toBeVisible();
  });
});
