<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop 图标">
</p>

<h1 align="center">Codex Usage Desktop — OpenAI Codex 额度监控与用量追踪</h1>

<h3 align="center">随时掌握 Codex 剩余额度和重置时间</h3>

<p align="center">
  在 macOS 菜单栏、Windows 系统托盘或<strong>贴边浮窗（Screen Edge）</strong>中查看 5 小时和每周额度。
</p>

<p align="center">
  <strong>按模型、项目和会话查看 Codex 订阅额度消耗</strong>，也能追踪 Token 用量和预估成本。多个 Codex 账号也可以放在一起比较剩余额度，然后一键切换。
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="下载 Windows x64 版"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="下载 Mac 版（Apple 芯片）"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="下载 Mac 版（Intel）"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="最新发布版本"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="GitHub 发布附件累计下载次数"></a>
</p>

<p align="center"><strong>无需 API Key。</strong>会话日志留在你的设备上。</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">在 GitHub 上给项目点个 Star</a></strong>，支持项目继续维护。
</p>

<p align="center">
  <a href="#安装与快速开始">安装指南</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">讨论功能需求和建议</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## 查看 Codex 剩余额度和重置时间

菜单栏或托盘的右键面板与贴边浮窗共用显示设置，都能查看 **5 小时、每周或每月额度的剩余比例与重置时间**，以及今日 Token 用量和预估成本。也可以从面板打开主窗口或退出应用。实时额度使用本机已有的 Codex 登录状态。

**贴边浮窗（Screen Edge）** 在 macOS 和 Windows 上都可用。在 **设置 → 贴边浮窗** 中开启后，将鼠标移到屏幕边缘的指示条附近即可展开，移开后自动收起。

**macOS 菜单栏与 Windows 系统托盘** 都可以右键点击图标打开面板。在 Mac 上，额度摘要可直接显示在菜单栏，并可自定义显示内容和倒计时单位。在 Windows 上，鼠标悬停于托盘图标即可看到额度摘要。

![悬停在贴边浮窗上或右键点击 macOS 菜单栏图标，查看 Codex 剩余额度和重置时间](docs/screen-edge-menu-bar.webp)

*动画演示的是 macOS 界面，使用示例账号和用量数据。*

### 了解额度重置情况

在额度看板中，还可以查看以下信息。

- 最近一次官方 Token 重置公告
- 近期重置事件
- 最近 30 天的重置公告记录
- 会话日志中记录的每日剩余额度变化
- 可用的重置次数、到期时间和额度重置预测

![Codex Usage Desktop 看板显示 5 小时与每周剩余额度、最近一次重置、可用的重置次数和重置预测](docs/dashboard.jpg)

## 按模型、项目和会话查看 Codex 订阅额度消耗

每周额度降得比预期快？从模型、项目和会话三个角度，查看各自消耗了多少 **5 小时额度和每周额度**。消耗量以对应额度的百分比显示。

![英文动图放大模型总消耗、项目当天消耗和单个会话消耗，展示各自用掉的 5 小时与每周额度百分比](docs/quota-usage-demo.webp)

- 在 **模型（Model）** 页比较所选时段内各模型的总额度消耗和每百万 Token 的额度消耗。
- 在 **项目（Project）** 页点击一个项目并展开某一天，查看该项目当天消耗的额度，也可以继续打开当天的会话。
- 在 **会话（Sessions）** 页打开一条会话，在详情顶部查看这次任务用掉的额度，以及观察到的剩余额度变化。

额度消耗根据本地会话日志中的额度快照估算。模型归属使用仅包含单一模型的会话，多个会话并行时可能影响归属结果。动图使用示例用量数据。

## Codex Token 用量和预估成本

看板显示 Token 总量、输入、输出和缓存 Token、缓存命中率、预估成本和日均用量。你可以自定义日期范围，对比每日和每月趋势。

用量可以按以下维度查看。

- 项目
- 模型
- 日期
- 月份
- 会话

美元成本根据模型定价和 Token 数量估算。

### 对比不同项目的用量

- 并排对比各项目的每日 Token 用量与预估成本趋势
- 查看非缓存输入、缓存输入、输出及缓存命中率，通过条形图比较各项目的 Token 总量与预估成本
- 按项目名称、最近使用时间、Token 用量（总量、输入、缓存或输出）或预估成本升序／降序排列
- 通过名称和标识识别 Codex 项目，同时查看对应的目录路径
- 点击项目查看每天消耗了多少 5 小时和每周额度，也可以搜索按日期分组的会话并查看活动详情

![展示每日趋势、Token 构成与预估成本的项目用量分析仪表盘](docs/project-usage-detail.webp)

### 看懂每一段 Codex 会话

从汇总图表深入到具体会话，了解数字背后的活动。

按标题、项目和模型搜索会话，打开即可查看详情。

![展示 Token 用量、预估成本与额度消耗的会话列表](docs/session-detail-list.jpg)

根据本地日志实际记录的内容，会话视图可以展示：

- Token 用量与预估成本
- 对 5 小时和周额度的估算消耗
- 剩余额度变化

既能看懂 **Codex 做了什么**，也能了解**这些工作消耗了多少用量**。

![包含命令、工具活动与原始 JSONL 链接的会话详情时间线](docs/session-detail.jpg)

如需查看付费 credits 用量，可在设置中开启**显示会话 credits 扣除**（默认关闭）。会话（Sessions）页面、项目会话列表（Project session list）及会话详情会在估算费用之外显示**余额扣除 · 会话累计**。

该数值表示整个会话从 credits 余额中扣除的数量，不受当前所选日期范围限制，也不同于根据 Token 计算的美元估算费用。它可能包含赠送 credits 和余额调整；负数可能表示退款或调整。数据可能延迟或不完整，无法获取时显示 `—`，不代表零消耗；缓存值会带有标记，可点击**刷新会话 credits**请求更新。

## 对比和切换多个 Codex 账号

![英文动图演示并排对比多个 Codex 账号的剩余额度和重置时间，再一键切换账号](docs/account-switching-demo.gif)

使用多个 Codex 账号？在一个页面看清各账号还剩多少额度、何时重置，方便决定接下来用哪个账号。

- 集中保存多个账号，并排对比剩余额度、重置时间和订阅状态
- 在后台刷新各账号额度，省去逐个登录查询的步骤
- 一键切换到已保存的账号，省去每次重新登录的操作

切换后需重启相关 Codex 客户端以加载新账号。支持的版本和使用条件见[账号切换说明](docs/codex-accounts.md)。

*动图中的账号信息、订阅日期及用量均为示例数据。*

## 安装与快速开始

<a name="安装"></a>

### Windows 10/11 x64

[下载最新版 Windows 安装程序](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe)，打开后按提示安装。NSIS 安装器采用当前用户安装模式，不需要进行全系统安装。

> [!WARNING]
> Windows 安装器目前没有 Authenticode 签名，因此 Microsoft Defender SmartScreen 可能提示“无法识别的应用”。继续前请确认文件来自本仓库的 GitHub Release。

应用会优先使用 `%USERPROFILE%\.codex` 中的原生 Windows 会话。如果其中没有 JSONL 会话，则自动检查默认 WSL 发行版，并使用其 `$HOME/.codex` 数据和 Codex CLI。原生与 WSL 会话不会合并，以免重复统计。

### macOS

根据你的 Mac 选择对应版本：

| Mac                         | 下载                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Apple 芯片（M1、M2、M3、M4 及更新型号） | [下载最新版 ARM64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel                       | [下载最新版 x64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg)     |

打开 DMG，并将 **Codex Usage Desktop** 移入“应用程序”目录。你也可以查看[最新版本与更新说明](https://github.com/itvincent-git/codex-usage-desktop/releases/latest)。

> [!NOTE]
> 应用不会绕过 macOS Gatekeeper。如果首次启动被系统拦截，请打开 **系统设置 → 隐私与安全性** 并允许打开。

### Homebrew

将本仓库添加为 tap，然后安装：

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

后续升级：

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

每次发布会自动更新 Cask 的版本号、对应版本的下载地址，以及 Apple 芯片和 Intel 安装包的校验值。普通批量 `brew upgrade` 也会包含此应用。此前 Homebrew 安装记录为 `latest` 的版本会在升级时迁移到明确版本，无需重新安装。

### 通过终端安装

安装脚本会自动识别 Apple 芯片或 Intel，下载对应 DMG，并将应用复制到 `/Applications`：

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

脚本不会关闭或绕过 Gatekeeper。

### 快速开始

1. 正常使用 Codex CLI，确保 `~/.codex`（Windows 上为 `%USERPROFILE%\.codex`）下已有会话日志。
2. 打开 Codex Usage Desktop，应用会扫描本地日志并建立本地 SQLite 索引。
3. 在 **设置 → 贴边浮窗** 中开启屏幕边缘显示，也可以打开模型、项目、按日、按月或会话页面查看用量。

打开应用即可查看本地用量，无需部署分析服务器或配置数据库。查看实时账号额度需要本机 Codex CLI 已完成登录。如有需要，请先运行 `codex login`，然后刷新看板。

## 更多功能

### 日常桌面使用

- 原生 macOS 与 Windows 应用
- 登录系统时自动启动
- 自动检查更新
- 支持简体中文、繁體中文、English、日本語、한국어、Deutsch、Français 和 Español
- 支持识别 Windows WSL 中的 Codex 会话
- 浅色与深色主题

### 导出用量数据

可以将看板当前选定日期范围内的用量导出为 **Excel（`.xlsx`）** 或 **Markdown（`.md`）**，方便分享或进一步分析。

## 默认保护隐私

Codex 会话可能包含敏感的提示词、代码、命令和项目信息。Codex Usage Desktop 将这些数据留在你的电脑上。

- 会话日志**只在本地读取**，应用**不会上传会话日志**
- 无需 OpenAI 或 LiteLLM API Key
- 无需注册 Codex Usage Desktop 账号
- 聚合统计存储在本地 SQLite 数据库
- 项目**免费开源**

实时额度及其他网络请求的详情见[隐私与网络访问](#隐私与网络访问)。

## 隐私与网络访问

Codex 会话内容可能包含敏感信息，因此应用被设计为将日志留在你的设备上：

- `~/.codex` 下的会话日志只在本地读取，应用不会上传、分享或修改它们。
- 账号管理会在本机保存私有明文凭据。手动切换和凭据刷新可能更新所选 Codex 环境的认证文件，会话日志和 `config.toml` 保持不变。
- 无需在应用中输入或保存 OpenAI、LiteLLM API Key。
- 聚合后的用量数据存储在操作系统应用数据目录中的 SQLite 缓存里。
- 实时额度会使用本机已有的 Codex 登录状态直接向 ChatGPT 查询，应用不会随请求发送会话日志。
- 可选的会话 credits 查询需要 ChatGPT 登录，并使用本机已有的 Codex 身份认证将会话 ID 直接发送给 ChatGPT；结果按账户缓存在本地，不发送会话内容。
- 达到 Star 提醒条件或打开设置时，应用会通过本机 GitHub CLI（gh）查询是否已为本项目加星。只有点击「在 GitHub 上点 Star」才会使用 gh 当前的凭证加星。不会向 GitHub 发送会话数据。
- 网络还用于加载公共字体、模型定价、额度预测和更新检查；定价会缓存在本地，这些请求不包含会话日志或用量分析数据。

## 兼容性与当前边界

- 当前安装包支持 Apple 芯片和 Intel Mac，以及 Windows 10/11 x64；暂不提供 Linux 安装包。
- Windows 原生会话为空时只检查默认 WSL 发行版，不会合并多个发行版。
- 用量与成本根据本地 Codex 日志计算；成本数据是基于可用模型定价的估算值。
- 未知模型的预估成本默认为零。
- 会话明细取决于每份本地 Codex 日志中实际包含的信息。

## 高级选项

- `CODEX_HOME`：Codex home 目录；非空值具有最高优先级，并关闭 Windows/WSL 自动发现
- `CODEX_CLI_PATH`：显式指定 Codex CLI 可执行文件或包装器路径（按平台使用 `codex`、`codex.exe` 或 `codex.cmd`）
- `CODEX_USAGE_TIMEZONE`：按日统计使用的时区，默认系统时区，失败时回退 UTC

## 开发者说明

Codex Usage Desktop 使用 React 19、Vite、Tauri v2 和 Rust 原生 usage pipeline 构建。

安装 Node.js `^24.15.0 || >=26.0.0`、`pnpm`、Rust、[sccache](https://github.com/mozilla/sccache#installation)（macOS 使用 `brew install sccache`，或使用 `cargo install sccache --locked`）和 Tauri v2 系统依赖，然后通过真实桌面应用启动：

```bash
pnpm install
pnpm tauri dev
```

运行检查：

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

使用 `pnpm tauri build` 构建安装包。

Rust 构建通过 `.cargo/config.toml` 使用 sccache，并关闭增量编译。运行 `sccache --show-stats` 查看缓存命中情况。CI 使用 GitHub Actions 缓存后端，本地构建使用本地磁盘缓存。

## Star 历史

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="GitHub Star 数量变化图表" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
