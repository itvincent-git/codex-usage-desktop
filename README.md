<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop icon">
</p>

<h1 align="center">Codex Usage Desktop — OpenAI Codex Quota Monitor &amp; Usage Tracker</h1>

<h3 align="center">See your remaining Codex quota and when it resets</h3>

<p align="center">
  Check 5-hour and weekly limits from the macOS menu bar, Windows system tray, or <strong>Screen Edge</strong>.
</p>

<p align="center">
  <strong>See how much Codex subscription quota you used by model, project, and session.</strong>
  Track token usage and estimated costs, compare remaining quota across saved accounts, and switch accounts in one click.
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Download for Windows x64"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Download for Mac (Apple Silicon)"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Download for Mac (Intel)"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="Latest release"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="Total GitHub release downloads"></a>
</p>

<p align="center"><strong>No API key required.</strong> Your session logs stay on your device.</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">Star this project on GitHub</a></strong> to support its development.
</p>

<p align="center">
  <a href="#install-and-quick-start">Installation guide</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">Discuss feature ideas and feedback</a>
</p>

<p align="center">
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Check your Codex quota and reset times

The menu bar or system tray panel and Screen Edge share display settings. Both show the **remaining percentage and reset time for 5-hour, weekly, or monthly quotas**, as well as today’s token usage and estimated cost. You can open the main window or quit the app from either panel. Live quota checks use your existing local Codex login.

On macOS and Windows, enable **Screen Edge** in **Settings → Screen Edge**. Hover near the indicator at the edge of your screen to see the quota panel. It folds back when you move away.

Right-click the **macOS menu bar icon or Windows system tray icon** to open the panel. On macOS, you can display the quota summary directly in the menu bar and customize what it shows and which units the countdown uses. On Windows, hover over the system tray icon to see the quota summary.

![Hover over Screen Edge or right-click the macOS menu bar icon to check Codex quota and reset times](docs/screen-edge-menu-bar.webp)

*This animation shows the macOS interface with sample account and usage data.*

### Understand quota resets

The quota dashboard also shows the following.

- Latest official token-reset announcement
- Recent reset events
- 30-day reset announcement history
- Daily quota balance changes observed in session logs
- Available reset credits, expiration times, and quota-reset forecasts

![Codex Usage Desktop dashboard showing remaining 5-hour and weekly quota, the latest reset, available reset credits, and the reset forecast status](docs/dashboard.jpg)

## Track Codex subscription quota by model, project, and session

If your weekly quota drops faster than expected, check how much of your **5-hour and weekly quotas** each model, project, or session used. Usage is shown as a percentage of the corresponding quota.

![Demo zooming in on 5-hour and weekly quota percentages used by a model, a project on one day, and a single session](docs/quota-usage-demo.webp)

- In **Model**, compare total quota used over the selected period and quota used per million tokens.
- In **Project**, open a project and expand a day to see how much quota the project used that day. You can open the day’s sessions from there.
- In **Sessions**, open an entry to see how much quota that task used and the observed change in remaining quota at the top of its details.

Quota consumption is estimated from snapshots in local session logs. Model estimates use single-model sessions, and concurrent sessions can affect attribution. The demo uses sample data.

## Track Codex tokens and estimated costs

The dashboard shows total, input, output, and cached tokens, cache hit rate, estimated costs, and average daily usage. Choose a custom date range to compare daily and monthly trends.

Choose a view to break down your usage.

- Project
- Model
- Day
- Month
- Session

The USD cost estimate uses model pricing and token counts.

### Compare projects

- Compare daily token and estimated cost trends side by side for each project
- See non-cached input, cached input, output, and cache hit rate, with bars comparing token totals and estimated costs across projects
- Sort by project name, recent activity, token usage (total, input, cached, or output), or estimated cost, in ascending or descending order
- Recognize Codex projects by their names and badges while keeping directory paths visible
- Click a project to open detailed analytics and searchable sessions grouped by day. Check the 5-hour and weekly quota consumed on each day, then open a session to inspect its activity.

![Project usage dashboard with daily trends, token composition, and estimated costs](docs/project-usage-detail.webp)

### Understand individual Codex sessions

Go beyond aggregate charts and inspect the sessions behind the numbers.

Search sessions by title, project, and model, then open any session to inspect its activity.

![Session list with token usage, estimated costs, and quota consumption](docs/session-detail-list.jpg)

Session views can show the following when your local logs contain the data.

- Token usage and estimated cost
- Estimated 5-hour and weekly quota consumption
- Remaining quota changes

This makes it easier to understand both **what Codex did** and **how much usage that work consumed**.

![Session detail timeline with commands, tool activity, and raw JSONL links](docs/session-detail.jpg)

To see paid credits usage, enable **Show session credits debited** in Settings (off by default). The Sessions view, project session list, and session details then show **Balance debits · session total** alongside estimated cost.

These values report credits debited from the balance over the session's lifetime, rather than only the selected date range. They are separate from token-based estimated USD costs and may include promotional credits and balance adjustments; negative amounts can reflect refunds or adjustments. Data may be delayed or partial. Unavailable data appears as `—`, which does not mean zero; cached values are labeled, and **Refresh session credits** requests an update.

## Compare and switch Codex accounts

![English demo comparing remaining quota and reset times across saved Codex accounts, then switching accounts in one click](docs/account-switching-demo.gif)

Use more than one Codex account? See which accounts have quota left and when their limits reset, then choose the account for your next session.

- Save multiple accounts and compare their remaining quotas, reset times, and subscription status side by side
- Keep account quotas up to date with background refresh, without switching logins to check each one
- Switch to a saved account with one click, without signing in again each time

Restart the related Codex client after switching to load the new account. See [account switching details](docs/codex-accounts.md) for supported versions and requirements.

*Account identities, subscription dates, and usage values shown in the demo are illustrative.*

## Install and quick start

<a name="install"></a>

### Windows 10/11 x64

[Download the latest Windows setup executable](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe), open it, and follow the installer. The current-user NSIS installer does not require a system-wide installation.

> [!WARNING]
> The Windows installer is not Authenticode-signed yet, so Microsoft Defender SmartScreen may show an unrecognized-app warning. Verify that the file came from this repository's GitHub release before continuing.

The app first uses sessions under `%USERPROFILE%\.codex`. If that location has no JSONL sessions, it automatically checks the default WSL distribution and uses its `$HOME/.codex` data and Codex CLI. Native and WSL sessions are not combined, which prevents duplicate usage totals.

### macOS

Choose the build for your Mac:

| Mac                                       | Download                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple Silicon (M1, M2, M3, M4, and newer) | [Download the latest ARM64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel                                     | [Download the latest x64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg)     |

Open the DMG and move **Codex Usage Desktop** to Applications. You can also browse the [latest release and release notes](https://github.com/itvincent-git/codex-usage-desktop/releases/latest).

> [!NOTE]
> The app does not bypass macOS Gatekeeper. If macOS blocks the first launch, open **System Settings → Privacy & Security** and allow the app.

### Homebrew

Add this repository as a tap and install the cask:

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

To upgrade:

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Each release updates the cask's version, release-specific download URL, and checksums for Apple Silicon and Intel. Ordinary bulk `brew upgrade` also includes this cask. Existing Homebrew installations recorded as `latest` migrate to the numbered version on upgrade; no reinstall is needed.

### Install from Terminal

The installer detects Apple Silicon or Intel, downloads the matching DMG, and copies the app to `/Applications`:

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

The script does not disable or bypass Gatekeeper.

### Quick start

1. Use Codex CLI normally so session logs exist under `~/.codex` (or `%USERPROFILE%\.codex` on Windows).
2. Open Codex Usage Desktop. It scans the local logs and builds a local SQLite index.
3. Enable **Settings → Screen Edge**, or open the Model, Project, Daily, Monthly, or Sessions views to explore your usage.

There is no analytics server or database to configure. Live account limits require an authenticated local Codex CLI session. If needed, run `codex login`, then refresh the dashboard.

## More features

### Built for daily desktop use

- Native macOS and Windows app
- Launch at login
- Automatic update checks
- English, 简体中文, 繁體中文, 日本語, 한국어, Deutsch, Français, and Español
- Windows WSL Codex session detection
- Light and dark themes

### Export your usage data

Export usage for the selected dashboard date range as **Excel (`.xlsx`)** or **Markdown (`.md`)** to share or analyze elsewhere.

## Private by default

Your Codex sessions can contain sensitive prompts, code, commands, and project information.

Codex Usage Desktop keeps that data on your computer.

- The app **reads session logs locally** and **never uploads them**
- No OpenAI or LiteLLM API key is required
- No Codex Usage Desktop account is required
- Aggregated statistics are stored in a local SQLite database
- The project is **free and open source**

Your Codex data stays yours. See [Privacy and network access](#privacy-and-network-access) for details on live limits and other network requests.

## Privacy and network access

Your Codex session content is sensitive. The app is designed to keep it on your device:

- Session logs under `~/.codex` are read locally and are never uploaded, shared, or modified by the app.
- Account management stores private plaintext credentials locally. Manual switching and credential refresh can update the selected Codex environment's authentication file; session logs and `config.toml` remain unchanged.
- No OpenAI or LiteLLM API key needs to be entered into or stored by the app.
- Aggregated usage data is stored in a SQLite cache in the operating system's app data directory.
- Live limits are requested directly from ChatGPT using your existing local Codex authentication; the app does not send session logs with those requests.
- Optional session credits queries require a ChatGPT login and send session IDs directly to ChatGPT using your existing local Codex authentication. Results are cached locally per account; session content is not sent.
- When a star reminder is due or you open Settings, the app uses the local GitHub CLI (gh) to check whether you starred this repository. Only clicking “Star on GitHub” adds a star using your active gh credentials. No session data is sent to GitHub.
- Network access is also used for public font files, model pricing, quota forecasts, and update checks. Pricing is cached locally, and these requests do not include your session logs or usage analytics.

## Compatibility and current limits

- Release packages support macOS on Apple Silicon and Intel, plus Windows 10/11 x64. Linux packages are not currently provided.
- On Windows, only the default WSL distribution is considered when native sessions are empty; multiple distributions are not merged.
- Usage and cost values are calculated from local Codex logs; cost figures are estimates based on the available model pricing.
- Unknown models default to zero estimated cost.
- Session details depend on the information present in each local Codex log.

## Advanced options

- `CODEX_HOME`: Codex home directory. A non-empty value takes priority and disables Windows/WSL auto-discovery.
- `CODEX_CLI_PATH`: explicit Codex CLI executable or wrapper path (`codex`, `codex.exe`, or `codex.cmd` as appropriate)
- `CODEX_USAGE_TIMEZONE`: timezone used for daily buckets, default system timezone with UTC fallback

## Development

Codex Usage Desktop is built with React 19, Vite, Tauri v2, and a native Rust usage pipeline.

Install Node.js `^24.15.0 || >=26.0.0`, `pnpm`, Rust, [sccache](https://github.com/mozilla/sccache#installation) (`brew install sccache` on macOS or `cargo install sccache --locked`), and the Tauri v2 system dependencies, then start the real desktop app:

```bash
pnpm install
pnpm tauri dev
```

Run the checks:

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

Packaged builds use `pnpm tauri build`.

Rust builds use sccache through `.cargo/config.toml`, with incremental compilation disabled. Run `sccache --show-stats` to inspect cache hits. CI uses the GitHub Actions cache backend; local builds use the local disk cache.

## Star History

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
