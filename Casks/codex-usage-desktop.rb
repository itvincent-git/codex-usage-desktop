cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.6.1"
  sha256 arm:   "69b636ccffbda749aa52b5b9e7259a005020ddcac6bd3423081b189e47c99df7",
         intel: "e83e6f166fe0cd689bc4b36ae80c449710cb15fb781360b3099a2e540074d07f"

  url "https://github.com/itvincent-git/codex-usage-desktop/releases/download/app-v#{version}/codex-usage-desktop-macos-#{arch}.dmg"
  name "Codex Usage Desktop"
  desc "Local-first dashboard for Codex CLI token usage and cost estimates"
  homepage "https://github.com/itvincent-git/codex-usage-desktop"

  depends_on :macos

  app "Codex Usage Desktop.app"

  zap trash: [
    "~/Library/Application Support/com.ccusage.codex.desktop",
    "~/Library/Caches/com.ccusage.codex.desktop",
    "~/Library/Logs/com.ccusage.codex.desktop",
    "~/Library/Preferences/com.ccusage.codex.desktop.plist",
    "~/Library/Saved Application State/com.ccusage.codex.desktop.savedState",
  ]
end
