cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "9.0.1"
  sha256 arm:   "2fecbce0ecfd8741d2ec405f530b35e98336b2fac479556c65aca7929c19ef58",
         intel: "7de6d55404ad101ed64c4dacb878e9f883c160e631bd3910e8b90b1403ec82f6"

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
