cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.1.0"
  sha256 arm:   "a502c5561b2134c37ebfcdef9af90b65746b5d23bf505cde1eff35b4c6d41749",
         intel: "7bae0d424485c93afa39d291900c59d8b181cba1058b49d8cc6a50a84ee35a03"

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
