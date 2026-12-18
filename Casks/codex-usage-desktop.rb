cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.5.3"
  sha256 arm:   "2c8f9e633fbce8fb35544fc4d8c90420e783493e67279d03a43cc18b1f4244e2",
         intel: "c96b3a1b5f503eb842d691457fe3a7743b5c599b33a8aefb6d916714be60681e"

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
