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
    dynamic = new Map(),
    catalog = new Set(),
    engines = {};
  // One policy for device-cached labels, compound labels, and changing counts.
  // Never persist interpolated values such as dates, names or filenames.
  const keyOf = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const phraseRE = new RegExp(
    "(?<![a-z])(?:" +
      Array.from(words.keys())
        .filter((s) => s.length > 1 && s.length < 96)
        .sort((a, b) => b.length - a.length)
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|") +
      ")(?![a-z])",
    "gi",
  );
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
  const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const ledgerRows = () =>
    vocab
      .map(
        (t) =>
          `<tr><td>${escape(t.en)}</td><td>${t.ksw ? '<i lang="ksw">' + t.ksw + "</i><small>unapproved</small>" : "needs pair"}</td><td lang="th">${escape(t.th)}<small>MT · unreviewed</small></td><td lang="my">${escape(t.my)}<small>MT · unreviewed</small></td></tr>`,
      )
      .join("");
  window.musicLedger = () =>
    `<div translate="no" id="ledger"><p translate="yes">19 sourced pairs · koamerica.org · No human approvals. ${vocab.length} interface entries.</p><div id="mode-slot"></div><input type="search" id="word-search" translate="yes" placeholder="Find a word" aria-label="Filter ledger"><table><thead><tr><th>English</th><th>S’gaw Karen</th><th>Thai</th><th>Burmese</th></tr></thead><tbody>${ledgerRows()}</tbody></table></div>`;
  document.addEventListener("input", (e) => {
    if (e.target.id === "word-search")
      document
        .querySelectorAll("#ledger tbody tr")
        .forEach((r) => (r.hidden = !r.textContent.toLowerCase().includes(e.target.value.toLowerCase())));
  });
  // A screen reader label or placeholder is UI. An input's value, score, timing
  // syllable or library result is never a source of machine translations.
  const protectedText = [
    "script", "style", "textarea", "code", "kbd", "svg", "pre", "datalist",
    "#lang-picker-overlay", "#lang-toggle", "#beat-keys", "#print-batch", "#preview-content",
    "#translation-queue-list", "#songKey option:not([value=''])", ".paper-key-value option:not([value=''])",
    "#songTransposeTarget option:not([value='']):not([value='__ORIGINAL__'])",
    ".database-song-title", ".database-song-snippet", ".song-item strong", ".database-meta-grid strong",
    ".database-file-meta", ".database-file-name", ".database-file-link", "#database-active-title",
    "#lyrics-title-english", "#lyrics-title-karen", ".lyrics-timing-row", ".lyrics-section-title-input",
    ".section", ".beat", ".lead-row", "#karenKeyboard", "#karen-focus-preview",
    ".guide-grid dt", ".audit-copy", ".track", ".mt-picker", ".paper-footer",
    "#preview-font-select", "#preview-title-font-select", "#song-import-warnings", ".folio",
    "#pages", "#ledger table", ".asset a", "#brief",
  ].join(",");
  const attributes = ["placeholder", "title", "aria-label", "alt"];
  function skipText(s) {
    return !s || !/[a-z]{2}/i.test(s) || /[\u1000-\u109f\u0e00-\u0e7f]|https?:|[$\{\}]/.test(s);
  }
  const remembered = (node, name = "text") => source.get(node)?.[name];
  function render(s) {
    if (mode === "en" || currentLang === "karen" || skipText(s)) return s;
    const middle = s.trim();
    const key = keyOf(middle);
    const term = words.get(key) || cache[key];
    const translated = mode.split("+").map((lang) => {
      if (lang === "en") return middle;
      if (term?.[lang]) return term[lang];
      // On devices without a language model, compose changing labels from
      // known phrases. Numbers, chord symbols and key names are copied as-is.
      return middle.replace(phraseRE, (part) => words.get(keyOf(part))?.[lang] || part);
    });
    return s.replace(middle, () => [...new Set(translated)].join(" / "));
  }
  window.translateUI = render;

  // Some old controls build mixed text nodes instead of separate label/value
  // nodes. Translate only their UI prefix, never the rest of the string.
  function textFor(parent, text) {
    if (parent.matches("#spot option,.orbit strong,[data-action=node],button[data-action=performer]")) {
      const parts = text.split(" · ");
      const type = parts.shift();
      if (!parts.length) return text;
      if (["Category", "Pattern", "Instrument"].includes(type)) return render(text);
      return render(type) + " · " + parts.join(" · ");
    }
    if (parent.matches("#database-notes-preview")) {
      return document.querySelector("#karenText").value.trim() ? text : render(text);
    }
    if (parent.matches(".database-song-meta,#database-active-meta,.song-item small,#lyrics-meta")) {
      // A metadata summary can include free-form style and title text, so
      // replace only enumerated categories or the Key prefix, never the rest.
      const values = Array.from(document.getElementById("songCategory").options, (o) => o.value).filter(Boolean);
      return text.split(" / ").map((part) =>
        values.includes(part) ? render(part) : part.replace(/^Key (?=[A-G][b#]?$)/, render("Key") + " "),
      ).join(" / ");
    }
    if (parent.matches(".facts dd span[translate=no]")) {
      const dt = parent.parentElement.previousElementSibling?.firstChild;
      const name = remembered(dt)?.base || dt?.data;
      return ["Category", "Where played", "Instruments"].includes(name) ? render(text) : text;
    }
    if (parent.matches(".record span[translate=no]")) {
      // Only the seven initial task descriptions, not any other typed data.
      const isSeed = /^(Connect Google Photos|Connect a hymnal source|Deploy Vercel|Wire XAir|Human review of Thai|Approve the S'gaw|Review imported-song)/.test(text);
      return isSeed && words.has(keyOf(text)) ? render(text) : text;
    }
    return render(text);
  }

  function paint(el, key) {
    const isText = key === "text";
    const parent = isText ? el.parentElement : el;
    const old = source.get(el) || {};
    const value = isText ? el.data : el.getAttribute(key);
    if (value == null || !parent) return;
    const base = old[key]?.result === value ? old[key].base : value;
    if (!/[A-Za-z]{2}/.test(base)) return;
    const result = isText ? textFor(parent, base) : render(base);
    if (base === result && base === value) return;
    old[key] = { base, result };
    source.set(el, old);
    if (value !== result) {
      if (isText) el.data = result;
      else el.setAttribute(key, result);
    }
  }
  function eligible(parent) {
    if (parent.closest(protectedText)) return false;
    if (parent.matches("option:not([value])")) return false;
    if (parent.matches('#spot option,.orbit strong,.facts dd span[translate=no],.record span[translate=no],select[name=song] option[value=""]')) return true;
    return parent.closest("[translate]")?.getAttribute("translate") !== "no";
  }
  function refresh(root = document.body) {
    if (!root || !root.isConnected) return;
    const slot = document.getElementById("mode-slot");
    if (slot && !slot.children.length) picker(slot);
    if (mode === "en" && !document.body.hasAttribute("data-mt")) return;
    if (root.nodeType === Node.TEXT_NODE) {
      if (root.parentElement && eligible(root.parentElement)) paint(root, "text");
      return;
    }
    if (!(root instanceof Element) || root.closest("#ledger table")) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === Node.ELEMENT_NODE) {
          if (n.matches("#ledger table,#print-batch,#preview-content,script,style")) return NodeFilter.FILTER_REJECT;
          return NodeFilter.FILTER_SKIP;
        }
        return (remembered(n) || /[a-z]{2}/i.test(n.data)) && eligible(n.parentElement)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    let n;
    while ((n = walker.nextNode())) paint(n, "text");
    for (const el of [root, ...root.querySelectorAll("[placeholder],[title],[aria-label],[alt]")]) {
      if (el.closest("#print-batch,#preview-content,#beat-keys,.database-song-row,.song-item,.mt-picker,[translate=no]") && !el.matches("[translate=yes]")) continue;
      for (const attr of attributes) if (el.hasAttribute(attr)) paint(el, attr);
    }
  }
  window.refreshMusicLocale = () => refresh();

  // Browser translation is an optional on-device supplement to the packaged
  // vocabulary. The only inputs are English UI catalog entries, never arbitrary
  // DOM or database strings. Late additions can opt in via data-ui-label.
  async function acquire(lang) {
    if (!("Translator" in window)) return;
    try {
      const opts = { sourceLanguage: "en", targetLanguage: lang };
      if ((await Translator.availability(opts)) === "unavailable") return;
      const engine = await (engines[lang] ??= Translator.create(opts));
      for (const s of catalog) {
        const q = keyOf(s);
        if (mode === "en") break;
        if (skipText(s) || words.has(q) || cache[q]?.[lang] || dynamic.has(q + lang)) continue;
        dynamic.set(q + lang, true);
        try {
          const translated = await engine.translate(s);
          if (typeof translated === "string" && translated !== s) {
            (cache[q] ??= {})[lang] = translated;
            localStorage.setItem("director-labels", JSON.stringify(cache));
          }
        } finally {
          dynamic.delete(q + lang);
        }
      }
      refresh();
    } catch {
      delete engines[lang];
    }
  }
  function updateCatalog() {
    const previous = catalog.size;
    for (const value of Object.values(TRANSLATIONS.english)) {
      if (typeof value === "string" && !skipText(value)) catalog.add(value);
    }
    document.querySelectorAll("[data-ui-label]").forEach((el) => catalog.add(el.dataset.uiLabel));
    if (catalog.size > previous || !engines[mode]) {
      mode.split("+").filter((k) => k !== "en").forEach(acquire);
    }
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
    else updateCatalog();
  }
  document.addEventListener("keydown", (e) => {
    if (e.target.closest(".mt-picker")) e.stopImmediatePropagation();
    else if (e.key === "Enter" && e.target.closest("#lang-picker-overlay")) apply("en");
  }, true);
  document.addEventListener("click", (e) => {
    if (e.target.closest("#lang-btn-english,#lang-btn-karen,#lang-toggle")) apply("en");
  }, true);

  // Repaint only newly rendered controls. A beat edit must never traverse a
  // thousand ledger rows, or bounce an observer through its own text updates.
  const pending = new Set();
  let frame = 0;
  const observer = new MutationObserver((changes) => {
    if (mode === "en") return;
    for (const change of changes) {
      if (change.type === "childList") {
        for (const node of change.addedNodes) pending.add(node);
      } else {
        const attr = change.attributeName || "text";
        const value = attr === "text" ? change.target.data : change.target.getAttribute(attr);
        if (remembered(change.target, attr)?.result !== value) pending.add(change.target);
      }
    }
    if (!pending.size || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      let newLabel = false;
      for (const el of pending) {
        refresh(el);
        if (el.nodeType === Node.ELEMENT_NODE && (el.hasAttribute("data-ui-label") || el.querySelector("[data-ui-label]"))) newLabel = true;
      }
      pending.clear();
      if (newLabel) updateCatalog();
    });
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...attributes, "data-ui-label"],
  });
  apply(mode);
})();
