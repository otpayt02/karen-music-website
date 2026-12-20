// Render stored songs in a separate editor document. Parent edits stay untouched.
(() => {
  const params = new URLSearchParams(location.search);
  const packet = params.get("packet");
  window.viewPacket = async (songs, short = false, group = false) => {
    if (!songs.length) throw Error("No songs selected.");
    if (!crypto.randomUUID) throw Error("Open packets from localhost or a secure origin.");
    const key = "packet-" + crypto.randomUUID();
    const frame = document.createElement("iframe");
    frame.title = "Letter print preview";
    frame.src = "/?packet=" + key;
    frame.setAttribute("data-packet", "");
    window[key] = { songs, short, group };
    const host = document.querySelector("#packet-host");
    host.replaceChildren(frame);
    host.scrollIntoView({ block: "nearest" });
  };
  function omitSolo(song) {
    const chart = song.chart_json,
      map = [],
      beats = [];
    let offset = 0;
    chart.sections = chart.sections.filter((s, i) => {
      const keep = !/^solo$/i.test(s.type.trim());
      map[i] = keep ? offset++ : null;
      s.measures.forEach((m) => m.beats.forEach(() => beats.push(keep)));
      return keep;
    });
    const numbers = [];
    let n = 0;
    beats.forEach((ok, i) => {
      if (ok) numbers[i] = n++;
    });
    for (const k of ["slurs", "onlySpans"]) {
      chart[k] = (chart[k] || []).flatMap((span) => {
        const start = span.startBeatIndex,
          end = span.endBeatIndex;
        if (numbers[start] == null || numbers[end] == null || numbers[end] - numbers[start] !== end - start)
          return [];
        return [{ ...span, startBeatIndex: numbers[start], endBeatIndex: numbers[end] }];
      });
    }
    const lead = {};
    for (const [key, val] of Object.entries(song.rowleadjson || {})) {
      const [i, j] = key.split(":");
      if (map[i] != null) lead[map[i] + ":" + j] = val;
    }
    song.rowleadjson = lead;
    song.chartjson = chart;
  }
  async function render(data) {
    const sheets = [];
    for (const { id, role } of data.songs) {
      const res = await fetch("/api/songs/" + Number(id));
      if (!res.ok) throw Error("Song unavailable");
      const s = await res.json();
      if (data.short) omitSolo(s);
      await loadSong(s);
      if (role) {
        const supported = Array.from(document.querySelectorAll("#instr-sidebar .instr-choice")).map(
          (el) => el.dataset.value,
        );
        const instrument = supported.find((x) => x.toLowerCase() === role.toLowerCase());
        if (instrument) {
          setInstrChecks("instr-sidebar", instrument);
          syncAllInstrFields();
        }
      }
      buildPrintBatch();
      let pages = Array.from(document.querySelectorAll("#print-batch>.print-sheet"));
      if (role)
        pages = [pages.find((p) => p.dataset.copyName.toLowerCase() === role.toLowerCase()) || pages.at(-1)];
      sheets.push(...pages);
    }
    if (data.group)
      sheets.sort(
        (a, b) =>
          Number(a.dataset.copyKind === "reference") - Number(b.dataset.copyKind === "reference") ||
          a.dataset.copyName.localeCompare(b.dataset.copyName),
      );
    document.querySelector("#print-batch").replaceChildren(...sheets);
    document.body.classList.add("packet-ready");
    scrollTo(0, 0);
    const control = document.createElement("button");
    control.id = "packet-print";
    control.textContent = "Print · " + sheets.length + " pages";
    control.onclick = () => window.print();
    document.body.prepend(control);
    const fit = () =>
      document.querySelector("#print-batch").style.setProperty("--fit", Math.min(1, (innerWidth - 24) / 816));
    fit();
    addEventListener("resize", fit);
  }
  if (packet && /^packet-[\da-f-]+$/.test(packet) && parent !== window && parent[packet]) {
    const data = parent[packet];
    delete parent[packet];
    window.packetMode = true;
    addEventListener("load", async () => {
      try {
        await document.fonts.ready;
        while (!document.body.classList.contains("app-ready")) await new Promise((r) => setTimeout(r, 40));
        setLanguage(localStorage.getItem("karenMusicLang") || "english");
        clearInterval(autosaveTimer);
        await document.fonts.ready;
        await render(data);
      } catch (e) {
        document.body.textContent = e.message;
      }
    });
  }
})();
