<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop 圖示">
</p>

<h1 align="center">Codex Usage Desktop — OpenAI Codex 額度監控與用量追蹤</h1>

<h3 align="center">隨時掌握 Codex 剩餘額度與重設時間</h3>

<p align="center">
  從 macOS 選單列、Windows 系統匣或<strong>貼邊浮窗（Screen Edge）</strong>查看 5 小時和每週額度。
</p>

<p align="center">
  <strong>按模型、專案和工作階段查看 Codex 訂閱額度消耗</strong>，也能追蹤 Token 用量與預估成本。你也可以並排比較多個 Codex 帳號的剩餘額度，再一鍵切換。
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="下載 Windows x64 版"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="下載 Mac 版（Apple 晶片）"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="下載 Mac 版（Intel）"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="最新發行版本"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="GitHub 發行附件累計下載次數"></a>
</p>

<p align="center"><strong>無需 API 金鑰。</strong>工作階段日誌保留在你的裝置上。</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">在 GitHub 上為專案加星標（Star）</a></strong>，支持專案持續維護。
</p>

<p align="center">
  <a href="#安裝與快速開始">安裝指南</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">討論功能需求與建議</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## 查看 Codex 剩餘額度與重設時間

選單列或系統匣的右鍵面板與貼邊浮窗共用顯示設定。兩者都能查看 **5 小時、每週或每月額度的剩餘百分比與重設時間**，以及今日 Token 用量與預估成本。你也可以從面板開啟主視窗或結束應用程式。即時額度使用本機既有的 Codex 登入狀態。

**貼邊浮窗（Screen Edge）** 支援 macOS 和 Windows。在 **設定 → 貼邊浮窗** 開啟後，將滑鼠游標移到螢幕邊緣的指示條旁即可展開面板，移開游標就會自動收合。

在 **macOS 選單列與 Windows 系統匣**，對圖示按右鍵即可開啟面板。在 Mac 上，額度摘要可直接顯示在選單列，並可自訂顯示內容和倒數計時單位。在 Windows 上，將游標停在系統匣圖示上即可查看額度摘要。

![將游標移至貼邊浮窗或右鍵點選 macOS 選單列圖示，查看 Codex 剩餘額度與重設時間](docs/screen-edge-menu-bar.webp)

*動畫示範 macOS 介面，使用範例帳號及用量資料。*

### 了解額度重設情況

額度儀表板也提供以下資訊。

- 最新一則官方 Token 重設公告
- 近期重設事件
- 最近 30 天的重設公告記錄
- 工作階段日誌中記錄的每日剩餘額度變化
- 可用的重設次數、到期時間與額度重設預測

![Codex Usage Desktop 儀表板顯示 5 小時與每週剩餘額度、最近一次重設、可用重設次數及重設預測](docs/dashboard.jpg)

## 按模型、專案和工作階段查看 Codex 訂閱額度消耗

每週額度比預期用得更快？你可以查看各個模型、專案和工作階段分別消耗了多少 **5 小時額度與每週額度**。消耗量以各自對應的額度百分比呈現。

![英文動圖放大模型總消耗、專案單日消耗和單一工作階段消耗，顯示各自用掉的 5 小時與每週額度百分比](docs/quota-usage-demo.webp)

- 在 **模型（Model）** 頁面比較所選時段中各模型消耗的總額度，以及每百萬 Token 消耗的額度。
- 在 **專案（Project）** 頁面開啟專案並展開某一天，查看該專案當天消耗的額度，也可以繼續開啟當天的工作階段。
- 在 **工作階段（Sessions）** 頁面開啟一筆記錄，於明細頂端查看這次任務消耗的額度，以及觀測到的剩餘額度變化。

額度消耗根據本機工作階段日誌中的額度快照估算。模型用量歸屬以僅使用單一模型的工作階段為依據，同時執行多個工作階段可能影響結果。動圖使用範例用量資料。

## Codex Token 用量與預估成本

儀表板顯示 Token 總量、輸入、輸出與快取 Token、快取命中率、預估成本和日均用量。你可以自訂日期範圍，比較每日和每月趨勢。

你可以依下列項目查看用量。

- 專案
- 模型
- 日期
- 月份
- 工作階段

美元成本依模型定價與 Token 數量估算。

### 比較不同專案的用量

- 並排比較各專案的每日 Token 用量與預估成本趨勢
- 查看非快取輸入、快取輸入、輸出與快取命中率，透過長條圖比較各專案的 Token 總量與預估成本
- 依專案名稱、最近使用時間、Token 用量（總量、輸入、快取或輸出）或預估成本遞增或遞減排序
- 透過名稱和標記識別 Codex 專案，並查看對應的目錄路徑
- 開啟專案以查看每天消耗了多少 5 小時和每週額度，也可以搜尋按日期分組的工作階段並查看活動明細

![顯示每日趨勢、Token 組成與預估成本的專案用量分析儀表板](docs/project-usage-detail.webp)

### 了解個別 Codex 工作階段

從彙總圖表深入到個別工作階段，了解數字背後的活動。

可依標題、專案和模型搜尋工作階段，開啟即可查看明細。

![顯示 Token 用量、預估成本與額度消耗的工作階段清單](docs/session-detail-list.jpg)

依本機日誌實際記錄的內容，工作階段頁面可顯示以下資訊。

- Token 用量與預估成本
- 5 小時與每週額度的預估消耗量
- 剩餘額度變化

你可以了解 **Codex 做了什麼**，以及**這些工作消耗了多少用量**。

![包含指令、工具活動與原始 JSONL 連結的工作階段明細時間軸](docs/session-detail.jpg)

若要查看付費 credits 用量，可在設定中開啟**顯示工作階段 credits 扣除**（預設關閉）。工作階段（Sessions）頁面、專案工作階段清單及工作階段明細會在估算費用之外顯示**餘額扣除 · 工作階段累計**。

此數值表示整個工作階段從 credits 餘額中扣除的數量，不受目前所選日期範圍限制，也不同於根據 Token 計算的美元估算費用。它可能包含贈送 credits 和餘額調整；負數可能表示退款或調整。資料可能延遲或不完整，無法取得時顯示 `—`，不代表零消耗；快取值會帶有標記，可點選**重新整理工作階段 credits**請求更新。

## 比較與切換多個 Codex 帳號

![英文動圖示範並排比較多個 Codex 帳號的剩餘額度與重設時間，再一鍵切換帳號](docs/account-switching-demo.gif)

有多個 Codex 帳號？在同一頁查看各帳號還剩多少額度、何時重設，方便決定接下來要使用哪個帳號。

- 集中儲存多個帳號，並排比較剩餘額度、重設時間和訂閱狀態
- 在背景重新整理各帳號的額度，省去逐一登入查詢的步驟
- 一鍵切換至已儲存的帳號，省去每次重新登入的操作

切換後，請重新啟動相關的 Codex 用戶端以載入新帳號。支援的版本與使用條件請見[帳號切換說明](docs/codex-accounts.md)。

*動圖中的帳號資訊、訂閱日期及用量均為範例資料。*

## 安裝與快速開始

<a name="安裝"></a>

### Windows 10/11 x64

[下載最新版 Windows 安裝執行檔](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe)，開啟後依安裝程式指示操作。NSIS 安裝程式僅為目前使用者安裝，無需安裝到整個系統。

> [!WARNING]
> Windows 安裝程式尚未經過 Authenticode 簽章，因此 Microsoft Defender SmartScreen 可能顯示無法辨識的應用程式警告。繼續之前，請確認檔案來自本儲存庫的 GitHub Release。

應用程式會優先使用 `%USERPROFILE%\.codex` 下的工作階段。如果該位置沒有 JSONL 工作階段，會自動檢查預設 WSL 發行版，並使用其中的 `$HOME/.codex` 資料與 Codex CLI。Windows 原生與 WSL 工作階段不會合併，以避免重複計算用量。

### macOS

選擇適合你的 Mac 的版本：

| Mac | 下載 |
| --- | --- |
| Apple 晶片（M1、M2、M3、M4 及更新型號） | [下載最新版 ARM64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel | [下載最新版 x64 DMG](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg) |

開啟 DMG，並將 **Codex Usage Desktop** 移入「應用程式」資料夾。你也可以查看[最新版本與版本說明](https://github.com/itvincent-git/codex-usage-desktop/releases/latest)。

> [!NOTE]
> 應用程式不會繞過 macOS Gatekeeper。如果首次啟動被系統阻擋，請開啟 **系統設定 → 隱私權與安全性** 並允許開啟應用程式。

### Homebrew

將本倉庫新增為 tap，然後安裝：

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

後續升級：

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

每次發佈會自動更新 Cask 的版本號、對應版本的下載網址，以及 Apple 晶片和 Intel 安裝包的校驗值。一般批次 `brew upgrade` 也會包含此應用程式。先前 Homebrew 安裝記錄為 `latest` 的版本會在升級時遷移至明確版本，無需重新安裝。

### 透過終端機安裝

安裝腳本會自動辨識 Apple 晶片或 Intel，下載對應的 DMG，並將應用程式複製到 `/Applications`：

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

腳本不會停用或繞過 Gatekeeper。

### 快速開始

1. 正常使用 Codex CLI，確認 `~/.codex`（Windows 上是 `%USERPROFILE%\.codex`）下已有工作階段日誌。
2. 開啟 Codex Usage Desktop，應用程式會掃描本機日誌並建立本機 SQLite 索引。
3. 在 **設定 → 貼邊浮窗** 開啟螢幕邊緣顯示，也可以開啟模型、專案、按日、按月或工作階段頁面查看用量。

開啟應用程式即可查看本機用量，無需部署分析伺服器或設定資料庫。要查看即時帳號額度，請先登入本機的 Codex CLI。如有需要，請執行 `codex login`，再重新整理儀表板。

## 更多功能

### 日常桌面使用

- macOS 與 Windows 原生應用程式
- 登入系統時自動啟動
- 自動檢查更新
- 支援简体中文、繁體中文、English、日本語、한국어、Deutsch、Français 和 Español
- 支援辨識 Windows WSL 中的 Codex 工作階段
- 淺色與深色主題

### 匯出用量資料

你可以將儀表板目前選取日期範圍內的用量匯出為 **Excel（`.xlsx`）** 或 **Markdown（`.md`）**，方便分享或進一步分析。

## 預設保護隱私

Codex 工作階段可能包含敏感的提示、程式碼、指令與專案資訊。Codex Usage Desktop 將這些資料保留在你的電腦上。

- 工作階段日誌**只在本機讀取**，應用程式**不會上傳工作階段日誌**
- 無需 OpenAI 或 LiteLLM API 金鑰
- 無需註冊 Codex Usage Desktop 帳號
- 彙總統計資料儲存在本機 SQLite 資料庫
- 專案**免費且開放原始碼**

即時額度及其他網路請求的詳細說明，請參閱[隱私與網路存取](#隱私與網路存取)。

## 隱私與網路存取

Codex 工作階段內容可能包含敏感資訊，因此應用程式的設計將資料保留在你的裝置上：

- `~/.codex` 下的來源檔案只在本機讀取，應用程式不會上傳、分享或修改這些檔案。
- 帳號管理會在本機儲存私有明文憑證。手動切換帳號或更新憑證時，可能會更新所選 Codex 環境的驗證檔案。工作階段日誌與 `config.toml` 會維持原樣。
- 無需在應用程式中輸入或儲存 OpenAI、LiteLLM API 金鑰。
- 彙總後的用量資料儲存在作業系統應用程式資料目錄中的 SQLite 快取。
- 即時額度會使用本機既有的 Codex 驗證資訊直接向 ChatGPT 查詢，應用程式不會隨請求傳送工作階段日誌。
- 選用的工作階段 credits 查詢需要 ChatGPT 登入，並使用本機既有的 Codex 驗證資訊將工作階段 ID 直接傳送給 ChatGPT；結果依帳號快取於本機，不傳送工作階段內容。
- 達到 Star 提醒條件或開啟設定時，應用程式會透過本機 GitHub CLI（gh）查詢是否已為本專案加星。只有按下「在 GitHub 上給個 Star」才會使用 gh 目前的帳號加星。工作階段資料不會傳送至 GitHub。
- 網路存取也用於公開字型檔案、模型定價、額度預測和更新檢查。定價會快取在本機，這些請求不包含工作階段日誌或用量分析資料。

## 相容性與目前限制

- 發行安裝包支援 Apple 晶片與 Intel Mac，以及 Windows 10/11 x64；目前不提供 Linux 安裝包。
- Windows 原生工作階段為空時，只檢查預設 WSL 發行版，不會合併多個發行版。
- 用量與成本根據本機 Codex 日誌計算；成本是根據可用模型定價的估算值。
- 未知模型的預估成本預設為零。
- 工作階段明細取決於每份本機 Codex 日誌中實際包含的資訊。

## 進階選項

- `CODEX_HOME`：Codex 主目錄。非空值具有最高優先權，並停用 Windows/WSL 自動偵測。
- `CODEX_CLI_PATH`：明確指定 Codex CLI 執行檔或包裝程式路徑（依平台使用 `codex`、`codex.exe` 或 `codex.cmd`）
- `CODEX_USAGE_TIMEZONE`：每日統計使用的時區，預設為系統時區，無法取得時改用 UTC

## 開發者說明

Codex Usage Desktop 使用 React 19、Vite、Tauri v2 和 Rust 原生用量處理流程建置。

安裝 Node.js `^24.15.0 || >=26.0.0`、`pnpm`、Rust、[sccache](https://github.com/mozilla/sccache#installation)（macOS 使用 `brew install sccache`，或使用 `cargo install sccache --locked`）和 Tauri v2 系統相依套件，然後啟動實際的桌面應用程式：

```bash
pnpm install
pnpm tauri dev
```

執行檢查：

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

使用 `pnpm tauri build` 建置安裝包。

Rust 建置透過 `.cargo/config.toml` 使用 sccache，並停用增量編譯。執行 `sccache --show-stats` 查看快取命中情況。CI 使用 GitHub Actions 快取後端，本機建置使用本機磁碟快取。

## Star 歷史

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Star 歷史圖表" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
