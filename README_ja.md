<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop のアイコン">
</p>

<h1 align="center">Codex Usage Desktop — OpenAI Codex の利用枠モニターと使用量トラッカー</h1>

<h3 align="center">Codex の残りの利用枠とリセット時刻がひと目でわかる</h3>

<p align="center">
  macOS のメニューバー、Windows のシステムトレイ、または<strong>画面端のフロート表示（Screen Edge）</strong>で、5 時間枠と週間枠を確認できます。
</p>

<p align="center">
  <strong>モデル・プロジェクト・セッションごとに Codex のサブスクリプション利用枠の消費量を確認</strong>でき、トークン使用量と推定コストも追跡できます。複数の Codex アカウントの残りの利用枠を並べて比較し、ワンクリックで切り替えられます。
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Windows x64 版をダウンロード"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Mac 版（Apple Silicon）をダウンロード"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Mac 版（Intel）をダウンロード"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="最新リリース"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="GitHub リリースの累計ダウンロード数"></a>
</p>

<p align="center"><strong>API キーは不要です。</strong>セッションログはお使いの端末に保存されます。</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">GitHub で Star を付けて</a></strong>、開発を応援してください。
</p>

<p align="center">
  <a href="#インストールとクイックスタート">インストールガイド</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">機能の要望や改善案を話し合う</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Codex の残りの利用枠とリセット時刻を確認

メニューバーやシステムトレイの右クリックパネルと、画面端のフロート表示は、表示設定を共有します。どちらでも、**5 時間枠・週間枠・月間枠の残りの割合とリセット時刻**、本日のトークン使用量と推定コストを確認できます。パネルからメインウィンドウを開いたり、アプリを終了したりすることもできます。リアルタイムの利用枠を取得する際は、端末の既存の Codex ログイン情報を使用します。

**画面端のフロート表示（Screen Edge）** は macOS と Windows で利用できます。**設定 → 画面端のフロート表示** で有効にし、画面端のインジケーターにポインターを近づけるとパネルが開きます。ポインターを離すと自動で閉じます。

**macOS のメニューバーと Windows のシステムトレイ**では、アイコンを右クリックするとパネルが開きます。Mac では、利用枠の概要をメニューバーに直接表示し、表示項目やカウントダウンの単位を変更できます。Windows では、トレイアイコンにポインターを合わせると概要が表示されます。

![画面端にポインターを合わせるか、macOS のメニューバーのアイコンを右クリックして Codex の残りの利用枠とリセット時刻を確認](docs/screen-edge-menu-bar.webp)

*アニメーションでは macOS の画面とサンプルのアカウント・使用量データを使用しています。*

### 利用枠のリセット状況を把握

ダッシュボードでは、次の情報も確認できます。

- 最新の公式トークンリセット告知
- 最近のリセットイベント
- 過去 30 日間のリセット告知履歴
- セッションログに記録された、日ごとの残りの利用枠の変化
- 利用可能なリセット回数と有効期限、利用枠のリセット予測

![Codex Usage Desktop のダッシュボードに表示された 5 時間枠と週間枠の残量、前回のリセット、利用可能なリセット回数、リセット予測](docs/dashboard.jpg)

## モデル・プロジェクト・セッションごとに Codex のサブスクリプション利用枠の消費量を確認

週間枠が予想より早く減っていませんか？どのモデル・プロジェクト・セッションが **5 時間枠と週間枠** をどれだけ消費したかを、それぞれの枠に占める割合で確認できます。

![モデルの合計、プロジェクトの 1 日分、個別セッションの 5 時間枠と週間枠の消費率を拡大して示す英語のデモ](docs/quota-usage-demo.webp)

- **モデル（Model）** 画面で、選択した期間のモデルごとの利用枠の総消費量と、100 万トークンあたりの消費量を比較できます。
- **プロジェクト（Project）** 画面でプロジェクトを開いて日付を展開すると、その日の利用枠の消費量が表示されます。その日付のセッションも開けます。
- **セッション（Sessions）** 画面でセッションを開くと、詳細の上部に、その作業で消費した利用枠と、観測された残りの利用枠の変化が表示されます。

利用枠の消費量は、ローカルのセッションログに記録された利用枠のスナップショットをもとに推定します。モデル別の推定には単一モデルを使用したセッションを用います。複数のセッションが同時に実行されていると、消費量の割り当てに影響することがあります。デモの使用量はサンプルデータです。

## Codex のトークン使用量と推定コスト

ダッシュボードでは、トークンの合計、入力・出力・キャッシュのトークン数、キャッシュヒット率、推定コスト、1 日あたりの平均使用量を確認できます。期間を指定して、日別と月別の推移を比較できます。

次の単位で使用量を確認できます。

- プロジェクト
- モデル
- 日
- 月
- セッション

米ドルで表示されるコストは、モデルの料金とトークン数をもとに推定します。

### プロジェクトごとの使用量を比較

- プロジェクトごとの日別トークン使用量と推定コストの推移を並べて比較
- 非キャッシュ入力、キャッシュ入力、出力とキャッシュヒット率を確認し、棒グラフでプロジェクト間のトークン合計と推定コストを比較
- プロジェクト名、最近の利用日時、トークン使用量（合計・入力・キャッシュ・出力）、推定コストで昇順・降順に並べ替え
- 名前とバッジで Codex プロジェクトを識別し、対応するディレクトリのパスを確認
- プロジェクトを開いて、日ごとの 5 時間枠・週間枠の消費量を確認し、日付別にまとまったセッションを検索して活動の詳細を表示

![日別の推移、トークンの内訳、推定コストを表示するプロジェクト使用量ダッシュボード](docs/project-usage-detail.webp)

### 個々の Codex セッションを詳しく確認

集計グラフから個々のセッションに進み、数字の背景にある活動を確認できます。

タイトル、プロジェクト、モデルでセッションを検索し、開いて詳細を確認できます。

![トークン使用量、推定コスト、利用枠の消費量を表示するセッション一覧](docs/session-detail-list.jpg)

ローカルログに記録されている内容に応じて、セッション画面には次の情報が表示されます。

- トークン使用量と推定コスト
- 5 時間枠・週間枠の推定消費量
- 残りの利用枠の変化

**Codex が何をしたか**と、**その作業でどれだけ利用枠を消費したか**を確認できます。

![コマンド、ツールの実行内容、元の JSONL へのリンクを含むセッション詳細タイムライン](docs/session-detail.jpg)

有料 credits の使用量を確認するには、設定で**セッションの credits 差引額を表示**を有効にしてください（初期設定では無効）。セッション（Sessions）画面、プロジェクトのセッション一覧、セッション詳細に、推定費用とともに**残高差引額 · セッション累計**が表示されます。

この値は、選択した日付範囲だけでなく、セッション全体で credits 残高から差し引かれた数量を示します。Token から計算した米ドルの推定費用とは別の値で、無料 credits や残高調整を含む場合があります。負の値は返金や調整を示す場合があります。データには遅延や欠落があり、取得できない場合の `—` は使用量がゼロという意味ではありません。キャッシュ値にはラベルが付き、**セッション credits を更新**で更新をリクエストできます。

## 複数の Codex アカウントを比較・切り替え

![複数の Codex アカウントの残りの利用枠とリセット時刻を並べて比較し、ワンクリックで切り替える英語のデモ](docs/account-switching-demo.gif)

複数の Codex アカウントをお使いですか？各アカウントの残りの利用枠とリセット時刻をひとつの画面で確認し、次に使うアカウントを選べます。

- 複数のアカウントを保存し、残りの利用枠、リセット時刻、サブスクリプションの状態を並べて比較
- バックグラウンドで各アカウントの利用枠を更新し、ログインを切り替えずに確認
- 保存済みのアカウントにワンクリックで切り替え、毎回の再ログインを省略

切り替え後は、関連する Codex クライアントを再起動して新しいアカウントを読み込んでください。対応バージョンと利用条件は[アカウント切り替えの詳細](docs/codex-accounts.md)をご覧ください。

*デモのアカウント情報、サブスクリプションの日付、使用量はサンプルデータです。*

## インストールとクイックスタート

<a name="インストール"></a>

### Windows 10/11 x64

[最新の Windows セットアップ実行ファイルをダウンロード](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe)し、ファイルを開いて画面の案内に従ってください。現在のユーザー向けの NSIS インストーラーであるため、システム全体へのインストールは必要ありません。

> [!WARNING]
> Windows インストーラーにはまだ Authenticode 署名がないため、Microsoft Defender SmartScreen により未認識のアプリとして警告される場合があります。続行する前に、このリポジトリの GitHub Release から取得したファイルであることを確認してください。

アプリはまず `%USERPROFILE%\.codex` にあるセッションを使用します。この場所に JSONL セッションがない場合は、既定の WSL ディストリビューションを自動的に確認し、その `$HOME/.codex` データと Codex CLI を使用します。使用量の重複集計を防ぐため、Windows ネイティブと WSL のセッションは統合されません。

### macOS

お使いの Mac に合ったビルドを選択してください。

| Mac                                        | ダウンロード                                                                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple Silicon（M1、M2、M3、M4 以降）      | [最新の ARM64 DMG をダウンロード](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel                                      | [最新の x64 DMG をダウンロード](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg)     |

DMG を開き、**Codex Usage Desktop** を「アプリケーション」フォルダに移動してください。[最新リリースとリリースノート](https://github.com/itvincent-git/codex-usage-desktop/releases/latest)も確認できます。

> [!NOTE]
> このアプリは macOS の Gatekeeper を無効化・回避しません。初回起動時に macOS によってブロックされた場合は、**システム設定 → プライバシーとセキュリティ**を開き、アプリの起動を許可してください。

### Homebrew

このリポジトリを tap として追加してからインストールします：

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

更新するには：

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

各リリースで Cask のバージョン、リリース固有のダウンロード URL、Apple Silicon と Intel 用のチェックサムが自動更新されます。通常の一括 `brew upgrade` にもこのアプリが含まれます。以前 `latest` として記録された Homebrew インストールも、更新時に番号付きバージョンへ移行するため、再インストールは不要です。

### ターミナルからインストール

インストーラーが Apple Silicon または Intel を判別し、対応する DMG をダウンロードして `/Applications` にアプリをコピーします。

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

このスクリプトは Gatekeeper を無効化・回避しません。

### クイックスタート

1. Codex CLI を通常どおり使用し、`~/.codex`（Windows では `%USERPROFILE%\.codex`）にセッションログが保存されていることを確認します。
2. Codex Usage Desktop を起動します。アプリがローカルのログをスキャンし、端末上に SQLite インデックスを作成します。
3. **設定 → 画面端のフロート表示** で画面端の表示を有効にします。モデル、プロジェクト、日別、月別、セッションの各画面でも使用量を確認できます。

アプリを開くだけでローカルの使用量を確認できます。分析サーバーやデータベースの設定は不要です。アカウントの利用枠をリアルタイムで確認するには、端末の Codex CLI へのログインが必要です。必要に応じて `codex login` を実行し、ダッシュボードを更新してください。

## その他の機能

### 毎日のデスクトップ利用に

- macOS・Windows 向けネイティブアプリ
- ログイン時の自動起動
- アップデートの自動確認
- 简体中文、繁體中文、English、日本語、한국어、Deutsch、Français、Español に対応
- Windows の WSL 内にある Codex セッションを検出
- ライトテーマとダークテーマ

### 使用量データをエクスポート

ダッシュボードで選んだ期間の使用量を **Excel（`.xlsx`）** または **Markdown（`.md`）** でエクスポートし、共有や追加の分析に使えます。

## プライバシーを標準で保護

Codex のセッションには、機密性の高いプロンプト、コード、コマンド、プロジェクト情報が含まれることがあります。Codex Usage Desktop は、これらのデータをパソコン内に保持します。

- セッションログは**端末上でのみ読み取り**、アプリから**アップロードされません**
- OpenAI や LiteLLM の API キーは不要
- Codex Usage Desktop 専用アカウントは不要
- 集計データはローカルの SQLite データベースに保存
- **無料かつオープンソース**

リアルタイムの利用枠取得やその他のネットワークリクエストについては、[プライバシーとネットワークアクセス](#プライバシーとネットワークアクセス)をご覧ください。

## プライバシーとネットワークアクセス

Codex のセッション内容には機密情報が含まれる可能性があるため、このアプリはログをデバイス内に保持するよう設計されています。

- `~/.codex` 内のセッションログは端末上でのみ読み取ります。アプリによるアップロード、共有、変更はありません。
- アカウント管理機能は、認証情報を端末上に平文で保存します。手動の切り替えや認証情報の更新により、選択した Codex 環境の認証ファイルが更新される場合があります。セッションログと `config.toml` はそのまま保持されます。
- OpenAI または LiteLLM の API キーをアプリに入力したり、保存したりする必要はありません。
- 集計された使用量データは、OS のアプリデータディレクトリにある SQLite キャッシュへ保存されます。
- 利用上限は、既存のローカル Codex 認証情報を使用して ChatGPT から直接取得されます。その際、アプリがセッションログを送信することはありません。
- 任意のセッション credits 取得には ChatGPT ログインが必要です。既存のローカル Codex 認証情報を使ってセッション ID を ChatGPT に直接送信し、結果をアカウントごとにローカルにキャッシュします。セッション内容は送信しません。
- 設定を開いたときやリマインダーの表示条件を満たしたときに、ローカルの GitHub CLI（gh）でこのリポジトリのスター状況を確認します。「GitHub でスターを付ける」をクリックしたときだけ、gh の現在のアカウントでスターを付けます。セッションデータは GitHub に送信されません。
- ネットワークアクセスは、公開フォントファイル、モデル料金、利用上限予測、更新確認にも使用されます。料金データはローカルにキャッシュされ、これらのリクエストにセッションログや使用状況の分析データは含まれません。

## 互換性と現在の制限

- リリースパッケージは Apple Silicon および Intel の macOS と、Windows 10/11 x64 に対応しています。現在、Linux パッケージは提供していません。
- Windows では、ネイティブセッションが空の場合に既定の WSL ディストリビューションのみを確認します。複数のディストリビューションは統合されません。
- 使用量とコストはローカルの Codex ログから算出されます。コストは取得可能なモデル料金に基づく推定値です。
- 不明なモデルの推定コストは、既定でゼロになります。
- セッションの詳細は、各ローカル Codex ログに含まれる情報によって異なります。

## 詳細設定

- `CODEX_HOME`：Codex のホームディレクトリ。空でない値が指定されている場合は最優先され、Windows/WSL の自動検出は無効になります。
- `CODEX_CLI_PATH`：Codex CLI の実行ファイルまたはラッパーを明示的に指定するパス（プラットフォームに応じて `codex`、`codex.exe`、`codex.cmd`）
- `CODEX_USAGE_TIMEZONE`：日別集計に使用するタイムゾーン。既定ではシステムのタイムゾーンを使用し、取得できない場合は UTC にフォールバックします。

## 開発

Codex Usage Desktop は React 19、Vite、Tauri v2、および Rust ネイティブの使用量処理パイプラインで構築されています。

Node.js `^24.15.0 || >=26.0.0`、`pnpm`、Rust、[sccache](https://github.com/mozilla/sccache#installation)（macOS では `brew install sccache`、または `cargo install sccache --locked`）、Tauri v2 のシステム依存関係をインストールしてから、実際のデスクトップアプリを起動します。

```bash
pnpm install
pnpm tauri dev
```

各種チェックを実行します。

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

パッケージ版は `pnpm tauri build` でビルドできます。

Rust のビルドは `.cargo/config.toml` を通じて sccache を使用し、インクリメンタルコンパイルを無効にしています。`sccache --show-stats` でキャッシュヒットを確認できます。CI は GitHub Actions のキャッシュバックエンドを、ローカルビルドはローカルディスクキャッシュを使用します。

## Star の推移

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="GitHub の Star 数の推移" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
