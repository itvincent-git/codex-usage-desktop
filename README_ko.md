<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Codex Usage Desktop 아이콘">
</p>

<h1 align="center">Codex Usage Desktop — OpenAI Codex 한도 모니터링 및 사용량 추적</h1>

<h3 align="center">Codex의 남은 한도와 초기화 시각을 한눈에 확인</h3>

<p align="center">
  macOS 메뉴 막대, Windows 시스템 트레이 또는 <strong>화면 가장자리</strong>(Screen Edge)에서 5시간 한도와 주간 한도를 확인할 수 있습니다.
</p>

<p align="center">
  <strong>모델, 프로젝트, 세션별로 Codex 구독 한도를 얼마나 사용했는지 확인</strong>하고 토큰 사용량과 예상 비용도 추적할 수 있습니다. 여러 Codex 계정의 남은 한도를 나란히 비교한 뒤 클릭 한 번으로 계정을 전환할 수 있습니다.
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Windows x64용 다운로드"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Mac용 다운로드(Apple Silicon)"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Mac용 다운로드(Intel)"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="최신 릴리스"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="GitHub 릴리스 누적 다운로드 수"></a>
</p>

<p align="center"><strong>API 키가 필요 없으며</strong> 세션 로그는 사용자의 기기에 보관됩니다.</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">GitHub에서 프로젝트에 Star를 달아</a></strong> 개발을 응원해 주세요.
</p>

<p align="center">
  <a href="#설치-및-빠른-시작">설치 안내</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">기능 제안 및 의견 나누기</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_fr.md">Français</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Codex 잔여 한도와 초기화 시각 확인

메뉴 막대 또는 트레이에서 오른쪽 클릭으로 여는 패널과 화면 가장자리 패널은 표시 설정을 공유합니다. 두 곳 모두 **5시간, 주간 또는 월간 한도의 잔여 비율과 초기화 시각**, 오늘의 토큰 사용량과 예상 비용을 표시합니다. 패널에서 기본 창을 열거나 앱을 종료할 수도 있습니다. 실시간 한도 조회에는 기기에 저장된 기존 Codex 로그인 정보를 사용합니다.

**화면 가장자리**(Screen Edge)는 macOS와 Windows에서 사용할 수 있습니다. **설정 → 화면 가장자리**에서 켜고 화면 가장자리의 표시줄에 마우스 포인터를 가까이 대면 패널이 펼쳐집니다. 포인터를 멀리 옮기면 자동으로 접힙니다.

**macOS 메뉴 막대와 Windows 시스템 트레이**에서는 아이콘을 마우스 오른쪽 버튼으로 클릭하면 패널이 열립니다. Mac에서는 메뉴 막대에 한도 요약을 직접 표시하고, 표시할 내용과 카운트다운 단위를 설정할 수 있습니다. Windows에서는 트레이 아이콘에 포인터를 올리면 한도 요약이 표시됩니다.

![화면 가장자리에 포인터를 올리거나 macOS 메뉴 막대 아이콘을 오른쪽 클릭해 Codex 잔여 한도와 초기화 시각 확인](docs/screen-edge-menu-bar.webp)

*애니메이션은 예시 계정과 사용량 데이터로 macOS 화면을 보여 줍니다.*

### 사용 한도 초기화 내역 확인

대시보드에서 다음 정보도 확인할 수 있습니다.

- 가장 최근의 공식 토큰 한도 초기화 공지
- 최근 초기화 내역
- 최근 30일간의 초기화 공지 기록
- 세션 로그에 기록된 일별 잔여 한도 변화
- 사용 가능한 초기화 횟수, 만료 시각 및 한도 초기화 예측

![5시간 및 주간 잔여 한도, 최근 초기화, 남은 초기화 횟수와 초기화 예측을 보여 주는 Codex Usage Desktop 대시보드](docs/dashboard.jpg)

## 모델, 프로젝트, 세션별 Codex 구독 한도 사용량 확인

주간 한도가 예상보다 빨리 줄고 있나요? 각 모델, 프로젝트, 세션이 **5시간 한도와 주간 한도**를 얼마나 사용했는지 확인할 수 있습니다. 사용량은 해당 한도 대비 백분율로 표시됩니다.

![모델의 전체 사용량, 프로젝트의 일일 사용량, 개별 세션의 사용량을 확대해 각 5시간 및 주간 한도 대비 사용 비율을 보여 주는 영어 데모](docs/quota-usage-demo.webp)

- **모델(Model)** 화면에서 선택한 기간의 모델별 전체 한도 사용량과 토큰 100만 개당 한도 사용량을 비교할 수 있습니다.
- **프로젝트(Project)** 화면에서 프로젝트를 연 뒤 날짜를 펼치면 해당 프로젝트가 그날 사용한 한도가 표시됩니다. 그날의 세션도 열 수 있습니다.
- **세션(Sessions)** 화면에서 세션을 열면 상세 화면 상단에서 해당 작업이 사용한 한도와 기록된 잔여 한도 변화를 확인할 수 있습니다.

한도 사용량은 로컬 세션 로그에 기록된 한도 스냅샷을 바탕으로 추정합니다. 모델별 추정에는 단일 모델을 사용한 세션을 기준으로 삼으며, 여러 세션을 동시에 실행하면 모델별 집계에 영향을 줄 수 있습니다. 데모는 예시 사용량 데이터를 사용합니다.

## Codex 토큰 사용량과 예상 비용

대시보드에서는 총 토큰 수, 입력·출력·캐시 토큰 수, 캐시 적중률, 예상 비용과 일평균 사용량을 확인할 수 있습니다. 날짜 범위를 직접 지정해 일별 및 월별 추이를 비교할 수도 있습니다.

다음 기준으로 사용량을 나누어 볼 수 있습니다.

- 프로젝트
- 모델
- 일
- 월
- 세션

미국 달러 기준 예상 비용은 모델 요금과 토큰 수를 바탕으로 계산합니다.

### 프로젝트별 사용량 비교

- 프로젝트별 일일 토큰 사용량과 예상 비용 추이를 나란히 비교
- 캐시되지 않은 입력, 캐시된 입력, 출력 및 캐시 적중률을 확인하고 막대 차트로 프로젝트 간 총 토큰과 예상 비용을 비교
- 프로젝트 이름, 최근 활동, 토큰 사용량(전체·입력·캐시·출력), 예상 비용을 기준으로 오름차순 또는 내림차순 정렬
- 이름과 배지로 Codex 프로젝트를 구분하고 해당 폴더 경로 확인
- 프로젝트를 열어 날짜별 5시간 및 주간 한도 사용량을 확인하고, 날짜별로 묶인 세션을 검색해 활동 상세 정보 확인

![일별 추이, 토큰 구성 및 예상 비용이 표시된 프로젝트 사용량 대시보드](docs/project-usage-detail.webp)

### 개별 Codex 세션 살펴보기

집계 차트에서 개별 세션으로 이동해 수치의 바탕이 된 활동을 살펴볼 수 있습니다.

제목, 프로젝트, 모델로 세션을 검색한 뒤 원하는 세션을 열어 상세 정보를 확인하세요.

![토큰 사용량, 예상 비용 및 한도 사용량이 표시된 세션 목록](docs/session-detail-list.jpg)

로컬 로그에 기록된 정보에 따라 세션 화면에서 다음 내용을 확인할 수 있습니다.

- 토큰 사용량과 예상 비용
- 5시간 및 주간 한도 사용량 추정치
- 잔여 한도 변화

**Codex가 어떤 작업을 했는지**와 **그 작업에 한도를 얼마나 사용했는지**를 함께 확인할 수 있습니다.

![명령, 도구 활동 및 원본 JSONL 링크가 표시된 세션 상세 타임라인](docs/session-detail.jpg)

유료 credits 사용량을 보려면 설정에서 **세션 credits 차감 표시**를 켜세요(기본값은 꺼짐). 세션(Sessions) 화면, 프로젝트 세션 목록 및 세션 상세에 예상 비용과 함께 **잔액 차감 · 세션 누적**이 표시됩니다.

이 값은 선택한 날짜 범위만이 아니라 세션 전체에서 credits 잔액에서 차감된 수량입니다. Token으로 계산한 미국 달러 기준 예상 비용과는 별개이며, 무료 credits와 잔액 조정이 포함될 수 있습니다. 음수는 환불이나 조정을 나타낼 수 있습니다. 데이터가 지연되거나 불완전할 수 있으며, 데이터를 가져올 수 없을 때 표시되는 `—`는 사용량이 0이라는 뜻이 아닙니다. 캐시 값에는 표시가 붙으며, **세션 credits 새로 고침**으로 업데이트를 요청할 수 있습니다.

## 여러 Codex 계정 비교 및 전환

![여러 Codex 계정의 잔여 한도와 초기화 시각을 나란히 비교한 뒤 클릭 한 번으로 전환하는 영어 데모](docs/account-switching-demo.gif)

여러 Codex 계정을 사용하시나요? 한 화면에서 각 계정의 잔여 한도와 초기화 시각을 확인하고 다음에 사용할 계정을 선택하세요.

- 여러 계정을 저장하고 잔여 한도, 초기화 시각, 구독 상태를 나란히 비교
- 백그라운드에서 계정별 한도를 갱신하여 계정마다 로그인할 필요 없이 확인
- 클릭 한 번으로 저장된 계정으로 전환하여 매번 다시 로그인하는 과정 생략

전환 후에는 관련 Codex 클라이언트를 다시 시작하여 새 계정을 불러오세요. 지원 버전과 이용 조건은 [계정 전환 안내](docs/codex-accounts.md)를 참고하세요.

*데모의 계정 정보, 구독 날짜 및 사용량은 예시 데이터입니다.*

## 설치 및 빠른 시작

<a name="설치"></a>

### Windows 10/11 x64

[최신 Windows 설치 파일을 다운로드](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe)하여 실행한 뒤 안내에 따라 설치하세요. 현재 사용자용 NSIS 설치 프로그램이므로 시스템 전체 설치가 필요하지 않습니다.

> [!WARNING]
> Windows 설치 파일에는 아직 Authenticode 서명이 없어 Microsoft Defender SmartScreen에 알 수 없는 앱 경고가 표시될 수 있습니다. 계속하기 전에 이 저장소의 GitHub 릴리스에서 받은 파일인지 확인하세요.

앱은 먼저 `%USERPROFILE%\.codex`의 세션을 사용합니다. 해당 위치에 JSONL 세션이 없으면 기본 WSL 배포판을 자동으로 확인하고, 그 안의 `$HOME/.codex` 데이터와 Codex CLI를 사용합니다. 사용량 중복 집계를 방지하기 위해 네이티브 세션과 WSL 세션을 합치지 않습니다.

### macOS

사용 중인 Mac에 맞는 버전을 선택하세요.

| Mac | 다운로드 |
| --- | --- |
| Apple Silicon (M1, M2, M3, M4 및 이후 모델) | [최신 ARM64 DMG 다운로드](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel | [최신 x64 DMG 다운로드](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg) |

DMG를 열고 **Codex Usage Desktop**을 응용 프로그램 폴더로 옮기세요. [최신 릴리스와 릴리스 노트](https://github.com/itvincent-git/codex-usage-desktop/releases/latest)를 확인할 수도 있습니다.

> [!NOTE]
> 앱은 macOS Gatekeeper를 우회하지 않습니다. 첫 실행이 차단되면 **시스템 설정 → 개인정보 보호 및 보안**에서 앱 실행을 허용하세요.

### Homebrew

이 저장소를 tap으로 추가하고 cask를 설치하세요.

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

업그레이드하려면 다음 명령을 실행하세요.

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

릴리스마다 cask의 버전, 해당 릴리스의 다운로드 URL, Apple Silicon 및 Intel용 체크섬이 갱신됩니다. 일반적인 일괄 `brew upgrade`에도 이 cask가 포함됩니다. 기존 Homebrew 설치가 `latest`로 등록되어 있다면 업그레이드 시 번호가 지정된 버전으로 전환되며, 다시 설치할 필요가 없습니다.

### 터미널에서 설치

설치 스크립트가 Apple Silicon 또는 Intel을 감지하여 알맞은 DMG를 다운로드하고 앱을 `/Applications`에 복사합니다.

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

이 스크립트는 Gatekeeper를 비활성화하거나 우회하지 않습니다.

### 빠른 시작

1. Codex CLI를 평소처럼 사용하여 `~/.codex`(Windows에서는 `%USERPROFILE%\.codex`)에 세션 로그가 생성되도록 합니다.
2. Codex Usage Desktop을 실행합니다. 앱이 로컬 로그를 스캔하고 로컬 SQLite 인덱스를 만듭니다.
3. **설정 → 화면 가장자리**에서 화면 가장자리 표시를 켜세요. 모델, 프로젝트, 일별, 월별, 세션 화면에서도 사용량을 확인할 수 있습니다.

앱을 열기만 하면 로컬 사용량을 확인할 수 있습니다. 분석 서버나 데이터베이스를 설정할 필요가 없습니다. 실시간 계정 한도를 확인하려면 로컬 Codex CLI에 로그인되어 있어야 합니다. 필요한 경우 `codex login`을 실행한 뒤 대시보드를 새로 고치세요.

## 추가 기능

### 일상적인 데스크톱 사용에 맞춘 기능

- macOS 및 Windows 네이티브 앱
- 시스템 로그인 시 자동 실행
- 자동 업데이트 확인
- 简体中文, 繁體中文, English, 日本語, 한국어, Deutsch, Français, Español 지원
- Windows WSL의 Codex 세션 감지
- 밝은 테마와 어두운 테마

### 사용량 데이터 내보내기

대시보드에서 선택한 날짜 범위의 사용량을 **Excel**(`.xlsx`) 또는 **Markdown**(`.md`)으로 내보내 공유하거나 추가로 분석할 수 있습니다.

## 개인정보 보호가 기본

Codex 세션에는 민감한 프롬프트, 코드, 명령 및 프로젝트 정보가 포함될 수 있습니다. Codex Usage Desktop은 이러한 데이터를 사용자의 컴퓨터에 보관합니다.

- 세션 로그는 **로컬에서만 읽으며** 앱은 **세션 로그를 업로드하지 않습니다**.
- OpenAI 또는 LiteLLM API 키가 필요하지 않습니다.
- Codex Usage Desktop 계정을 만들 필요가 없습니다.
- 집계 통계는 로컬 SQLite 데이터베이스에 저장됩니다.
- **무료 오픈 소스** 프로젝트입니다.

실시간 한도 조회 및 기타 네트워크 요청에 대한 자세한 내용은 [개인정보 보호 및 네트워크 접근](#개인정보-보호-및-네트워크-접근)을 참고하세요.

## 개인정보 보호 및 네트워크 접근

Codex 세션 내용은 민감할 수 있습니다. 앱은 이 데이터를 사용자의 기기에 보관하도록 설계되었습니다.

- `~/.codex`의 세션 로그는 로컬에서만 읽으며, 앱이 업로드하거나 공유하거나 수정하지 않습니다.
- 계정 관리 기능은 비공개 인증 정보를 기기에 평문으로 저장합니다. 계정을 수동으로 전환하거나 인증 정보를 갱신하면 선택한 Codex 환경의 인증 파일이 업데이트될 수 있습니다. 세션 로그와 `config.toml`은 그대로 유지됩니다.
- 앱에 OpenAI 또는 LiteLLM API 키를 입력하거나 저장할 필요가 없습니다.
- 집계된 사용량 데이터는 운영 체제의 앱 데이터 폴더에 있는 SQLite 캐시에 저장됩니다.
- 실시간 한도는 기존 로컬 Codex 인증 정보를 사용하여 ChatGPT에 직접 요청합니다. 이 요청에 세션 로그를 보내지 않습니다.
- 선택 사항인 세션 credits 조회에는 ChatGPT 로그인이 필요합니다. 기존 로컬 Codex 인증 정보로 세션 ID를 ChatGPT에 직접 보내며, 결과는 계정별로 로컬에 캐시합니다. 세션 내용은 보내지 않습니다.
- 설정을 열거나 알림 조건을 충족하면 로컬 GitHub CLI(gh)로 이 저장소에 별표를 추가했는지 확인합니다. “GitHub에서 별표 추가”를 클릭할 때만 gh의 현재 계정으로 별표를 추가합니다. 세션 데이터는 GitHub로 전송되지 않습니다.
- 공개 글꼴 파일, 모델 요금, 한도 예측 및 업데이트 확인에도 네트워크를 사용합니다. 요금 정보는 로컬에 캐시되며, 이 요청에는 세션 로그나 사용량 분석 데이터가 포함되지 않습니다.

## 호환성 및 현재 제한 사항

- 배포 패키지는 Apple Silicon 및 Intel Mac과 Windows 10/11 x64를 지원합니다. Linux 패키지는 현재 제공하지 않습니다.
- Windows에서 네이티브 세션이 없을 때만 기본 WSL 배포판을 확인하며, 여러 배포판의 데이터를 합치지 않습니다.
- 사용량과 비용은 로컬 Codex 로그를 바탕으로 계산합니다. 비용은 제공되는 모델 요금을 기준으로 한 추정치입니다.
- 알 수 없는 모델의 추정 비용은 기본적으로 0으로 처리합니다.
- 세션 상세 정보는 각 로컬 Codex 로그에 기록된 내용에 따라 달라집니다.

## 고급 옵션

- `CODEX_HOME`: Codex 홈 폴더입니다. 비어 있지 않은 값을 지정하면 우선 적용되며 Windows/WSL 자동 탐색을 비활성화합니다.
- `CODEX_CLI_PATH`: Codex CLI 실행 파일 또는 래퍼의 경로를 명시적으로 지정합니다. 환경에 따라 `codex`, `codex.exe` 또는 `codex.cmd`를 사용합니다.
- `CODEX_USAGE_TIMEZONE`: 일별 집계에 사용할 시간대입니다. 기본값은 시스템 시간대이며, 확인할 수 없으면 UTC를 사용합니다.

## 개발

Codex Usage Desktop은 React 19, Vite, Tauri v2 및 Rust 네이티브 사용량 처리 파이프라인으로 구성됩니다.

Node.js `^24.15.0 || >=26.0.0`, `pnpm`, Rust, [sccache](https://github.com/mozilla/sccache#installation)(macOS에서는 `brew install sccache`, 그 외에는 `cargo install sccache --locked`) 및 Tauri v2 시스템 의존성을 설치한 뒤 실제 데스크톱 앱을 실행하세요.

```bash
pnpm install
pnpm tauri dev
```

검사를 실행하려면 다음 명령을 사용하세요.

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

배포용 빌드는 `pnpm tauri build`로 생성합니다.

Rust 빌드는 `.cargo/config.toml`을 통해 sccache를 사용하며, 증분 컴파일은 비활성화되어 있습니다. `sccache --show-stats`로 캐시 적중 통계를 확인할 수 있습니다. CI는 GitHub Actions 캐시 백엔드를 사용하고, 로컬 빌드는 로컬 디스크 캐시를 사용합니다.

## Star 기록

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Star 기록 차트" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
