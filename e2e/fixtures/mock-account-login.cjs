#!/usr/bin/env node
const { spawn } = require("node:child_process");
const { readFileSync, writeFileSync, existsSync, realpathSync } = require("node:fs");
const { join } = require("node:path");
if (process.argv.includes("exec")) {
  fetch(`${process.env.CODEX_USAGE_ACCOUNTS_TEST_URL}/control`, {
    method: "POST",
    body: JSON.stringify({ aliceUsedPercent: 1, holdAliceUsage: true }),
  }).then((response) => response.json()).then((requests) => {
    writeFileSync(`${process.env.CODEX_USAGE_ACCOUNTS_PROCESS_FILE}.activation`, JSON.stringify({ args: process.argv.slice(2), requests }));
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
  return;
}
if (process.argv.includes("--version")) {
  writeFileSync(`${process.env.CODEX_USAGE_ACCOUNTS_PROCESS_FILE}.version-called`, "");
  console.log("codex-cli 0.167.1");
  return;
}
const home = process.env.CODEX_HOME;
if (!home || realpathSync(process.cwd()) !== realpathSync(home) || existsSync(join(home, "auth.json")) || !process.argv.includes('cli_auth_credentials_store="file"')) process.exit(2);
if (process.argv.includes("--device-auth")) {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  writeFileSync(process.env.CODEX_USAGE_ACCOUNTS_PROCESS_FILE, JSON.stringify({ pid: process.pid, child: child.pid, home }));
  process.stdout.write("\x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n\x1b[94m1234-56789\x1b[0m\n");
  setInterval(() => {}, 1000);
} else if (existsSync(`${process.env.CODEX_USAGE_ACCOUNTS_PROCESS_FILE}.browser-pending`)) {
  process.stdout.write("https://auth.openai.com/authorize?state=fixture\n");
  setInterval(() => {}, 1000);
} else {
  writeFileSync(join(home, "auth.json"), readFileSync(process.env.CODEX_USAGE_ACCOUNTS_LOGIN_AUTH), { mode: 0o600 });
}
