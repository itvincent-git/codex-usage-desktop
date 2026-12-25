cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.7.0"
  sha256 arm:   "e56db98d0af5b9bc5b5fd4b0de848b10951e82c912890151165e1d1bff509bd7",
         intel: "5e67049b73f0e7a0ffd09df4145602a14ecf038643ee1562653a2a83163bc781"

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
