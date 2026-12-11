cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.4.0"
  sha256 arm:   "13e19f01f9112f7a8264d777f7da89207c21966c6b39823b171acd5ef6288ca0",
         intel: "1186e37caec791c7f46df13f3116192afdde90c0f60d7d7f5e71abde12ffe9ad"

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
