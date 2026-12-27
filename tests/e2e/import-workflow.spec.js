const { test, expect } = require("@playwright/test");
const { chooseLanguageAndEnterEditor } = require("./helpers");

// A single sustained test chord, with a short click for the percussive stem.
function testWave() {
  const rate = 11025, length = rate * 2;
  const b = Buffer.alloc(44 + length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; ++i) {
    const chord = [261.6256, 329.6276, 392].reduce(
      (n, hz) => n + Math.sin(2 * Math.PI * i * hz / rate), 0,
    );
    b.writeInt16LE(Math.round(5000 * chord) + (i === rate ? 14000 : 0), 44 + i * 2);
  }
  return b;
}

async function desk(page) {
  await page.evaluate(() => openDirector("Studio"));
  await page.locator('[data-action=desk][data-value=Import]').click();
}

test("a job keeps the local estimate and links the reviewed song only after Save", async ({page, request}) => {
  const unexpected = [];
  page.on("request", (r) => {
    if (r.url().startsWith("https://example.org/")) unexpected.push(r.url());
  });
  const job = await (await request.post("/api/director/items/jobs", {
    data: {title: "Audio fixture", status: "Audio", url: "https://example.org/authorized"},
  })).json();
  const readJob = async () => (await (await request.get("/api/director")).json()).items
    .find((x) => x.id === job.id);
  let song;
  try {
    await page.setViewportSize({width: 390, height: 844});
    await chooseLanguageAndEnterEditor(page);
    await desk(page);
    await page.locator(`[data-action="select-job"][data-value="${job.id}"]`).click();
    await page.locator('#atlas [name=audio]').setInputFiles({
      name: "test-chord.wav", mimeType: "audio/wav", buffer: testWave(),
    });
    await page.locator('#atlas [name=bpm]').fill("120");
    await page.locator('[data-form=audio] button').click();
    await expect(page.locator("#draft-notice")).toContainText("review by ear required");
    expect(await page.evaluate(() => state.sections[0].measures[0].beats[0].chordState.root)).toBe("C");
    await expect.poll(async () => (await readJob()).status).toBe("Human review");
    await page.evaluate(() => autosaveSongIfNeeded());
    page.once("dialog", (d) => d.dismiss());
    await page.evaluate(() => saveSong({skipCapture: true}));
    expect(await page.evaluate(() => state.id)).toBeNull();
    expect((await readJob()).song).toBeFalsy();
    await desk(page);
    await expect(page.locator("#atlas audio")).toHaveCount(2);
    await expect.poll(() => page.locator("#atlas audio").evaluateAll((els) => els.map((a) => a.duration))).toEqual([2, 2]);
    expect(await page.locator("#atlas-page").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await chooseLanguageAndEnterEditor(page);
    await desk(page);
    await page.locator(`[data-action="resume-job"][data-value="${job.id}"]`).click();
    await expect(page.locator("#draft-notice")).toBeVisible();
    page.once("dialog", (d) => d.accept());
    song = (await page.evaluate(() => saveSong({skipCapture: true}))).id;
    await expect.poll(async () => (await readJob()).song).toBe(song);
    expect((await readJob()).status).toBe("Reviewed");
    expect(unexpected).toEqual([]);
  } finally {
    if (song) await request.delete("/api/songs/" + song);
    await request.delete("/api/director/items/" + job.id);
  }
});

test("page ordering retains visible lead slots, rolls, spans and review warnings", async ({page}) => {
  const pages = [];
  await page.route("**/api/import/vision", (r) => {
    const name = r.request().postDataBuffer().toString("latin1").match(/filename="([^"]+)"/)[1];
    pages.push(name);
    const first = name === "first.jpg";
    return r.fulfill({
      json: {
        title: first ? "First page" : "Second page",
        warnings: first ? [] : ["Check position"],
        chart_json: {
          beatsPerMeasure: 4,
          sections: [{type: first ? "Intro" : "Ending", measures: [{roll: !first, beats: [{}, {}, {}, {}]}]}],
          slurs: first ? [] : [{startBeatIndex: 0, endBeatIndex: 1}],
        },
        row_lead_json: {"0:0": {enabled: true, baseOctave: 4, slotsByBeat: [3,4,4,4], cells: first ? {"up:0": "1"} : {"down:3": "3"}}},
      },
    });
  });
  await chooseLanguageAndEnterEditor(page);
  await desk(page);
  await page.locator('#atlas [name=pages]').setInputFiles(
    ["second", "first"].map((n) => ({name: n + ".jpg", mimeType: "image/jpeg", buffer: Buffer.from(n)})),
  );
  await page.locator('#atlas [data-action=move]').click();
  await page.locator('[data-form=pages] button:not([data-action])').click();
  await expect(page.locator("#draft-notice")).toContainText("Page 2 · Check position");
  expect(pages).toEqual(["first.jpg", "second.jpg"]);
  const check = await page.evaluate(() => ({
    song: state.id,
    lead1: state.sections[0].measures[0].rowLeadView[0],
    lead2: state.sections[1].measures[0].rowLeadView[3],
    roll: state.sections[1].measures[0].roll,
    end: state.slurs[0].endBeatIndex,
  }));
  expect(check).toEqual({song: null, lead1: "^1", lead2: "_3", roll: true, end: 5});
});

test("an unmatched scan stays unlinked until the reviewed draft is saved", async ({page, request}) => {
  const filename = "idk_1_sheet.jpg";
  const snapshot = async () => (await request.get("/api/director")).json();
  const original = (await snapshot()).sources.find((s) => s.name === filename);
  test.skip(!!original.song || !original.local, "Requires the unmatched local scan fixture.");
  // Intercept both image retrieval and vision. No real scan leaves the app.
  await page.route("**/api/director/scan/" + filename, (route) => route.fulfill({
    body: Buffer.from("synthetic sheet"), contentType: "image/jpeg",
  }));
  await page.route("**/api/import/vision", (route) => route.fulfill({
    json: {
      title: "Identified test sheet",
      chart_json: {sections: [{type: "Intro", measures: [{beats: [{}, {}, {}, {}]}]}]},
    },
  }));
  let song;
  try {
    await chooseLanguageAndEnterEditor(page);
    await page.evaluate(() => openDirector("Sources"));
    page.once("dialog", (d) => d.accept());
    await page.locator(`#atlas [data-action="photo"][data-value$="${filename}"]`).click();
    await expect(page.locator("#draft-notice")).toContainText("Save to match this scan");
    expect((await snapshot()).sources.find((s) => s.name === filename).song).toBeNull();
    page.once("dialog", (d) => d.accept());
    song = (await page.evaluate(() => saveSong({skipCapture: true}))).id;
    await expect.poll(async () => (await snapshot()).sources.find((s) => s.name === filename).song).toBe(song);
    await page.evaluate(() => openDirector("Sources"));
    await expect(page.locator("#atlas .asset").filter({hasText: filename})).toContainText("Matched on save");
  } finally {
    const link = (await snapshot()).items.find((x) => x.kind === "matches" && x.song === song);
    if (link) await request.delete("/api/director/items/" + link.id);
    if (song) await request.delete("/api/songs/" + song);
  }
});
