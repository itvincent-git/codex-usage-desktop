cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "9.3.0"
  sha256 arm:   "8da1ca80eb8172c0f14f09a4c379b86f2d2fa6b701aa890682ac0e1c589511af",
         intel: "e32d336b79b0875ac93d222f4540a2b606a388290b0d1001b49f36f79e7d9609"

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
