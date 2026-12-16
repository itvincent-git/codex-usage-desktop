cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.5.1"
  sha256 arm:   "3526f4145a0935f14c4e9c514bc8c99cc1b8742f834f6c5d42b6e53cc6d5c71b",
         intel: "2d77a904514ae59aa51f54d39de4a8a7db2a42ccfc30863b184003728a3a09e9"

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
