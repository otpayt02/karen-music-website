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
    if (!dialog.open) {
      dialog.showModal();
      dialog.querySelector("header [data-action=close]").focus();
    }
    dialog.classList.remove("menu");
    if (!data) await reload();
    if (!data) return;
    view = v;
    editing = "";
    search = "";
    if (id != null) focusId = +id;
    if (!byId(focusId)) focusId = data.songs[0]?.id;
    if (v === "Audit") audit = await request("/audit");
    render();
    page.scrollTop = 0;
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
    if (view === "Map") searchBoard();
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
        `<div class="measure-line"><b>${h(sec.name)}</b><span translate="no">${Array.from(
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
  <h2>Letter printout</h2><div id="packet-host"></div>
  <h2>Sources</h2>${files(s)}${inventory(s.id)}
  <h2>Vector neighbors</h2><p>${data.model} · 256 dimensions · ${stamp(data.stamp)}</p>
  <details><summary>Vector entry</summary><code translate="no">${s.vector.join(" ")}</code></details>
  ${rows(s.neighbors.map(byId), (o) => o.patterns.filter((k) => s.patterns.includes(k)).length + " shared patterns")}`;
  }
  function files(s) {
    const refs = [...(s.reference_media.videos || []), ...(s.reference_media.images || [])];
    return (
      [...s.file_metadata, ...refs]
        .filter((f) => f && typeof f === "object")
        .map((f) => {
          const url = f.url || "",
            file = f.filename || f.name || url;
          const audio = /\.(mp3|wav|m4a|ogg|flac)$/i.test(file) || f.mime_type?.startsWith("audio/");
          return `<div class="asset">${link(url, file)} <small>${h(f.kind || "Reference")} · ${h(f.role || "Song library")}${url ? "" : " · Reference only — file unavailable"}</small>
    ${audio && url.startsWith("/api/songs/") ? `<audio controls preload="none" src="${h(url)}"></audio>` : ""}
    ${/\.(png|jpe?g|webp)$/i.test(file) && url.startsWith("/api/songs/") ? button("photo", "Build the chart from this photo", url) : ""}</div>`;
        })
        .join("") || no("No attached files.")
    );
  }
  function inventory(id) {
    return data.sources
      .filter((s) => !id || s.song === id)
      .map(
        (
          s,
        ) => `<div class="asset">${s.local ? linkScan(s) : keep(s.name)} <small>Drive inventory · ${s.local ? "Local scan" : "File pending"} · ${s.song ? "Title match" : h(s.title || "Unmatched")}</small>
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
   ${week && week < data.today ? '<p class="caution">Latest recorded Sunday — dates need updating</p>' : ""}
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
      body = "<p>Church-written music · Agentic song generation is planned.</p>" + action("new", "New Song");
    if (desk === "Import")
      body = `<h3>Sheet music</h3><p>Select photos or PDF pages in order. The configured vision provider will receive them. Check the returned notation by ear before saving.</p>
   <form data-form="pages"><label>Pages in reading order<input name="pages" required type="file" accept="image/png,image/jpeg,image/webp,application/pdf" multiple></label><ol id="pages"></ol><button>Build the chart from this photo</button></form>
   <h3>Internet import jobs</h3><p>Audio → chords → stems → chart draft → human review → library. Plumbing works, chord accuracy poor — review by ear required. Record the link and supply a permitted local audio file or stem. Job status never saves a song.</p>
   ${form("jobs", input("Job name", "title", x.title) + input("Source URL", "url", x.url, "url") + `<label>Stage<select name="status">${options(["Audio", "Chords", "Stems", "Chart draft", "Human review", "Reviewed"], x.status)}</select></label>`)}
   ${cards("jobs")}
   <form data-form="audio"><label>Job<select name="job"><option value="">Local recording</option>${items(
     "jobs",
   )
     .map((j) => `<option value="${h(j.id)}">${h(j.title)}</option>`)
     .join("")}</select></label>
   <label>Audio or isolated stem<input name="audio" type="file" accept="audio/*" required></label>
   <label>Estimated BPM<input type="number" name="bpm" min="30" max="240" value="90" required></label>
   <label>Listening channel<select name="channel"><option value="mid">Center mix</option><option value="side">Stereo difference</option><option value="left">Left channel</option><option value="right">Right channel</option></select></label>
   <p>Channel mixes can help isolate parts. They do not separate individual instruments.</p>
   <button>Build a listening draft</button></form>
   ${button("legacy", "Review JSON, ChordPro or text")}`;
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
  function answer(question) {
    $("[name=question]").value = question;
    const q = question.toLowerCase().replace(/[’']/g, "");
    const key = /\b(?:in|key(?: of)?)\s+([a-g](?:b|#)?)(?!\w)/.exec(q)?.[1];
    const date = /\d{4}-\d\d-\d\d/.exec(q)?.[0];
    const pat = Object.values(data.patterns).find((p) =>
      q.includes(p.name.toLowerCase().replace(/^the /, "")),
    );
    let list = data.songs,
      basis = [];
    if (/fathers day/.test(q)) {
      list = list.filter((s) =>
        s.performed_dates.some(
          (d) =>
            sunday(d) &&
            /-06-(1[5-9]|2[01])$/.test(d) &&
            (!q.match(/\b20\d\d\b/) || q.includes(d.slice(0, 4))),
        ),
      );
      basis.push("Recorded performances on the third Sunday in June");
    }
    if (key) {
      list = list.filter((s) => s.current_key.toLowerCase() === key);
      basis.push("Key " + key.toUpperCase());
    }
    if (date) {
      list = list.filter((s) =>
        /play|perform/.test(q) ? s.performed_dates.includes(date) : dates(s).includes(date),
      );
      basis.push(date);
    }
    if (pat) {
      list = list.filter((s) => s.patterns.includes(pat.shape));
      basis.push(pat.name);
    }
    if (/axis loop/.test(q) && !pat) list = [];
    if (/no chart|without (a )?chart/.test(q)) {
      list = list.filter((s) => !s.form.length);
      basis.push("No chart yet");
    }
    if (!basis.length) {
      const tokens = q
        .split(/\W+/)
        .filter(
          (t) =>
            t.length > 2 &&
            ![
              "the",
              "what",
              "find",
              "with",
              "show",
              "which",
              "songs",
              "are",
              "song",
              "have",
              "for",
              "about",
              "use",
              "using",
            ].includes(t),
        );
      list = list.filter((s) => tokens.length && tokens.every((t) => s.terms.toLowerCase().includes(t)));
      basis.push("Matching library terms");
    }
    $("#answer").innerHTML = list.length
      ? `<h2>${list.length} matching songs</h2><p>${h(basis.join(" · "))}</p>${rows(list, (s) => keep([s.current_key, ...s.performed_dates].join(" · ")))}`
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
  }
  async function photos(files) {
    if (!files.length) return;
    const pages = [];
    for (const [i, file] of files.entries()) {
      tell(`Reading page ${i + 1} of ${files.length}…`);
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/import/vision", { method: "POST", body });
      const doc = await res.json();
      if (!res.ok)
        throw Error(
          res.status === 503
            ? "Vision unavailable. Check the configured provider and key. " + String(doc.detail).slice(0, 150)
            : doc.detail,
        );
      if (!doc.chart_json?.sections?.length)
        throw Error("No sections found on page " + (i + 1) + ". No draft applied.");
      pages.push(doc);
    }
    const result = pages[0];
    for (const extra of pages.slice(1)) {
      const offset = result.chart_json.sections.length;
      for (const [k, v] of Object.entries(extra.row_lead_json || {})) {
        const [a, b] = k.split(":");
        (result.row_lead_json ??= {})[Number(a) + offset + ":" + b] = v;
      }
      result.chart_json.sections.push(...extra.chart_json.sections);
    }
    await draft(result, "Machine-read from a photo · " + pages.length + " pages");
  }
  function prepareAudio(buffer, bpm, channel) {
    const rate = buffer.sampleRate,
      len = Math.round((rate * 240) / bpm),
      source = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : source;
    if (buffer.numberOfChannels === 1 && channel === "side")
      throw Error("Stereo difference requires a stereo recording.");
    const notes = "C Db D Eb E F Gb G Ab A Bb B".split(" ");
    const measures = [];
    // Project short, windowed samples onto equal-tempered pitches. This is
    // deliberately a coarse listening aid, not an automatic transcription.
    for (let start = 0; start < source.length; start += len) {
      const powers = Array(12).fill(0);
      for (let midi = 36; midi < 84; midi++) {
        const step = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / rate;
        const w = 2 * Math.cos(step);
        for (let b = 0; b < 4; b++) {
          let x = 0,
            y = 0;
          const at = start + Math.floor((len * b) / 4),
            size = Math.min(4096, source.length - at);
          for (let j = 0; j < size; j++) {
            const l = source[at + j],
              r = right[at + j];
            const sample =
              channel === "side"
                ? (l - r) * 0.5
                : channel === "left"
                  ? l
                  : channel === "right"
                    ? r
                    : (l + r) * 0.5;
            const z = sample * (0.5 - 0.5 * Math.cos((2 * Math.PI * j) / size)) + w * x - y;
            y = x;
            x = z;
          }
          powers[midi % 12] += Math.sqrt(Math.max(0, x * x + y * y - w * x * y));
        }
      }
      let best = 0,
        chordState = {};
      for (const [root, n] of notes.entries())
        for (const minor of [true, false]) {
          const score =
            powers[root] + 0.85 * powers[(root + (minor ? 3 : 4)) % 12] + 0.75 * powers[(root + 7) % 12];
          if (score > best) {
            best = score;
            chordState = { root: n[0], flat: n.endsWith("b"), minor };
          }
        }
      measures.push({ beats: [{ chordState }, {}, {}, {}] });
    }
    return {
      tempo: String(bpm),
      chart_json: { beatsPerMeasure: 4, sections: [{ type: "Listening draft", measures }] },
    };
  }
  async function audioDraft(fd) {
    const ctx = new AudioContext();
    let audio;
    try {
      audio = await ctx.decodeAudioData(await fd.get("audio").arrayBuffer());
    } finally {
      await ctx.close();
    }
    if (audio.duration > 600) throw Error("Choose an excerpt up to ten minutes.");
    const song = prepareAudio(audio, Number(fd.get("bpm")), fd.get("channel"));
    const job = items("jobs").find((x) => x.id === fd.get("job"));
    if (job) {
      await request("/items/jobs", { ...job, status: "Human review" });
      await reload();
    }
    await draft(song, "Listening draft · 4/4 estimate · chord accuracy poor");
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
      .map((file, i) => `<li>${keep(file.name)} ${i ? button("move", "↑", i) : ""}</li>`)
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
      if (kind === "ask") return answer(fields.question);
      if (kind === "search") {
        search = fields.q;
        mode = fields.mode;
        spot = "";
        return await searchBoard();
      }
      if (kind === "pages") return await photos(ordered);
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
        answer(v);
        break;
      case "desk":
        desk = v;
        return go("Studio");
      case "assign":
        desk = "Assignments";
        return go("Studio", v);
      case "modify":
        editing = v;
        render();
        page.querySelector("form")?.scrollIntoView({ block: "nearest" });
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
      case "move":
        ordered.splice(+v - 1, 0, ...ordered.splice(+v, 1));
        showPages();
        break;
      case "photo": {
        if (!confirm("Send this photo to the configured vision provider for a draft?")) return;
        const r = await fetch(v);
        if (!r.ok) throw Error("Photo unavailable. Choose the original on the Import desk.");
        const blob = await r.blob();
        return photos([
          new File(
            [blob],
            decodeURIComponent(
              v
                .replace(/\/download$/, "")
                .split("/")
                .pop(),
            ),
            { type: blob.type },
          ),
        ]);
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
