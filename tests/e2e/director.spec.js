const { test, expect } = require("@playwright/test");
const { chooseLanguageAndEnterEditor } = require("./helpers");

test("Director language modes preserve the sourced ledger and fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await chooseLanguageAndEnterEditor(page);
  await page.locator("#director-open").click();
  await page.locator("#atlas-menu").click();
  await page.locator('#atlas [data-value="Ledger"]').click();
  await expect(page.locator("#ledger i")).toHaveCount(19);
  for (const mode of ["th", "my", "th+my", "en+th+my", "en"]) {
    await page.locator("#mode-slot select").selectOption(mode);
    expect(await page.locator("#atlas-page").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem("director-language"))).toBe(mode);
    await expect(page.locator("#ledger i")).toHaveCount(19);
  }
});

test("two ordered mock photo pages remain unsaved after a beat edit", async ({ page }) => {
  const pages = [];
  const writes = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/songs") && r.method() !== "GET") writes.push(r.method());
  });
  await page.route("**/api/import/vision", (r) => {
    pages.push(
      r
        .request()
        .postDataBuffer()
        .toString("latin1")
        .match(/filename="([^"]+)"/)[1],
    );
    return r.fulfill({
      json: {
        title: "Photo fixture",
        chart_json: {
          sections: [
            {
              type: pages.length === 1 ? "Intro" : "Ending",
              measures: [{ beats: [{ chordState: { root: "D" } }, {}, {}, {}] }],
            },
          ],
        },
      },
    });
  });
  await chooseLanguageAndEnterEditor(page);
  await page.evaluate(() => openDirector("Studio"));
  await page.locator("[data-action=desk][data-value=Import]").click();
  await page.locator("#atlas input[name=pages]").setInputFiles(
    ["first", "second"].map((n) => ({
      name: n + ".jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(n),
    })),
  );
  await page.locator("form[data-form=pages] button:not([data-action])").click();
  await expect(page.locator("#draft-notice")).toContainText("review by ear required");
  expect(pages).toEqual(["first.jpg", "second.jpg"]);
  expect(await page.evaluate(() => state.sections.map((s) => s.type))).toEqual(["Intro", "Ending"]);
  await page.locator("#focus-trap").press("m");
  await page.evaluate(() => autosaveSongIfNeeded());
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => state.id)).toBeNull();
});

test("stored Anchor uses the editor and refreshes after a save", async ({ page, request }) => {
  const title = "Synthetic packet " + Date.now();
  const sec = (type) => ({ type, measures: [{ beats: [{ chordState: { root: "D" } }, {}, {}, {}] }] });
  const result = await request.post("/api/songs", {
    data: {
      title,
      key: "D",
      instruments: "Piano 1, Drums",
      chart_json: { sections: [sec("Intro"), sec("Solo")] },
    },
  });
  const { id } = await result.json();
  try {
    await chooseLanguageAndEnterEditor(page);
    await page.evaluate((id) => openDirector("Anchor", id), id);
    await expect(page.locator("#atlas h1")).toHaveText(title);
    const frame = page.frameLocator("#packet-host iframe");
    await expect(frame.locator(".print-sheet")).toHaveCount(3);
    await expect(frame.locator(".print-sheet").first().locator(".paper-key-value")).toHaveText("D");
    await page.locator("#atlas [data-action=edit]").click();
    await expect(page.locator("#ph-title-english")).toHaveValue(title);
    await page.locator("#keys-open").click();
    for (const key of ["C", "M"]) await page.locator("#beat-keys").getByText(key, { exact: true }).click();
    await page.evaluate(() => saveSong({ skipCapture: true }));
    await page.evaluate((id) => openDirector("Anchor", id), id);
    await expect(page.locator(".measure-line").first()).toContainText("Cm");
    await page.evaluate(() => openDirector("Map"));
    await expect(page.locator(".change").filter({ hasText: title }).first()).toContainText("measure 1");
  } finally {
    await request.delete("/api/songs/" + id);
  }
});
