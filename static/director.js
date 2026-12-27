(() => {
  if (window.packetMode) return;
  const dialog = document.querySelector("#atlas"),
    $ = (s) => dialog.querySelector(s),
    page = $("#atlas-page");
  const views = [
    "This Week",
    "Anchors",
    "Map",
    "Patterns",
    "Profiles",
    "Sources",
    "Studio",
    "Tasks",
    "Ledger",
    "Ask AI",
    "Integrations",
    "Audit",
  ];
  let data,
    view = "This Week",
    focusId,
    shape,
    week = "",
    desk = "Assignments",
    profile = "Most complex",
    editing = "",
    spot = "",
    packetList = [],
    search = "",
    mode = "Vector",
    audit,
    revision = 0;
  const h = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
  const keep = (t) => `<span translate="no">${h(t)}</span>`;
  const byId = (id) => data.songs.find((s) => s.id === +id);
  const name = (s) => s.title || s.title_karen || "Untitled";
  const unique = (a) => [...new Set(a.filter(Boolean))];
  const items = (k) => data.items.filter((x) => x.kind === k);
  const no = (t) => `<p class="atlas-empty">${h(t)}</p>`;
  const button = (a, label, v = "", cls = "") =>
    `<button type="button" data-action="${a}" data-value="${h(v)}" class="${cls}">${h(label)}</button>`;
  const action = (a, label, v) => button(a, label, v, "primary");
  const options = (values, v) =>
    values.map((t) => `<option value="${h(t)}" ${t === v ? "selected" : ""}>${h(t)}</option>`).join("");
  const input = (label, key, val = "", type = "text") =>
    `<label>${h(label)}<input name="${key}" type="${type}" value="${h(val)}" required maxlength="2000"></label>`;
  const songChoice = (id, list = data.songs) =>
    `<label>Song<select name="song" required translate="no"><option value="">Select a song</option>${list.map((s) => `<option value="${s.id}" ${s.id == id ? "selected" : ""}>${h(name(s))}</option>`).join("")}</select></label>`;
  const row = (s, meta = "", actions = "") =>
    `<article class="atlas-row"><button data-action="song" data-value="${s.id}" class="track">${keep(name(s))}${s.title && s.title_karen ? "<small>" + keep(s.title_karen) + "</small>" : ""}</button><small>${meta || keep([s.current_key, s.style, s.tempo && s.tempo + " BPM"].filter(Boolean).join(" · ") || "—")}</small><div class="controls">${actions || button("song", "Anchor", s.id)}</div></article>`;
  const rows = (songs, meta) => songs.map((s) => row(s, meta?.(s))).join("") || no("No matching songs.");
  const link = (url, text) =>
    /^(https?:\/\/|\/api\/songs\/)/i.test(url)
      ? `<a href="${h(url)}" rel="noopener noreferrer" target="_blank" translate="no">${h(text)}</a>`
      : keep(text);
  const formMap = (s) =>
    s.form.length
      ? s.form.map((sec) => `<span>${h(sec.name)} <b>${sec.size}</b></span>`).join(" → ")
      : "No chart yet";
  const patternButtons = (keys, max = 10) =>
    keys
      .slice(0, max)
      .map((k) => button("pattern", data.patterns[k].name, k))
      .join("");
  const tabs = (a, values, active) =>
    `<div class="controls tabs">${values.map((x) => button(a, x, x, active === x ? "selected" : "")).join("")}</div>`;
  const stamp = (v) => new Date(v).toLocaleString();
  const tell = (t) => ($("#director-alert").textContent = t);
  async function request(path = "", body, method = body ? "POST" : "GET") {
    const r = await fetch("/api/director" + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = await r.json();
    if (!r.ok) throw Error(value.detail || "Request failed");
    return value;
  }
  async function reload(force = false) {
    const ticket = ++revision;
    const next = await request(force ? "/resync" : "", force ? {} : null);
    if (ticket !== revision) return;
    const dirty =
      data && (data.stamp !== next.stamp || JSON.stringify(data.items) !== JSON.stringify(next.items));
    data = next;
    $("#atlas-status").textContent =
      `${data.songs.length}/${data.songs.length} songs indexed · ${stamp(data.stamp)} · Checks every 60 s while open`;
    if (
      force ||
      (dirty &&
        dialog.open &&
        !page.contains(document.activeElement) &&
        !page.querySelector("form:focus-within"))
    )
      render();
  }
  const nav = $("nav");
  nav.innerHTML = views
    .map(
      (x, i) =>
        `<button data-action="go" data-value="${x}"><small>${String(i + 1).padStart(2, "0")}</small>${x}</button>`,
    )
    .join("");
  async function go(v, id) {
    const opening = !dialog.open;
    if (opening) {
      dialog.showModal();
      dialog.querySelector("header [data-action=close]").focus();
    }
    dialog.classList.remove("menu");
    if (!data || opening || v === "Anchor") await reload();
    if (!data) return;
    view = v;
    editing = "";
    search = "";
    if (id != null) focusId = +id;
    if (!byId(focusId)) focusId = data.songs[0]?.id;
    if (v === "Audit") audit = await request("/audit");
    render();
    page.scrollTop = 0;
    const heading = page.querySelector("h1");
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
  }
  window.openDirector = (v, id) => go(v, id).catch((e) => tell(e.message));
  document.querySelector("#director-open").onclick = () => window.openDirector("This Week");
  window.addEventListener("score-saved", async (event) => {
    try {
      await reload();
      focusId = event.detail;
      showToast("Saved · index refreshed", "success");
    } catch {
      showToast("Saved · index refresh pending", "info");
    }
  });
  setInterval(() => {
    if (data && !document.hidden) reload().catch(() => tell("Index check unavailable. Use Resync."));
  }, 60000);
  function render() {
    if (!data) return;
    tell("");
    const section = view === "Anchor" ? "Anchors" : view;
    nav
      .querySelectorAll("button")
      .forEach((b) => b.classList.toggle("selected", b.dataset.value === section));
    nav.querySelectorAll("button").forEach(b => {
      if (b.dataset.value === section) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    const titles = {
      Anchors: "Song anchors",
      Map: "Library map",
      Profiles: "Song profiles",
      Studio: "Studio desks",
      Ledger: "Translation ledger",
      Patterns: "Patterns & form",
      Tasks: "Project tasks",
      Audit: "Site audit",
    };
    const surfaces = {
      "This Week": weekly,
      Anchors: library,
      Anchor: anchor,
      Map: board,
      Patterns: patterns,
      Profiles: profiles,
      Sources: sources,
      Studio: studio,
      Tasks: tasks,
      Ledger: () => window.musicLedger?.() || "",
      "Ask AI": ask,
      Integrations: systems,
      Audit: report,
    };
    page.innerHTML =
      `<div class="folio">KAREN MUSIC &nbsp; / &nbsp; ${String(views.indexOf(section) + 1).padStart(2, "0")}</div><h1>${view === "Anchor" && byId(focusId) ? keep(name(byId(focusId))) : h(titles[view] || view)}</h1>` +
      surfaces[view]();
    if (view === "Map") searchBoard().catch(e => tell(e.message));
    if (view === "Studio" && desk === "Suno Lead Melody") brief();
    if (view === "Anchor" && byId(focusId)?.form.length) preview([{ id: focusId }]);
    window.refreshMusicLocale?.();
  }
  function library() {
    return `<input id="find-song" type="search" placeholder="Search titles, notes, keys and styles" aria-label="Search anchors"><div id="song-results">${rows(data.songs, (s) => (s.form.length ? s.measures + " measures · " + h(s.ending) : "No chart yet"))}</div>`;
  }
  const markNames = ["Featured", "Favorites", "Music Director’s Picks"];
  const marked = (id, title) => items("marks").find((x) => x.song == id && x.title === title);
  function anchor() {
    const s = byId(focusId);
    if (!s) return no("No song selected.");
    const facts = {
      "Karen title": s.title_karen,
      Category: s.category,
      "Original key": s.original_key,
      "Current key": s.current_key,
      Style: s.style,
      Tempo: s.tempo,
      Instruments: s.instruments,
      Group: s.group,
      Performed: s.performed_dates.join(" · "),
      "Next performance": s.next_performance_date,
      "Where played": "Not recorded",
      Notes: s.notes,
      "Reference notes": s.reference_media.info,
      Created: s.created_date,
      Version: s.version,
      Tags: s.tags_json.join(", "),
    };
    return `<div class="controls">${action("edit", "Edit chart", s.id)}${button("go", "All songs", "Anchors")}${markNames.map((m) => button("mark", m, m, marked(s.id, m) ? "selected" : "")).join("")}</div>
  <dl class="facts">${Object.entries(facts)
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${keep(v || "—")}</dd></div>`)
    .join("")}</dl>
  <h2>Stored chart</h2><p class="form-map">${formMap(s)}</p>
  ${s.form
    .map(
      (sec) =>
        `<div class="measure-line"><b>${h(sec.name)}</b><span translate="no">${sec.events.filter(e => e.measure === 0).map(e => h(e.chord) + " &nbsp;|&nbsp; ").join("")}${Array.from(
          { length: sec.size },
          (_, i) =>
            sec.events
              .filter((e) => e.measure === i + 1)
              .map((e) => h(e.chord))
              .join(" ") || "·",
        ).join(" &nbsp;|&nbsp; ")}</span></div>`,
    )
    .join("")}
  <div class="controls">${patternButtons(s.patterns)}</div>
  <h2>Letter printout</h2><div id="packet-host">${s.form.length ? "" : no("No chart yet")}</div>
  ${items("melodies").filter(x => +x.song === s.id).map(x => `<div class="asset">${h(x.section)} · ${link(x.url, "Suno Lead Melody")}</div>`).join("")}
  <h2>Sources</h2>${files(s)}${inventory(s.id)}
  <h2>Vector neighbors</h2><p>${data.model} · 256 dimensions · ${stamp(data.stamp)}</p>
  <details><summary>Vector entry</summary><code translate="no">${s.vector.join(" ")}</code></details>
  ${rows(s.neighbors.map(byId), (o) => o.patterns.filter((k) => s.patterns.includes(k)).length + " shared patterns")}`;
  }
  function files(s) {
    const group = (records, kind) => (Array.isArray(records) ? records : [])
      .filter(Boolean)
      .map((f) => ({kind, ...(typeof f === "string" ? {url: f} : f)}));
    const refs = [
      ...group(s.file_metadata, "Reference"),
      ...group(s.reference_media.videos, "Video"),
      ...group(s.reference_media.images, "Image"),
    ];
    const sheets = [];
    const list = refs.map((f) => {
      const url = String(f.url || f.path || "");
      const label = f.name || f.filename || f.original_filename || f.title || url || "Reference";
      const file = f.stored_filename || f.original_filename || f.filename || url.split(/[?#]/)[0] || label;
      const local = /^\/api\/songs\/\d+\/files\/[^/]+\/download$/.test(url);
      const online = /^https?:\/\//i.test(url);
      const audio = /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(file) || f.mime_type?.startsWith("audio/");
      const image = /\.(png|jpe?g|webp)$/i.test(file) || f.kind === "Image" || f.mime_type?.startsWith("image/");
      const pdf = /\.pdf$/i.test(file) || f.mime_type === "application/pdf";
      if (local && (image || pdf)) sheets.push({url, label});
      return `<div class="asset">${link(url, label)}
        <small>${h(f.kind || "Reference")} · ${f.role ? keep(f.role) : "Song library"}${local || online ? "" : " · Reference only — file unavailable"}</small>
        ${audio && local ? `<audio controls preload="none" src="${h(url)}"></audio>` : ""}
        ${image || pdf ? button(local ? "photo" : "original", pdf ? "Build the chart from this PDF" : "Build the chart from this photo", url) : ""}
        </div>`;
    }).join("");
    const batch = sheets.length > 1 ? `<details><summary>Combine attached pages</summary>
      <p>Choose pages in reading order. The configured vision provider will receive the selected files.</p>
      <form data-form="attached">${sheets.map(({url, label}, i) =>
        `<label>${keep(label)}<select name="page-${i}" data-url="${h(url)}"><option value="">Skip</option>${options(sheets.map((_, j) => String(j + 1)))}</select></label>`
      ).join("")}<button>Build one draft</button></form></details>` : "";
    return list ? list + batch : no("No attached files.");
  }
  function inventory(id) {
    return data.sources
      .filter((s) => !id || s.song === id)
      .map(
        (
          s,
        ) => `<div class="asset">${s.local ? linkScan(s) : keep(s.name)} <small>Drive inventory · ${s.local ? "Local scan" : "File pending"} · ${s.matched ? "Matched on save" : s.song ? "Title match" : h(s.title || "Unmatched")}</small>
  ${s.song ? button("song", name(byId(s.song)), s.song, "track") : ""}
  ${s.local ? button("photo", "Build the chart from this photo", "/api/director/scan/" + encodeURIComponent(s.name)) : ""}</div>`,
      )
      .join("");
  }
  function linkScan(s) {
    return `<a href="/api/director/scan/${encodeURIComponent(s.name)}" target="_blank" rel="noopener" translate="no">${h(s.name)}</a>`;
  }
  function sources() {
    return `<p>Google Photos · pending (not connected). Drive inventory records are separate from uploaded files.</p>
  <form data-form="attach">${songChoice(focusId)}<label>File<input type="file" name="file" required></label><label>Origin<input name="role" value="Google Drive" required></label><label>Kind<select name="kind">${options(["Sheet", "Print PDF", "Performance recording", "Reference", "Stem"])}</select></label><button>Attach</button></form>
  <h2>Source inventory</h2>${inventory()}
  <h2>Library attachments</h2>${
    data.songs
      .filter(
        (s) => s.file_metadata.length || s.reference_media.videos?.length || s.reference_media.images?.length,
      )
      .map((s) => row(s) + files(s))
      .join("") || no("No files yet.")
  }`;
  }
  function patterns() {
    const sorted = Object.values(data.patterns).sort((a, b) => b.count - a.count);
    const p = data.patterns[shape] || sorted[0];
    const groups = unique(data.songs.map((s) => s.style || "Style not recorded"));
    return `<p>${sorted.length} shared shapes · ${data.songs.filter((s) => !s.form.length).length} of ${data.songs.length} songs have no chart yet. Root and minor quality are relative to the current key. Windows stay within a section.</p>
  ${
    p
      ? `<label>Progression<select id="shape">${sorted.map((x) => `<option value="${h(x.shape)}" ${p === x ? "selected" : ""}>${h(x.name)} · ${x.count}</option>`).join("")}</select></label>
  <section class="movement"><small>${h(p.kind)} · ${p.count} occurrences · ${p.songs.length} songs</small>
  <h2>${h(p.name)}</h2><strong translate="no">${p.shape.replaceAll(" ", " &nbsp;→&nbsp; ")}</strong>
  <p>${keep(p.example)} in ${keep(p.key)}</p></section>
  <dl class="facts">${Object.entries({
    Harmony: p.shape,
    Shape: p.kind + " · " + p.shape.split(" ").length + " chords",
    Melody: p.lead + " instances with lead marks on chord attacks",
    Rhythm: "Starts by beat · " + counts(p.onsets),
    Growth: "Next degree · " + (counts(p.next) || "None recorded"),
    "Most frequent sections": counts(p.sections),
    "Observed endings": p.closes + " at the end of a chart",
    "Travels with": companions(p),
  })
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${h(v)}</dd></div>`)
    .join("")}</dl>
  ${rows(p.songs.map(byId), (s) => formMap(s) + " · " + h(s.ending))}`
      : no("No recurring progressions yet.")
  }
  <h2>Genre spotlights</h2>${groups
    .map((g) => {
      const list = data.songs.filter((s) => (s.style || "Style not recorded") === g);
      return `<details><summary>${h(g)} · ${list.length}</summary><div class="controls">${patternButtons(unique(list.flatMap((s) => s.patterns)), 30)}</div>${rows(list, (s) => (s.form.length ? h(s.form[0].name) + " · " + formMap(s) + " · " + h(s.ending) : "No chart yet"))}</details>`;
    })
    .join("")}`;
  }
  function counts(obj) {
    return Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => k + " × " + v)
      .join(", ");
  }
  function companions(p) {
    const result = Object.create(null);
    for (const id of p.songs)
      for (const k of byId(id).patterns) if (k !== p.shape) result[k] = (result[k] || 0) + 1;
    return counts(result) || "No shared companion";
  }
  function profiles() {
    let songs = data.songs.slice();
    if (markNames.includes(profile)) songs = songs.filter((s) => marked(s.id, profile));
    if (profile === "Most complex")
      songs = songs.filter((s) => s.form.length).sort((a, b) => b.complexity - a.complexity);
    if (profile === "Band confidence") songs.sort((a, b) => b.recordings - a.recordings);
    return (
      tabs("profile", [...markNames, "Most complex", "Band confidence"], profile) +
      rows(songs, (s) =>
        profile === "Most complex"
          ? `${s.complexity} · ${s.form.length} sections + ${s.measures} measures + ${s.chords.length} chords + ${s.patterns.length} patterns`
          : profile === "Band confidence"
            ? s.recordings
              ? s.recordings + " performance recordings"
              : "Unranked"
            : "",
      )
    );
  }
  function board() {
    return `<p>Local character similarity and exact text search. Choose a node to explore its neighbors.</p>
  <form data-form="search"><input type="search" name="q" placeholder="Song, pattern, tag, instrument…" value="${h(search)}" aria-label="Library search"><select name="mode" aria-label="Search method">${options(["Vector", "Keyword"], mode)}</select><button>Search</button></form>
  <div id="constellation"></div><h2>Recent changes</h2>${feed()}`;
  }
  function feed() {
    return (
      data.feed
        .map(
          (f) =>
            `<div class="change"><small>${stamp(f.at)}</small> ${h(f.label)} ${byId(f.song) ? button("song", f.title || "Anchor", f.song, "track") : keep(f.title)}</div>`,
        )
        .join("") || no("Activity appears after an edit or resync.")
    );
  }
  async function searchBoard() {
    const target = $("#constellation"),
      q = search.trim().toLowerCase(),
      v = q && mode === "Vector" ? await request("/vector?q=" + encodeURIComponent(q)) : null;
    const nodes = new Map();
    function add(type, label, s) {
      if (!label) return;
      const key = type + " · " + label;
      if (!nodes.has(key)) nodes.set(key, { type, label, songs: [] });
      nodes.get(key).songs.push(s);
    }
    for (const s of data.songs) {
      add("Song", name(s), s);
      add("Style", s.style, s);
      add("Category", s.category, s);
      add("Key", s.current_key, s);
      for (const t of s.tags_json) add("Tag", t, s);
      for (const t of s.patterns) add("Pattern", data.patterns[t].name, s);
      for (const t of s.chords) add("Chord", t, s);
      for (const t of s.instruments.split(", ")) add("Instrument", t, s);
    }
    const ranked = data.songs
      .map((s) => [s, v ? v.reduce((a, x, i) => a + x * s.vector[i], 0) : 0])
      .sort((a, b) => b[1] - a[1]);
    const matches = ranked.filter(([s]) => v || s.terms.toLowerCase().includes(q)).map(([s]) => s);
    const keys = [...nodes.keys()].filter(
      (k) =>
        !q ||
        k.toLowerCase().includes(q) ||
        nodes.get(k).songs.some((s) => (v ? matches.slice(0, 6) : matches).includes(s)),
    );
    if (!keys.length) {
      target.innerHTML = no("No matches.");
      return;
    }
    const center = keys.includes(spot)
      ? spot
      : keys.find((k) => q && k.toLowerCase().includes(q)) ||
        keys.find((k) => nodes.get(k).songs[0] === matches[0]) ||
        keys[0];
    const node = nodes.get(center);
    const linked = [...nodes.keys()].filter(
      (k) => k !== center && nodes.get(k).songs.some((s) => node.songs.includes(s)),
    );
    const orbit = unique(
      ["Pattern", "Style", "Category", "Key", "Instrument", "Tag", "Chord", "Song"]
        .map((t) => linked.find((k) => nodes.get(k).type === t))
        .concat(linked),
    ).slice(0, 6);
    target.innerHTML = `<label>Spotlight<select id="spot" translate="no">${options(keys, center)}</select></label>
   <div class="orbit"><svg viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true">${orbit.map((k, i) => `<path d="M400 150 Q${i % 2 ? 600 : 200} 150 ${i % 2 ? 680 : 120} ${50 + Math.floor(i / 2) * 100}" />`).join("")}</svg>
   <strong translate="no">${h(center)}</strong>${orbit.map((k) => button("node", k, k)).join("")}</div>
   <div class="controls">${
     node.type === "Pattern"
       ? button(
           "pattern",
           "Explore pattern",
           Object.keys(data.patterns).find((k) => data.patterns[k].name === node.label),
         )
       : ""
   }</div>
   ${rows(node.type === "Song" ? [...node.songs, ...node.songs[0].neighbors.map(byId)] : node.songs)}
   <details open><summary>Search results · ${matches.length}</summary>${rows(matches)}</details>`;
  }

  const dates = (s) =>
    unique([...s.performed_dates, s.next_performance_date]).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d));
  const sunday = (d) => new Date(d + "T12:00:00Z").getUTCDay() === 0;
  function schedule() {
    const days = unique(data.songs.flatMap(dates)).filter(sunday).sort();
    if (!days.includes(week)) week = days.find((d) => d >= data.today) || days.at(-1) || "";
    const order = items("order").find((x) => x.date === week)?.songs || [];
    const rank = (s) => (order.includes(s.id) ? order.indexOf(s.id) : Infinity);
    packetList = data.songs
      .filter((s) => dates(s).includes(week))
      .sort((a, b) => Number(praise(b)) - Number(praise(a)) || rank(a) - rank(b));
    return days;
  }
  const assignments = () =>
    items("assignments").filter((x) => x.date === week && packetList.some((s) => s.id == x.song));
  const hymn = (s) =>
    /hymn/i.test([name(s), s.category, s.style, ...s.tags_json].join(" ")) ||
    items("hymns").some((x) => x.song == s.id);
  const praise = (s) => /praise|worship/i.test(s.category || "");
  const weeklyHymns = () =>
    unique(data.songs.flatMap(dates))
      .filter((d) => sunday(d) && d >= data.today)
      .sort()
      .flatMap((d) =>
        data.songs
          .filter((s) => dates(s).includes(d) && hymn(s))
          .map((s) => ({ id: s.id, date: d, role: "Reference" })),
      );
  function weekly() {
    const days = schedule();
    const roster = assignments();
    const group = (list) =>
      list
        .map(
          (
            s,
            index,
          ) => `<div class="work"><div class="track-line"><span class="index-no">${String(index + 1).padStart(2, "0")}</span>
   ${row(s, keep(s.current_key || "—") + " · " + h(s.style || "—"), (index ? button("earlier", "↑", s.id) : "") + (index < list.length - 1 ? button("later", "↓", s.id) : ""))}</div>
   <p>${keep(s.instruments || "Instruments not recorded")}</p>
   ${roster
     .filter((a) => a.song == s.id)
     .map((a) => `<p>${keep(a.person)} · ${keep(a.role)}</p>`)
     .join("")}
   <div class="controls">${s.form.length ? button("regular", "Regular", s.id) + button("short", "Short — no solo", s.id) : "No chart yet"}
   ${button("assign", "Assign", s.id)}</div>
   ${s.file_metadata.length || s.reference_media.videos?.length ? files(s) : ""}</div>`,
        )
        .join("");
    const leaders = packetList.filter(praise),
      rest = packetList.filter((s) => !praise(s));
    return `<section class="movement week"><small>SUNDAY SERVICE</small>
   ${
     week
       ? `<h2 translate="no">${new Date(week + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</h2>
   <p>${packetList.length} songs &nbsp; / &nbsp; ${roster.length} assignments</p>
   <select id="sunday" aria-label="Scheduled Sunday">${options(days, week)}</select>`
       : "No Sunday dates recorded. Add a performance date in the editor."
   }</section>
   ${week && week < data.today ? '<p class="caution">${week === days.at(-1) ? "Latest recorded Sunday — dates need updating" : "Past Sunday"}</p>' : ""}
   <div class="controls">${week ? action("packet", "Instrument packet") + button("packet-short", "Packet without solos") : ""}
   ${unique(roster.map((a) => a.person))
     .map((n) => button("performer", "Print · " + n, n, "track"))
     .join("")}
   ${button("desk", "Assignments", "Assignments")}</div>
   ${leaders.length ? "<h2>Praise & worship</h2>" + group(leaders) : ""}
   ${rest.length ? "<h2>Hymns & other music</h2>" + group(rest) : ""}
   <h2>Upcoming Sunday hymns</h2>${
     weeklyHymns().length
       ? button("hymns", "Print hymn string") +
         weeklyHymns()
           .map((x) => row(byId(x.id), h(x.date)))
           .join("")
       : no("No upcoming hymn dates.")
   }
   <div id="packet-host"></div><h2>Recent changes</h2>${feed()}`;
  }
  function preview(list, short = false, group = false) {
    const usable = list.filter((x) => byId(x.id)?.form.length);
    if (!usable.length) {
      tell("No chart yet.");
      return;
    }
    if (usable.length !== list.length) tell("Songs with no chart were skipped.");
    window.viewPacket(usable, short, group).catch((e) => tell(e.message));
  }
  const desks = ["Assignments", "Suno Lead Melody", "XAir 18", "Hymnal", "Import", "Originals"];
  function form(kind, fields, save = "Add") {
    return `<form data-form="${kind}">${fields}<button class="primary">${editing ? "Save changes" : save}</button>${editing ? button("cancel", "Cancel") : ""}</form>`;
  }
  const entry = () => data.items.find((x) => x.id === editing) || {};
  const actions = (x) =>
    `<div class="controls">${button("modify", "Edit", x.id)}${button("remove", "Delete", x.id)}</div>`;
  function cards(kind, list = items(kind)) {
    return (
      list
        .map(
          (
            x,
          ) => `<article class="record"><div>${x.song && byId(x.song) ? button("song", name(byId(x.song)), x.song, "track") : ""}
     ${x.url ? link(x.url, x.title || x.section || "Source") : keep(x.title)}
     ${x.person ? keep(x.person) + " · " + keep(x.role) : ""}
     ${x.notes ? `<p>${keep(x.notes)}</p>` : ""}
     ${x.status ? `<small>${h(x.status)}</small>` : ""}</div>${actions(x)}</article>`,
        )
        .join("") || no("No entries yet.")
    );
  }
  function studio() {
    const x = entry(),
      id = x.song || focusId;
    let body = "";
    if (desk === "Assignments") {
      const days = schedule();
      body = week
        ? `<label>Sunday<select id="sunday">${options(days, week)}</select></label>` +
          form(
            "assignments",
            songChoice(id, packetList) +
              input("Person", "person", x.person) +
              input("Role or instrument", "role", x.role),
          ) +
          cards("assignments", assignments())
        : no("Schedule a song for Sunday before assigning a player.");
    }
    if (desk === "Suno Lead Melody")
      body =
        `<p>Manual desk only. Copy the brief into Suno Pro. Returned links stay here.</p>` +
        form(
          "melodies",
          songChoice(id) +
            `<label>Section<select name="section">${options(["Intro", "Solo", "Ending"], x.section)}</select></label><output id="brief" translate="no"></output>` +
            input("Returned Suno link", "url", x.url, "url"),
          "Store link",
        ) +
        cards("melodies");
    if (desk === "XAir 18")
      body =
        "<p>Behringer X Air 18 · Remote control planned, not wired</p>" +
        form(
          "presets",
          songChoice(id) +
            input("Synth, voice or instrument", "title", x.title) +
            `<label>Preset notes<textarea name="notes" required>${h(x.notes)}</textarea></label>`,
        ) +
        cards("presets");
    if (desk === "Hymnal")
      body =
        "<p>Source links only. Choose the corresponding library song.</p>" +
        form(
          "hymns",
          songChoice(id) +
            input("Hymn reference", "title", x.title) +
            input("Source link", "url", x.url, "url"),
        ) +
        cards("hymns");
    if (desk === "Originals")
      body = "<p>Church-written music · Agentic song generation is planned, not built.</p>" + action("new", "New Song");
    if (desk === "Import") {
      const stages = ["Audio", "Chords", "Stems", "Chart draft", "Human review", "Reviewed"];
      const jobs = items("jobs");
      body = `<h3>Sheet music</h3>
   <p>Select photos or PDF pages in order. The configured vision provider will receive them. Check the returned notation by ear before saving.</p>
   <form data-form="pages"><label>Pages in reading order<input name="pages" required type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple></label><ol id="pages"></ol><button>Build the chart from this photo</button></form>
   <h3>Internet import jobs</h3>
   <p>Audio → chords → stems → chart draft → human review → library.</p>
   <p class="caution">plumbing works, chord accuracy poor — review by ear required</p>
   <p>Record the source link and select a recording you have permission to use. Audio stays on this device. Job status never saves a song.</p>
   ${form("jobs", input("Job name", "title", x.title) + input("Source URL", "url", x.url, "url") + `<label>Stage<select name="status">${options(stages, x.status)}</select></label>`)}
   ${jobs.map((job) => `<article class="record">
     <div>${link(job.url, job.title)}<small>${h(job.status)}</small>
     ${job.song && byId(job.song) ? button("song", name(byId(job.song)), job.song, "track") : ""}
     ${job.estimate ? `<small>Source file · ${keep(job.estimate.file)} · ${keep(job.estimate.meter)} · ${keep(job.estimate.bpm)} BPM</small>` : ""}</div>
     <div class="controls">${job.estimate && !job.song ? button("resume-job", "Resume draft", job.id) : ""}
     ${!job.song ? button("select-job", "Start a draft", job.id) : ""}${actions(job)}</div></article>`).join("") || no("No entries yet.")}
   <form data-form="audio">
   <label>Job<select name="job"><option value="">Local recording</option>${jobs.filter((j) => !j.song)
     .map((j) => `<option translate="no" value="${h(j.id)}">${h(j.title)}</option>`)
     .join("")}</select></label>
   <label>Audio or isolated stem<input name="audio" type="file" accept="audio/*" required></label>
   <label>Meter<select name="meter" translate="no">${options(["4/4", "3/4", "6/8"])}</select></label>
   <label>Beats per minute<input type="number" name="bpm" min="30" max="300" value="90" required></label>
   <label>First beat (seconds)<input type="number" name="offset" min="0" max="600" step=".01" value="0" required></label>
   <label>Listening channel<select name="channel"><option value="mid">Center mix</option><option value="side">Stereo difference</option><option value="left">Left channel</option><option value="right">Right channel</option></select></label>
   <p>One chord estimate per bar. For 6/8, count eighth notes. Check the first beat and tempo. Stems separate sustained sounds from attacks, not individual instruments.</p>
   <button>Build a listening draft</button></form>
   ${stemPlayers()}
   ${button("legacy", "Review JSON, ChordPro or text")}`;
    }
    return tabs("desk", desks, desk) + `<h2>${desk}</h2>` + body;
  }
  function brief() {
    const s = byId($("select[name=song]")?.value),
      type = $("[name=section]").value;
    const section = s?.form.find((f) => f.name.toLowerCase() === type.toLowerCase());
    const seq = section?.events.map((e) => e.degree).join(" ") || "";
    const k = s?.patterns.find((k) => (" " + seq + " ").includes(" " + k + " "));
    $("#brief").textContent = section
      ? `${type} · Key ${s.current_key || "unknown"} · ${s.tempo || "unknown"} BPM\n${section.events.map((e) => e.chord).join(" – ")}\n${seq} · ${data.patterns[k]?.name || "No shared shape"}\nPlay a singable lead over these changes. Leave space for the congregation.`
      : "No matching section recorded.";
  }
  function tasks() {
    const x = entry();
    return (
      form(
        "tasks",
        input("Task", "title", x.title) +
          `<label>Status<select name="status">${options(["Open", "In progress", "Blocked", "Done"], x.status)}</select></label>`,
      ) + cards("tasks")
    );
  }
  function systems() {
    return (
      items("systems")
        .map(
          (x) =>
            `<form data-form="systems"><input type="hidden" name="id" value="${h(x.id)}"><b>${h(x.title)}</b><label>Status<select name="status">${options(unique([x.status, "Planned", "Pending", "Under review", "Manual", "Paused"]), x.status)}</select></label><button>Update</button></form>`,
        )
        .join("") + "<p>Planning status only. Changes here never connect a service.</p>"
    );
  }
  function report() {
    return Object.entries(audit || {})
      .map(
        ([k, v]) =>
          `<details ${k === "content-sync" ? "open" : ""}><summary>${h(k)}</summary><div class="audit-copy">${h(v)}</div></details>`,
      )
      .join("");
  }
  function ask() {
    return `<p>Local library questions · Rule-based answers with song citations. Only saved records are searched.</p>
   <form data-form="ask"><input type="search" name="question" required aria-label="Question" placeholder="Ask about a date, key, artist’s title or progression"><button>Ask</button></form>
   <div class="controls">${["Which songs use the Axis Loop in D?", "What did we play on Father's Day?", "Which songs have no chart?"].map((q) => button("question", q, q)).join("")}</div><div id="answer" aria-live="polite"></div>`;
  }
  async function answer(question) {
    const target = $("#answer");
    $("[name=question]").value = question;
    const result = await request("/ask", { question });
    if (!target.isConnected || $("[name=question]")?.value !== question) return;
    const list = result.songs.map(byId).filter(Boolean);
    const key = result.basis.some((b) => b.label === "Original key") ? "original_key" : "current_key";
    const basis = result.basis
      .map(({ label, value }) => `<span class="ask-basis">${h(label)}</span>${value ? " " + keep(value) : ""}`)
      .join(" · ");
    target.innerHTML = list.length
      ? `<h2>${list.length} matching songs</h2><p>${basis}</p>${rows(list, (s) =>
          keep([s[key], ...(result.dates[s.id] || [])].filter(Boolean).join(" · ")),
        )}`
      : no("The library does not answer that question.");
  }

  const dirty = () =>
    getDraftFingerprint() !== lastAutosaveFingerprint || !document.querySelector("#draft-notice").hidden;
  async function draft(song, label) {
    if (!dialog.open) return;
    if (dirty() && !confirm("Replace the unsaved editor draft?")) return;
    dialog.close();
    await loadSong({ ...song, id: null });
    setImportReview(label + " · review by ear required");
    document.querySelector("#focus-trap").focus();
    return true;
  }
  // The editor issues this only after successful, explicitly approved Save.
  // These links live in the Director sidecar, never in a preexisting song.
  window.addEventListener("import-reviewed", async ({detail: {id, context}}) => {
    try {
      if (context.job) {
        const latest = (await request()).items.find((item) => item.kind === "jobs" && item.id === context.job);
        if (!latest) throw Error("Import job no longer exists.");
        await update("jobs", {...latest, song: id, status: "Reviewed"});
      }
      if (context.scan) await update("matches", {song: id, name: context.scan});
      await reload();
    } catch (error) {
      showToast("Song saved. Source link failed. " + error.message, "error");
    }
  });

  function combinePages(pages) {
    const result = pages[0];
    const chart = result.chart_json;
    result.row_lead_json ??= result.rowleadjson || {};
    for (const extra of pages.slice(1)) {
      const sectionOffset = chart.sections.length;
      const beatOffset = chart.sections.reduce((n, section) => n +
        section.measures.reduce((count, m) => count + m.beats.length, 0), 0);
      for (const [k, v] of Object.entries(extra.row_lead_json || extra.rowleadjson || {})) {
        const [section, measure] = k.split(":");
        result.row_lead_json[Number(section) + sectionOffset + ":" + measure] = v;
      }
      for (const key of ["onlySpans", "slurs"]) {
        for (const span of extra.chart_json[key] || []) {
          (chart[key] ??= []).push({
            ...span,
            startBeatIndex: beatOffset + span.startBeatIndex,
            endBeatIndex: beatOffset + span.endBeatIndex,
          });
        }
      }
      for (const field of ["title", "title_karen", "category", "key", "current_key", "original_key", "style", "tempo", "instruments"]) {
        if (!result[field] || (field === "title" && result[field] === "Imported Chord Chart"))
          result[field] = extra[field] || result[field];
      }
      chart.sections.push(...extra.chart_json.sections);
    }
    return result;
  }

  async function readSheet(url) {
    const response = await fetch(url);
    if (!response.ok) throw Error("Sheet unavailable. Choose the original on the Import desk.");
    const blob = await response.blob();
    const filename = decodeURIComponent(url.replace(/\/download$/, "").split("/").pop());
    return new File([blob], filename, {type: blob.type});
  }

  async function photos(files, source) {
    if (!files.length) return;
    const owner = page.firstElementChild;
    const pages = [];
    const warnings = [];
    for (const [i, file] of files.entries()) {
      if (!dialog.open || !owner.isConnected) return;
      tell(`Reading page ${i + 1} of ${files.length}…`);
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/import/vision", { method: "POST", body });
      const doc = await res.json();
      if (!res.ok)
        throw Error(
          res.status === 503 && /^Configure /.test(doc.detail)
            ? "No vision provider key configured. " + doc.detail
            : "Page " + (i + 1) + " · " + String(doc.detail || "Vision unavailable.").slice(0, 200),
        );
      if (!doc.chart_json?.sections?.some((s) => s.measures?.length))
        throw Error("No sections found on page " + (i + 1) + ". No draft applied.");
      if (i && doc.chart_json.beatsPerMeasure !== pages[0].chart_json.beatsPerMeasure)
        warnings.push(`Page ${i+1} · Check the meter on every page.`);
      for (const warning of doc.warnings || []) warnings.push(`Page ${i+1} · ${warning}`);
      pages.push(doc);
    }
    if (!dialog.open || !owner.isConnected) return;
    const result = combinePages(pages);
    const match = source && !source.title && !source.song;
    result.importContext = match ? {scan: source.name} : null;
    // Keep warnings out of editable song metadata and the printed output.
    const label = ["Machine-read from a photo", pages.length + (pages.length === 1 ? " page" : " pages")];
    if (match) label.push("Save to match this scan");
    if (await draft(result, label.join(" · ")) && warnings.length) {
      const details = document.createElement("details");
      const heading = document.createElement("summary");
      heading.textContent = "Review warnings · " + warnings.length;
      const list = document.createElement("ol");
      list.translate = false;
      list.style.cssText = "max-height:23vh;overflow:auto;text-align:left;overflow-wrap:anywhere;";
      for (const w of warnings) {
        const item = document.createElement("li");
        item.textContent = w;
        list.append(item);
      }
      details.append(heading, list);
      document.querySelector("#draft-notice").append(details);
    }
  }
  let listening;
  function stemPlayers() {
    if (!listening) return "";
    const {urls, file} = listening;
    return `<h3>Stems · ${keep(file)}</h3><p>Available until another recording is analyzed or this page closes.</p>` +
      urls.map((url, i) => `<div class="asset">${i ? "Percussive stem" : "Harmonic stem"}
        <audio controls preload="metadata" src="${url}" aria-label="${i ? "Percussive stem" : "Harmonic stem"}"></audio>
        <a download="${i ? "percussion" : "harmonic"}.wav" href="${url}">Download</a></div>`).join("");
  }
  async function estimateAudio(file, channel, offset, bpm, beats) {
    // Decode at a low rate for local listening and bounded analysis memory.
    const context = new OfflineAudioContext(2, 1, 11025);
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    if (audio.duration > 600) throw Error("Choose an excerpt up to ten minutes.");
    if (offset >= audio.duration) throw Error("The first beat must be inside the recording.");
    if (audio.numberOfChannels === 1 && channel === "side")
      throw Error("Stereo difference requires a stereo recording.");
    const left = audio.getChannelData(0);
    const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
    const rate = audio.sampleRate;
    const start = Math.round(offset * rate);
    const samples = new Float32Array(audio.length - start);
    for (let i = start; i < left.length; i++) {
      samples[i - start] = channel === "left" ? left[i] : channel === "right" ? right[i] :
        (left[i] + (channel === "side" ? -right[i] : right[i])) / 2;
    }
    const worker = new Worker("/static/listening-worker.js");
    try {
      return await new Promise((resolve, reject) => {
        worker.onmessage = (e) => resolve(e.data);
        worker.onerror = () => reject(Error("The listening tool could not analyze this file."));
        worker.postMessage({samples, rate, bpm, beats}, [samples.buffer]);
      });
    } finally {
      worker.terminate();
    }
  }
  async function openEstimate(estimate, job) {
    const {symbols, bpm, meter} = estimate;
    const beats = Number(meter[0]);
    const measures = symbols.map((symbol) => {
      const slots = Array.from({length: beats}, () => ({}));
      if (symbol) slots[0].chordState = {
        root: symbol[0], flat: symbol.includes("b"), minor: symbol.endsWith("m"),
      };
      return {beats: slots};
    });
    const applied = await draft({
      importContext: job ? {job: job.id} : null,
      tempo: String(bpm),
      chart_json: { beatsPerMeasure: beats, sections: [{ type: "Listening draft", measures }] },
    }, "Listening draft · " + meter + " · chord accuracy poor");
    if (applied && job) {
      await update("jobs", {...job, estimate, status: "Human review"});
      await reload();
    }
  }
  async function audioDraft(fd) {
    const file = fd.get("audio"), bpm = Number(fd.get("bpm")), meter = fd.get("meter");
    const channel = fd.get("channel"), offset = Number(fd.get("offset"));
    const job = items("jobs").find((x) => x.id === fd.get("job"));
    if (job?.estimate && !confirm("Replace this job’s previous listening estimate?")) return;
    const form = $("[data-form=audio]");
    const {symbols, stems} = await estimateAudio(file, channel, offset, bpm, Number(meter[0]));
    if (!form.isConnected || !dialog.open) return;
    if (!symbols.some(Boolean)) throw Error("No clear chord estimates. Try another recording or channel.");
    listening?.urls.forEach((url) => URL.revokeObjectURL(url));
    listening = {file: file.name, urls: stems.map((blob) => URL.createObjectURL(blob))};
    const estimate = {file: file.name, symbols, bpm, meter, channel, offset};
    if (job) await update("jobs", {...job, estimate, status: "Chart draft"});
    if (!form.isConnected || !dialog.open) return;
    await openEstimate(estimate, job);
    if (dialog.open) await refresh();
  }
  async function refresh() {
    await reload();
    const y = page.scrollTop;
    editing = "";
    render();
    page.scrollTop = y;
  }
  function update(kind, object) {
    return request("/items/" + kind, object);
  }
  function remove(id) {
    return request("/items/" + encodeURIComponent(id), null, "DELETE");
  }
  let ordered = [];
  dialog.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "shape") {
      shape = t.value;
      render();
    }
    if (t.id === "sunday") {
      week = t.value;
      editing = "";
      render();
    }
    if (t.id === "spot") {
      spot = t.value;
      searchBoard();
    }
    if (t.name === "pages") {
      ordered = [...t.files];
      showPages();
    }
    if (t.closest("[data-form=melodies]")) brief();
  });
  function showPages() {
    $("#pages").innerHTML = ordered
      .map((file, i) => `<li>${keep(file.name)} ${i ? button("move", "Move earlier", i) : ""}</li>`)
      .join("");
  }
  dialog.addEventListener("input", (e) => {
    if (e.target.id === "find-song")
      $("#song-results").innerHTML = rows(
        data.songs.filter((s) => s.terms.toLowerCase().includes(e.target.value.toLowerCase())),
      );
  });
  dialog.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target,
      kind = f.dataset.form,
      fd = new FormData(f),
      fields = Object.fromEntries(fd);
    const submit = e.submitter;
    if (submit) submit.disabled = true;
    tell("");
    try {
      if (kind === "ask") return await answer(fields.question);
      if (kind === "search") {
        search = fields.q;
        mode = fields.mode;
        spot = "";
        return await searchBoard();
      }
      if (kind === "attached") {
        const pages = Array.from(f.querySelectorAll("select")).filter((el) => el.value)
          .sort((a, b) => Number(a.value) - Number(b.value));
        if (!pages.length) throw Error("Choose at least one page.");
        if (new Set(pages.map((el) => el.value)).size !== pages.length)
          throw Error("Each page needs a different number.");
        const files = await Promise.all(pages.map((el) => readSheet(el.dataset.url)));
        if (f.isConnected) return await photos(files);
        return;
      }
      if (kind === "pages") return await photos(ordered.slice());
      if (kind === "audio") {
        tell("Analyzing locally…");
        return await audioDraft(fd);
      }
      if (kind === "attach") {
        const res = await fetch("/api/songs/" + Number(fields.song) + "/files", { method: "POST", body: fd });
        if (!res.ok) throw Error("Attachment failed.");
        if (+fields.song === state.id) {
          state.fileMetadata = (await res.json()).files.concat(state.fileMetadata || []);
          renderDatabaseSheet();
        }
      } else {
        if (kind === "assignments") fields.date = week;
        if (kind === "melodies" && !/^https:\/\/([a-z0-9-]+\.)*suno\.(com|ai)\//i.test(fields.url))
          throw Error("Enter a Suno link.");
        if (kind === "jobs" && editing) {
          const {song, estimate} = entry();
          Object.assign(fields, {song, estimate});
        }
        if (editing) fields.id = editing;
        await update(kind, fields);
      }
      await refresh();
    } catch (e) {
      tell(e.message);
    } finally {
      if (submit) submit.disabled = false;
    }
  });
  async function click(a, v) {
    switch (a) {
      case "close":
        dialog.close();
        break;
      case "menu":
        dialog.classList.toggle("menu");
        if (dialog.classList.contains("menu")) nav.querySelector(".selected")?.focus();
        break;
      case "go":
        return go(v);
      case "sync":
        return reload(true);
      case "song":
        return go("Anchor", v);
      case "edit":
      case "new":
        if (dirty() && !confirm("Replace unsaved changes in the editor?")) return;
        dialog.close();
        if (a === "new") newSong();
        else await loadSong(+v);
        break;
      case "legacy":
        dialog.close();
        openSongImport();
        break;
      case "profile":
        profile = v;
        render();
        break;
      case "pattern":
        shape = v;
        return go("Patterns");
      case "node":
        spot = v;
        search = "";
        $("[name=q]").value = "";
        return searchBoard();
      case "question":
        return answer(v);
      case "desk":
        desk = v;
        return go("Studio");
      case "assign":
        desk = "Assignments";
        return go("Studio", v);
      case "modify":
        editing = v;
        render();
        (desk === "Import" && view === "Studio" ? $("[data-form=jobs]") : page.querySelector("form"))?.scrollIntoView({ block: "nearest" });
        break;
      case "cancel":
        editing = "";
        render();
        break;
      case "remove":
        if (confirm("Delete this entry?")) {
          await remove(v);
          await refresh();
        }
        break;
      case "mark": {
        const old = marked(focusId, v);
        if (old) await remove(old.id);
        else await update("marks", { song: focusId, title: v });
        return refresh();
      }
      case "earlier":
      case "later": {
        const list = packetList.map((s) => s.id),
          idx = list.indexOf(+v),
          peers = list.filter((id) => praise(byId(id)) === praise(byId(v))),
          to = list.indexOf(peers[peers.indexOf(+v) + (a === "earlier" ? -1 : 1)]);
        if (to < 0 || to >= list.length) return;
        list.splice(to, 0, ...list.splice(idx, 1));
        await update("order", { id: "order-" + week, date: week, songs: list });
        return refresh();
      }
      case "short":
      case "regular":
        return preview([{ id: +v }], a === "short");
      case "packet":
      case "packet-short":
        return preview(
          packetList.map((s) => ({ id: s.id })),
          a === "packet-short",
          true,
        );
      case "performer":
        return preview(
          assignments()
            .filter((x) => x.person === v)
            .map((x) => ({ id: +x.song, role: x.role })),
        );
      case "hymns":
        return preview(weeklyHymns());
      case "select-job": {
        const form = $("[data-form=audio]");
        form.elements.job.value = v;
        form.elements.audio.focus();
        form.scrollIntoView({block: "center"});
        break;
      }
      case "resume-job": {
        const job = items("jobs").find((x) => x.id === v);
        if (job?.estimate && !job.song) return openEstimate(job.estimate, job);
        break;
      }
      case "move":
        ordered.splice(+v - 1, 0, ...ordered.splice(+v, 1));
        showPages();
        break;
      case "original": {
        // A file path or external link is not an uploaded image. Do not read
        // arbitrary URLs or send the library's metadata to a third party.
        if (!confirm("This is a reference only. Select the original on this device to send it to the configured vision provider.")) return;
        const original = document.createElement("input");
        original.type = "file";
        original.accept = "image/png,image/jpeg,image/webp,application/pdf";
        original.onchange = () => photos([...original.files]).catch((e) => tell(e.message));
        original.click();
        break;
      }
      case "photo": {
        if (!confirm("Send this sheet to the configured vision provider for a draft?")) return;
        const source = data.sources.find((s) => v === "/api/director/scan/" + encodeURIComponent(s.name));
        return photos([await readSheet(v)], source);
      }
    }
  }
  dialog.addEventListener("click", (e) => {
    const b = e.target.closest("[data-action]");
    if (b) click(b.dataset.action, b.dataset.value).catch((e) => tell(e.message));
  });
  dialog.addEventListener("close", () => {
    page.replaceChildren();
    document.querySelector("#focus-trap").focus({ preventScroll: true });
  });
})();
