cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.1.1"
  sha256 arm:   "431b3416ad6ddeb327bc63995942535162789042875766bf8e34da63de571c19",
         intel: "ebb957ff7e0bb1914b0481f24e1fd2378e07023b121babb056efaaca23bee8a0"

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
