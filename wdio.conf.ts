import { createTauriCapabilities } from "@wdio/tauri-service";
import { browser } from "@wdio/globals";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCreditsFixture } from "./e2e/fixtures/session-credits-server";
import { startAccountsFixture } from "./e2e/fixtures/codex-accounts";
import tauriConfig from "./src-tauri/tauri.conf.json";

const binaryName = process.platform === "win32" ? "codex-usage-desktop.exe" : "codex-usage-desktop";
const appBinaryPath = `./src-tauri/target/debug/${binaryName}`;
let archivedSessionsHome: string | undefined;
let creditsFixture: Awaited<ReturnType<typeof startCreditsFixture>> | undefined;
let accountsFixture: Awaited<ReturnType<typeof startAccountsFixture>> | undefined;
let updatesFixture: Server | undefined;

export const config: WebdriverIO.Config = {
  async onPrepare() {
    const buildArgs = ["test:e2e:build"];
    if (process.argv.some((arg) => arg.includes("release-notes.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-release-notes-e2e-"));
      process.env.CODEX_HOME = join(archivedSessionsHome, "codex");
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(archivedSessionsHome, "app-data");
      mkdirSync(process.env.CODEX_USAGE_TEST_DATA_DIR);
      const { renderGitHubRelease } = createRequire(import.meta.url)("./scripts/release-notes.cjs");
      const notes = [
        "### Features", "", "- **accounts** Quota reset times now show in your local time", "",
        "### Bug Fixes", "", "- **updater** Updates can be checked again after a failed request", "",
        "### Performance", "", "- **sessions** Large sessions open faster",
      ].join("\n");
      writeFileSync(join(process.env.CODEX_USAGE_TEST_DATA_DIR, "update-check.e2e.json"), JSON.stringify({
        app_version: tauriConfig.version,
        next_check_at_ms: Date.now() + 24 * 60 * 60 * 1000,
        result: {
          hasUpdate: true,
          currentVersion: tauriConfig.version,
          latestVersion: "999.0.0",
          latestTag: "app-v999.0.0",
          releaseName: "v999.0.0",
          releaseNotes: renderGitHubRelease(notes, "app-v999.0.0", `app-v${tauriConfig.version}`,
            "https://github.com/itvincent-git/codex-usage-desktop"),
          releaseUrl: "https://github.com/itvincent-git/codex-usage-desktop/releases/tag/app-v999.0.0",
        },
      }));
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.releasenotes" }));
    } else if (process.argv.some((arg) => arg.includes("model-providers.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-model-providers-e2e-"));
      process.env.CODEX_HOME = join(archivedSessionsHome, "codex");
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(archivedSessionsHome, "app-data");
      mkdirSync(process.env.CODEX_HOME);
      mkdirSync(process.env.CODEX_USAGE_TEST_DATA_DIR);
      const providers = ["azure", "openrouter", "openai", "anthropic", "gemini", "deepseek"];
      writeFileSync(join(process.env.CODEX_USAGE_TEST_DATA_DIR, "codex-pricing-cache.json"), JSON.stringify({
        version: 2,
        is_complete: true,
        last_successful_refresh_at: Math.floor(Date.now() / 1000),
        pricing: Object.fromEntries(providers.map((provider) => [`${provider}/test-model`, {
          litellm_provider: provider, mode: "chat", input_cost_per_token: 0.000001, output_cost_per_token: 0.000002,
        }])),
      }));
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.modelproviders" }));
    } else if (process.env.CODEX_USAGE_PERF_FIXTURE) {
      process.env.CODEX_HOME = join(process.env.CODEX_USAGE_PERF_FIXTURE, "codex");
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(process.env.CODEX_USAGE_PERF_FIXTURE, "app-data");
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.sessionperf" }));
    } else if (process.env.CODEX_USAGE_RECOVERY_E2E === "1") {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-usage-recovery-e2e-"));
      process.env.CODEX_HOME = join(archivedSessionsHome, "codex-not-found");
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(archivedSessionsHome, "app-data");
      // Exercise deferred recovery before the native app opens any database connections.
      mkdirSync(process.env.CODEX_USAGE_TEST_DATA_DIR);
      writeFileSync(join(process.env.CODEX_USAGE_TEST_DATA_DIR, "codex-usage-desktop.db"), "startup corrupt cache fixture");
      writeFileSync(join(process.env.CODEX_USAGE_TEST_DATA_DIR, "codex-usage-desktop.db-wal"), "startup wal fixture");
      writeFileSync(join(process.env.CODEX_USAGE_TEST_DATA_DIR, "codex-usage-desktop.rebuild-on-start"), "");
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.recovery" }));
    } else if (process.argv.some((arg) => arg.includes("codex-accounts.spec.ts") || arg.includes("codex-requirements.spec.ts") || arg.includes("codex-api-keys.spec.ts") || arg.includes("sidebar-quota-accounts.spec.ts") || arg.includes("sidebar-quota-activation.spec.ts") || arg.includes("sidebar-quota-local.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-accounts-e2e-"));
      accountsFixture = await startAccountsFixture(archivedSessionsHome);
      process.env.CODEX_HOME = accountsFixture.codexHome;
      if (process.argv.some((arg) => arg.includes("codex-requirements.spec.ts"))) {
        writeFileSync(join(accountsFixture.codexHome, "requirements.toml"), '[models.new_thread]\nmodel = "gpt-5.4"\nmodel_reasoning_effort = "high"\n');
      }
      process.env.CODEX_USAGE_TEST_DATA_DIR = accountsFixture.appData;
      process.env.CODEX_CLI_PATH = accountsFixture.cli;
      process.env.CODEX_USAGE_ACCOUNTS_TEST_URL = accountsFixture.url;
      process.env.CODEX_USAGE_ACCOUNTS_LOGIN_AUTH = accountsFixture.loginAuth;
      process.env.CODEX_USAGE_ACCOUNTS_PROCESS_FILE = join(archivedSessionsHome, "login-process.json");
      process.env.CODEX_USAGE_LOGIN_TIMEOUT_SECONDS = "5";
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.accounts" }));
    } else if (process.argv.some((arg) => arg.includes("screen-edge.spec.ts") || arg.includes("screen-edge-windows.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-screen-edge-e2e-"));
      process.env.CODEX_USAGE_SCREEN_EDGE_E2E = "1";
      process.env.CODEX_HOME = archivedSessionsHome;
      process.env.CODEX_USAGE_TEST_DATA_DIR = archivedSessionsHome;
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.screenedge" }));
    } else if (process.argv.some((arg) => arg.includes("session-file-links.spec.ts") || arg.includes("session-mermaid.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-session-links-"));
      process.env.CODEX_HOME = archivedSessionsHome;
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(archivedSessionsHome, "app-data");
      process.env.CODEX_USAGE_TEST_OPEN_FILE = join(archivedSessionsHome, "opened.txt");
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.sessionlinks" }));
    } else if (process.argv.some((arg) => arg.includes("session-credits.spec.ts"))) {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-session-credits-e2e-"));
      process.env.CODEX_HOME = archivedSessionsHome;
      process.env.CODEX_USAGE_TEST_DATA_DIR = join(archivedSessionsHome, "app-data");
      delete process.env.CODEX_USAGE_DEBUG_SESSION_CREDITS;
      creditsFixture = await startCreditsFixture(archivedSessionsHome);
      process.env.CODEX_USAGE_SESSION_CREDITS_URL = creditsFixture.url;
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.sessioncredits" }));
    } else if (process.env.CODEX_USAGE_REFRESH_E2E === "1") {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-usage-refresh-e2e-"));
      process.env.CODEX_HOME = archivedSessionsHome;
      buildArgs.push("--config", JSON.stringify({ identifier: `com.codexusage.desktop.e2e.refresh${Date.now()}` }));
    } else if (process.env.CODEX_USAGE_ARCHIVE_E2E === "1") {
      archivedSessionsHome = mkdtempSync(join(tmpdir(), "codex-usage-archive-e2e-"));
      process.env.CODEX_HOME = archivedSessionsHome;
      buildArgs.push("--config", JSON.stringify({ identifier: "com.codexusage.desktop.e2e.archives" }));
    }
    const started = Date.now();
    console.log("[e2e] Building the native test app...");
    // Invoke the Tauri CLI directly on Windows so cmd.exe cannot strip the JSON config's quotes.
    const result = process.platform === "win32"
      ? spawnSync(process.execPath, [
        createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js"),
        "build", "--debug", "--no-bundle", "--features", "e2e", "--config", "src-tauri/tauri.e2e.conf.json",
        ...buildArgs.slice(1),
      ], { stdio: "inherit" })
      : spawnSync("pnpm", buildArgs, { stdio: "inherit" });

    if (result.status !== 0) {
      await creditsFixture?.close();
      await accountsFixture?.close();
      if (archivedSessionsHome) rmSync(archivedSessionsHome, { recursive: true, force: true });
      throw result.error ?? new Error(`E2E build failed with status ${result.status}`);
    }
    console.log(`[e2e] Build completed in ${((Date.now() - started) / 1000).toFixed(1)}s`);

    let manifestChecks = 0;
    updatesFixture = createServer((request, response) => {
      if (request.url === "/checks") {
        response.end(String(manifestChecks));
        return;
      }
      manifestChecks++;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ version: tauriConfig.version }));
    });
    const listening = once(updatesFixture, "listening");
    updatesFixture.listen(0, "127.0.0.1");
    await listening;
    const { port } = updatesFixture.address() as AddressInfo;
    process.env.CODEX_USAGE_UPDATE_TEST_URL = `http://127.0.0.1:${port}/latest.json`;
  },
  async onComplete(exitCode) {
    updatesFixture?.close();
    await creditsFixture?.close();
    await accountsFixture?.close();
    if (accountsFixture && exitCode !== 0) console.error(`[e2e] Kept isolated account fixtures at ${archivedSessionsHome}`);
    else if (archivedSessionsHome) rmSync(archivedSessionsHome, { recursive: true, force: true });
  },
  runner: "local",
  async before() {
    await browser.switchToWindow("main");
  },
  tsConfigPath: "./tsconfig.e2e.json",
  specs: ["./e2e/**/*.spec.ts"],
  maxInstances: 1,
  capabilities: [createTauriCapabilities(appBinaryPath)],
  services: [
    [
      "@wdio/tauri-service",
      {
        appBinaryPath,
        driverProvider: "embedded",
        logLevel: "error",
      },
    ],
  ],
  framework: "mocha",
  reporters: [["spec", { onlyFailures: true, showPreface: false }]],
  logLevel: "error",
  waitforTimeout: 10_000,
  connectionRetryTimeout: 15_000,
  connectionRetryCount: 0,
  mochaOpts: {
    ui: "bdd",
    timeout: 60_000,
  },
};
