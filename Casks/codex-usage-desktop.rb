cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.2.0"
  sha256 arm:   "351a88088919871a79bbdfa24be91408e2008a7e95fefd2f235afce67b90b3f2",
         intel: "9e0cf16faaf4aececcd99c0d5a512db0a5a75439c42b698ce2ef9c06f93b3d61"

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
