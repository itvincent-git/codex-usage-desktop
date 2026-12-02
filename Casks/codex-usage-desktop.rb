cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.0.0"
  sha256 arm:   "10bb03b05c8fe47cc0c5ddaf17005277f3e738155fd6604fc1ff56f23c7b318f",
         intel: "b4053e9616810750ce299b1902acd3567fc586bbf7de46f753ef72307be0776b"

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
