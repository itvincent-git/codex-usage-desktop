cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.3.0"
  sha256 arm:   "fc74e4fb09957d3a77827d443f08d3444336da2306fcb3af067a12599c7f041f",
         intel: "0d96a1b177c526a66c124dc5545681358c691b6277e843b69e5179f80ceacdaa"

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
