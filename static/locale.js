// Restrict runtime translation to UI labels. Never send library text to a service.
(() => {
  if (window.packetMode) return;
  const vocab = window.directorTerms,
    words = new Map(vocab.map((t) => [t.en.toLowerCase(), t]));
  const pickers = [],
    selections = ["en", "th", "my", "th+my", "en+th+my"];
  let mode = localStorage.getItem("director-language") || "en";
  if (!selections.includes(mode)) mode = "en";
  let cache = {};
  try {
    cache = JSON.parse(localStorage.getItem("director-labels") || "{}");
  } catch {}
  const source = new WeakMap(),
    dyn = new Set(),
    engines = {};
  const chrome = document.getElementById("edition-tools");
  const label = document.createElement("span");
  label.id = "mt-flag";
  label.textContent = "MT · unreviewed";
  label.translate = false;
  chrome.prepend(label);
  function picker(where) {
    const wrap = document.createElement("label");
    wrap.className = "mt-picker";
    wrap.translate = false;
    wrap.innerHTML = `<span>Interface · MT · unreviewed</span><select aria-label="Interface language · MT · unreviewed">${["English", "ไทย", "မြန်မာ", "ไทย + မြန်မာ", "EN + ไทย + မြန်မာ"].map((l, i) => `<option value="${selections[i]}">${l}</option>`).join("")}</select>`;
    const select = wrap.querySelector("select");
    select.value = mode;
    pickers.push(select);
    select.onkeydown = (e) => e.stopPropagation();
    select.onchange = () => {
      if (where.closest("#lang-picker-overlay")) setLanguage("english");
      else if (currentLang === "karen") setLanguage("english");
      apply(select.value);
    };
    if (where.closest("#lang-picker-overlay") && mode !== "en") {
      const resume = document.createElement("button");
      resume.type = "button";
      resume.className = "mt-resume";
      resume.textContent = "Continue";
      resume.onclick = () => {
        setLanguage("english");
        apply(select.value);
      };
      wrap.append(resume);
    }
    where.append(wrap);
  }
  picker(document.querySelector(".lang-picker-card"));
  picker(document.querySelector("#settings-panel"));
  const ledgerRows = () =>
    vocab
      .map(
        (t) =>
          `<tr><td>${t.en}</td><td>${t.ksw ? '<i lang="ksw">' + t.ksw + "</i><small>unapproved</small>" : "needs pair"}</td><td lang="th">${t.th}<small>MT · unreviewed</small></td><td lang="my">${t.my}<small>MT · unreviewed</small></td></tr>`,
      )
      .join("");
  window.musicLedger = () =>
    `<div translate="no" id="ledger"><p>19 sourced pairs · koamerica.org · No human approvals. ${vocab.length} interface entries. Device translation depends on language availability. Missing labels remain in English.</p><div id="mode-slot"></div><input type="search" id="word-search" placeholder="Find a word" aria-label="Filter ledger"><table><thead><tr><th>English</th><th>S’gaw Karen</th><th>Thai</th><th>Burmese</th></tr></thead><tbody>${ledgerRows()}</tbody></table></div>`;
  document.addEventListener("input", (e) => {
    if (e.target.id === "word-search")
      document
        .querySelectorAll("#ledger tbody tr")
        .forEach((r) => (r.hidden = !r.textContent.toLowerCase().includes(e.target.value.toLowerCase())));
  });
  const skip =
    '[translate=no],script,style,textarea,code,kbd,svg,pre,#lang-picker-overlay,#lang-toggle,#beat-keys,#print-batch,#translation-queue-list,.paper-key-value option:not([value=""]),.instrument-summary,.database-song-row,.song-item,.database-meta-grid strong,.database-file-item,#database-active-title,#database-active-meta,#database-notes-preview,#lyrics-title-english,#lyrics-title-karen,#lyrics-meta,.section,.beat,.lead-row,.lyrics-section-title-input,#karen-keyboard,.guide-grid dt,.audit-copy,.orbit,.track,.measure-line,.form-map,.change,.mt-picker,#atlas-status,.paper-footer,.record span';
  function skipText(s) {
    return !s || !/[a-z]{2}/i.test(s) || /[\u1000-\u109f\u0e00-\u0e7f]|https?:|[${}]/.test(s);
  }
  function render(s) {
    if (mode === "en" || currentLang === "karen" || skipText(s)) return s;
    const middle = s.trim(),
      q = middle.toLowerCase(),
      v = words.get(q) || cache[q];
    if (v)
      return s.replace(
        middle,
        mode
          .split("+")
          .map((k) => (k === "en" ? middle : v[k] || middle))
          .join(" / "),
      );
    if (!s.includes(" ")) return s;
    return s.replace(
      /\b(?:songs|song|assignments|measures|sections|status|add|edit|piano|next|key|category|tempo|files|search|notes|performed|group|instruments|style|lyrics|print|chart|director|axis loop|the climbing cadence|the two-five home|the three-chord drive|the dominant loop)\b/gi,
      (x) => (words.has(x.toLowerCase()) ? render(x) : x),
    );
  }
  function paint(el, key) {
    const old = source.get(el) || {},
      value = key === "text" ? el.data : el.getAttribute(key);
    if (value == null) return;
    const base = old[key]?.result === value ? old[key].base : value;
    if (skipText(base)) return;
    const result = render(base);
    if (base === result && base === value) return;
    if (value !== result) {
      if (key === "text") el.data = result;
      else el.setAttribute(key, result);
    }
    old[key] = { base, result };
    source.set(el, old);
  }
  function refresh(root = document.body) {
    if (!root) return;
    const slot = document.getElementById("mode-slot");
    if (slot && !slot.children.length) picker(slot);
    if (mode === "en" && !document.body.hasAttribute("data-mt")) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (!parent || parent.closest(skip) || !n.data.trim()) continue;
      if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) continue;
      paint(n, "text");
    }
    root.querySelectorAll("[placeholder],[title],[aria-label]").forEach((el) => {
      if (el.closest("[translate=no],#print-batch,#beat-keys,.section,.database-song-row,.song-item")) return;
      for (const attr of ["placeholder", "title", "aria-label"]) paint(el, attr);
    });
  }
  window.refreshMusicLocale = () => refresh();
  async function acquire(lang) {
    if (!("Translator" in window)) return;
    try {
      const opts = { sourceLanguage: "en", targetLanguage: lang };
      if ((await Translator.availability(opts)) === "unavailable") return;
      const engine = (engines[lang] ??= await Translator.create(opts));
      // The source catalog is UI-only, never read values from song fields.
      for (const s of uniqueLabels()) {
        const q = s.toLowerCase();
        if (mode === "en") break;
        if (words.has(q) || cache[q]?.[lang] || dyn.has(q + lang)) continue;
        dyn.add(q + lang);
        const translated = await engine.translate(s);
        (cache[q] ??= {})[lang] = translated;
      }
      localStorage.setItem("director-labels", JSON.stringify(cache));
      refresh();
    } catch {
      /* The packaged glossary is still available offline. */
    }
  }
  function uniqueLabels() {
    return Array.from(
      new Set(Object.values(TRANSLATIONS.english).filter((s) => typeof s === "string" && !skipText(s))),
    );
  }
  function apply(value) {
    mode = value;
    localStorage.setItem("director-language", mode);
    if (mode !== "en") document.body.dataset.mt = mode;
    for (let i = pickers.length - 1; i >= 0; i--) {
      if (!pickers[i].isConnected) pickers.splice(i, 1);
      else pickers[i].value = mode;
    }
    refresh();
    if (mode === "en") delete document.body.dataset.mt;
    else
      mode
        .split("+")
        .filter((k) => k !== "en")
        .forEach(acquire);
  }
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.target.closest(".mt-picker")) e.stopImmediatePropagation();
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("#lang-btn-english,#lang-btn-karen,#lang-toggle")) apply("en");
    },
    true,
  );
  let frame = 0;
  const observer = new MutationObserver(() => {
    if (mode === "en" || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      refresh();
    });
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["placeholder", "title"],
  });
  apply(mode);
})();
