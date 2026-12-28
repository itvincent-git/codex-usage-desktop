cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "9.1.0"
  sha256 arm:   "59bbde94c0a388ee3890290466d4ab76fd38958e418f82fba8301b64145a7a88",
         intel: "17bad07e58823692f56f3fab33ebd3685199e9044e745abd1941d9ac83d5209f"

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
