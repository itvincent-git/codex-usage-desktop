import { $, browser, expect } from "@wdio/globals";

describe("GitHub star", () => {
  it("stars through the simulated native command and keeps the settings entry", async () => {
    const previous = await browser.execute(() => {
      const values = [localStorage.getItem("language"), localStorage.getItem("github_star_reminder")];
      localStorage.setItem("language", "en");
      localStorage.setItem("github_star_reminder", JSON.stringify({ activeDays: 3 }));
      return values;
    });
    try {
      await browser.refresh();
      const star = $('button=Star on GitHub');
      await expect(star).toBeEnabled();
      await star.click();
      await expect($('button=Starred · Thank you!')).toBeDisplayed();
      await expect($('h2=Enjoying Codex Usage Desktop?')).not.toExist();
      await $('button[aria-label="Settings"]').click();
      await expect($('button=Starred')).not.toBeEnabled();
      await expect($('button=View source')).toBeDisplayed();
    } finally {
      await browser.execute((values) => {
        ["language", "github_star_reminder"].forEach((key, index) => {
          const value = values[index];
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        });
      }, previous);
      await browser.refresh();
    }
  });
});
