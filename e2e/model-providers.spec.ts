import { $, $$, browser, expect } from "@wdio/globals";

describe("pricing catalog providers", () => {
  before(async () => {
    await browser.execute(() => localStorage.setItem("language", "en"));
    await browser.refresh();
    await $('[data-testid="models-nav-tab"]').click();
    await $('[data-testid="models-catalog-tab"]').click();
    await $('tr*=azure/test-model').waitForDisplayed();
  });

  it("prioritizes direct providers and searches, selects, and clears the provider filter", async () => {
    const picker = $('[role="combobox"][aria-label="Provider"]');
    await picker.click();
    await expect($('[role="listbox"]')).toBeDisplayed();
    expect(await $$('[role="option"]').map((option) => option.getText())).toEqual([
      "All providers", "anthropic", "deepseek", "gemini", "openai", "azure", "openrouter",
    ]);
    const search = $('[role="combobox"][aria-label="Search providers..."]');
    await expect(search).toBeFocused();
    await search.setValue("  OPENA  ");
    await expect($$('[role="option"]')).toBeElementsArrayOfSize(2);
    await expect($('tr*=azure/test-model')).toBeDisplayed();
    await browser.keys(["ArrowDown", "Enter"]);
    await expect(picker).toHaveText("openai");
    await expect($('tr*=openai/test-model')).toBeDisplayed();
    await expect($('tr*=azure/test-model')).not.toBeExisting();

    await picker.click();
    await expect(search).toHaveValue("");
    await expect($('[role="option"][aria-selected="true"]')).toHaveText("openai");
    await search.setValue("missing");
    await expect($("p=No providers found.")).toBeDisplayed();
    await browser.keys("Escape");
    await expect(picker).toHaveText("openai");
    await expect(picker).toBeFocused();

    await picker.click();
    await $('[role="option"]=All providers').click();
    await expect(picker).toHaveText("All providers");
    await expect($('tr*=azure/test-model')).toBeDisplayed();
    await expect($$('tbody tr')).toBeElementsArrayOfSize(6);
  });
});
