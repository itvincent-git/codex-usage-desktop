import { $, browser, expect } from "@wdio/globals";

describe("release notes", () => {
  it("renders grouped release notes from the native update cache in the banner and Settings", async () => {
    const previousLanguage = await browser.execute(() => localStorage.getItem("language"));
    try {
      await browser.execute(() => {
        localStorage.setItem("language", "en");
        localStorage.removeItem("dismissed_update_tag");
      });
      await browser.refresh();
      const toggle = $('button=View release notes');
      await toggle.waitForDisplayed({ timeout: 90_000 });
      await expect($('h3=Features')).not.toExist();
      await toggle.click();
      const banner = $('h3=Features').$("..");
      await expect(banner.$('strong=accounts')).toBeDisplayed();
      expect(await banner.$$('li')).toHaveLength(3);
      await expect(banner.$('h3=Bug Fixes')).toExist();
      await expect(banner.$('h3=Performance')).toExist();
      await expect(banner.$('table')).toExist();
      await expect(banner.$('a=Setup')).toHaveAttribute("href",
        "https://github.com/itvincent-git/codex-usage-desktop/releases/download/app-v999.0.0/codex-usage-desktop-windows-x64-setup.exe");
      expect(await banner.getText()).not.toContain("###");
      expect(await banner.getText()).not.toContain("**accounts**");
      await $('button=Hide release notes').click();
      await expect($('h3=Features')).not.toExist();

      await $('button[aria-label="Settings"]').click();
      const panel = $('[role="tabpanel"][aria-label="Settings"]');
      await panel.waitForDisplayed();
      const notes = panel.$('.session-markdown');
      await expect(notes.$('h3=Features')).toBeDisplayed();
      await expect(notes.$('strong=accounts')).toBeDisplayed();
      expect(await notes.$$('li')).toHaveLength(3);
      await expect(notes.$('h3=Bug Fixes')).toExist();
      await expect(notes.$('h3=Performance')).toExist();
      await expect(notes.$('table')).toExist();
      expect(await notes.getText()).not.toContain("###");
      await browser.saveScreenshot("/tmp/codex-release-notes.png");
    } finally {
      await browser.execute((language) => {
        if (language === null) localStorage.removeItem("language");
        else localStorage.setItem("language", language);
      }, previousLanguage);
      await browser.refresh();
    }
  });
});
