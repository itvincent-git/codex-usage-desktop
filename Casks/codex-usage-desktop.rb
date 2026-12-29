cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "9.2.0"
  sha256 arm:   "b70be5e1eb3268ecca30419baf9c599354eec60e94041b474b1f024d75d8b0e8",
         intel: "f7c48bb3c743755f86f298c9cfc477bbcba7edaecdf7c0e65aa514cd0e91a41a"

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
