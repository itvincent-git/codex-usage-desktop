cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "9.0.0"
  sha256 arm:   "672386e0097603e8adb2857c112167b6eb4fbdfa43c75250448940361353ba1e",
         intel: "df6a7ae9b648d8e705423c2f091d83449c1f1980077476e5236382f3f9e88c3b"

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
