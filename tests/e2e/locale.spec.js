const { test, expect } = require("@playwright/test");
const { chooseLanguageAndEnterEditor } = require("./helpers");

test("The offline ledger switches repeatedly without changing titles, lyrics or stored keys", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await chooseLanguageAndEnterEditor(page);
  const ledger = await page.evaluate(() => {
    const pairs = directorTerms.filter(t => t.ksw);
    return {
      total: new Set(directorTerms.map(t => t.en.toLowerCase())).size,
      languages: directorTerms.every(t => !!t.th && !!t.my),
      approvals: pairs.map(t => t.approval_status),
      chart: directorTerms.find(t => t.en === "Chart"),
    };
  });
  expect(ledger.total).toBeGreaterThan(1000);
  expect(ledger.languages).toBe(true);
  expect(ledger.approvals).toEqual(Array(19).fill("unapproved"));
  await page.evaluate(async () => {
    await loadSong({ id: null, title: "Chart", category: "Youth", key: "G",
      notes: "Music Director", chart_json: { sections: [], lyricsSections: [
        { title: "Verse", karenText: "Chart", romanization: "Chart", showRomanization: true },
      ] },
    });
    setPaperView("lyrics");
    await openDirector("Ledger");
  });
  for (const mode of ["th", "my", "th+my", "en+th+my", "en"]) {
    await page.locator("#mode-slot select").selectOption(mode);
    await expect(page.locator("#paper-flap-chart")).toHaveText(mode.split("+").map(lang => ledger.chart[lang]).join(" / "));
    await expect(page.locator("#songCategory")).toHaveValue("Youth");
    await expect(page.locator("#ph-key-value")).toHaveValue("G");
    await expect(page.locator("#lyrics-title-english")).toHaveText("Chart");
    await expect(page.locator(".lyrics-syllable-roman").first()).toHaveText("Chart");
    await expect(page.locator("#ledger i")).toHaveCount(19);
  }
});
