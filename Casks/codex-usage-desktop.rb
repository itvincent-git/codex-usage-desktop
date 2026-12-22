cask "codex-usage-desktop" do
  arch arm: "arm64", intel: "x64"

  version "8.6.2"
  sha256 arm:   "0f9cc2d80bb8f4f360cae04dcd63b8975ebc526f4874b92ab7556513aafec39e",
         intel: "a8102eac0a5ca785298eb21bb727bf4fc5aa5440c21309887f7360c9823c2229"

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
