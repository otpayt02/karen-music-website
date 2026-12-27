"""Local score analysis. Only the Director sidecar is writable here."""

from collections import Counter, defaultdict
from contextlib import closing
from datetime import date, datetime, timezone
from itertools import zip_longest
from pathlib import Path
from threading import RLock
import json
import math
import re
import sqlite3
import uuid
import zlib

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

NAMES = {
    "ii V I": ("The Two-Five Home", "cadence"),
    "IV V I": ("The Climbing Cadence", "climb"),
    "I IV V": ("The Three-Chord Drive", "climb"),
    "V I V": ("The Dominant Loop", "loop"),
    "I V vi IV": ("Axis Loop", "cycle"),
    "vi IV I V": ("Minor Axis", "cycle"),
    "I V IV": ("The Subdominant Turn", "turn"),
    "IV I V": ("The Open Fifth", "turn"),
    "I IV I": ("The Plagal Return", "loop"),
    "I V I": ("The Tonic Return", "loop"),
}
DEGREES = "I bII II bIII III IV #IV V bVI VI bVII VII".split()
NOTES = "C Db D Eb E F Gb G Ab A Bb B".split()
MODEL = "Local field-weighted character 2–4 gram · signed CRC32 · L2"
SOURCES = {
    "move_your_boat_sheet.jpg": "Youth Move Your Boat Print",
    "uh_lwuh_maw_guh_hpaw_sheet.JPEG": "",
    "idk_1_sheet.jpg": "",
    "good_song.pdf": "Good Song",
    "karen_childrens_father_song.pdf": "Karen Childrens Father Song",
    "love_story_bridal.pdf": "Love Story",
    "1_saw_moo_gay.pdf": "1 Saw Moo Gay",
    "saw_gay_1.pdf": "1 Saw Moo Gay",
    "saw_gay_1.json": "1 Saw Moo Gay",
    "karen-music-library-export.json": "19-song live capture",
    "Dec 5 2026 recording": "Recording",
    "SMG Band USB recording": "Recording",
}
TASKS = [
    "Connect Google Photos",
    "Connect a hymnal source",
    "Deploy Vercel + Cloudflare only after separate approval",
    "Wire XAir 18 remote control",
    "Human review of Thai/Burmese MT",
    "Approve the S'gaw Karen ledger pairs",
    "Review imported-song chord drafts by ear",
]
SYSTEMS = {
    "Karen Music Director": "This site",
    "Google Drive": "Source inventory only",
    "Google Photos": "pending (not connected)",
    "Vercel frontend": "Planned",
    "Cloudflare Worker + D1 + R2": "Planned",
    "Suno": "Manual desk only",
    "XAir 18": "Presets only · remote control planned, not wired",
}
ROOT = Path(__file__).resolve().parent


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def vector(text):
    value = " " + " ".join(text.casefold().split()) + " "
    v = [0] * 256
    for n in range(2, 5):
        for i in range(len(value) - n + 1):
            h = zlib.crc32(value[i : i + n].encode())
            v[h % 256] += 1 if h & 256 else -1
    return unit_vector(v)


def unit_vector(components):
    norm = math.sqrt(sum(x * x for x in components)) or 1
    return [round(x / norm, 6) for x in components]


def song_vector(song):
    # Normalize each field first. Otherwise repeated attacks in a long score
    # swamp titles, instruments and the names people actually search for.
    fields = [
        (3, song["title"]),
        (3, song["title_karen"]),
        (2, song["category"]),
        (2, song["style"]),
        (1.4, "Key " + song["current_key"] if song["current_key"] else ""),
        (1, song["instruments"]),
        (1, song["notes"]),
        (1, song["group"]),
        (1.2, " ".join(str(t) for t in song["tags_json"])),
        (1, song["ending"] if song["form"] else ""),
        (0.6, " ".join(f["name"] for f in song["form"])),
        (1, " ".join(song["chords"])),
        (0.8, " ".join(n["degree"] for f in song["form"] for n in f["events"])),
    ]
    fields.extend((1.6, NAMES[k][0]) for k in song["patterns"] if k in NAMES)
    result = [0] * 256
    for weight, value in fields:
        if value:
            for i, component in enumerate(vector(str(value))):
                result[i] += weight * component
    return unit_vector(result) if any(result) else vector(song["ending"])


def pitch(text):
    m = re.fullmatch(r"([A-G])([b♭#♯]?)", str(text).strip(), re.I)
    if m:
        return (
            NOTES.index(m[1].upper()) + {"b": -1, "♭": -1, "#": 1, "♯": 1}.get(m[2].lower(), 0)
        ) % 12


def mapping(value):
    return value if isinstance(value, dict) else {}


def sequence(value):
    return value if isinstance(value, list) else []


def lead_beats(measure, row, pickup):
    """Map lead cells to attacks using the editor's per-beat subdivisions."""
    count = len(sequence(measure.get("beats")))
    fallback = 6 if pickup else count if count in (3, 6) else 4
    choices = ("1", "2", "3", "4", "5", "6") if pickup else ("3", "4", "6")

    def width(value, default):
        return int(value) if str(value) in choices else default

    default = width(row.get("slots"), fallback)
    widths = sequence(row.get("slotsByBeat"))
    columns = {
        int(str(cell).split(":")[1])
        for cell, note in mapping(row.get("cells")).items()
        if re.fullmatch(r"(?:up|base|down):[0-9]{1,5}", str(cell))
        and re.fullmatch(r"[1-7]", str(note))
    }
    pos = 0
    for index in range(count):
        end = pos + (width(widths[index], default) if index < len(widths) else default)
        if any(pos <= col < end for col in columns):
            yield index
        pos = end


def events(section, key, rows=None, section_index=0):
    # Measure zero is the editor's optional one-beat pickup (rowLead index -1).
    rows = mapping(rows)
    measures = [section.get("preMeasure"), *sequence(section.get("measures"))]
    for number, measure in enumerate(measures):
        measure = mapping(measure)
        row = mapping(rows.get(f"{section_index}:{number - 1}"))
        lead = set(lead_beats(measure, row, number == 0)) if row else set()
        for pos, beat in enumerate(sequence(measure.get("beats")), 1):
            beat = mapping(beat)
            cs = mapping(beat.get("chordState"))
            root = str(cs.get("root") or "").strip()
            if len(root) == 1:
                root += "b" if cs.get("flat") else "#" if cs.get("sharp") else ""
            note = pitch(root)
            if note is None:
                continue
            degree = DEGREES[(note - key) % 12] if key is not None else ""
            if cs.get("minor"):
                degree = degree.lower()
            name = (
                root
                + ("m" if cs.get("minor") else "")
                + ("△" if cs.get("triangle") else "")
                + ("7" if cs.get("seven") else "")
                + str(cs.get("quality") or "")
            )
            if beat.get("bass"):
                name += "/" + str(beat["bass"])
            yield dict(
                chord=name,
                degree=degree,
                measure=number,
                beat=pos,
                lead=pos - 1 in lead or any(sequence(beat.get("lead"))),
            )


def describe(shape):
    if shape in NAMES:
        return NAMES[shape]
    degrees = shape.split()
    last = degrees[-1]
    if degrees[0] == last:
        label, kind = "Return to " + last, "loop"
    elif last in ("I", "i"):
        label, kind = {
            "V": ("Dominant to tonic", "cadence"),
            "IV": ("Plagal close", "cadence"),
            "iv": ("Minor plagal close", "cadence"),
        }.get(degrees[-2], ("Tonic arrival", "arrival"))
    elif degrees[-2:] == ["V", "vi"]:
        label, kind = "Deceptive turn", "turn"
    elif degrees[-2] == last:
        label, kind = "Repeated " + last, "repeat"
    elif last == "V":
        label, kind = "Dominant arrival", "arrival"
    else:
        label, kind = "Turn to " + last, "turn"
    return label + " · " + "–".join(degrees), kind


def recording_count(song, data_dir):
    """Only explicit performance evidence counts. Never probe remote media."""
    seen = set()
    for item in [*sequence(song["reference_media"].get("videos")), *song["file_metadata"]]:
        ref = mapping(item)
        labels = [str(ref.get(k) or "").strip().casefold() for k in ("kind", "role", "type")]
        if not any(
            re.fullmatch(
                r"(?:(?:live|band|church) )?(?:performance|recording)(?: (?:recording|audio|video))?",
                label,
            )
            for label in labels
        ):
            continue
        url = str(ref.get("url") or "").strip()
        if url.startswith(f"/api/songs/{song['id']}/files/"):
            filename = str(ref.get("stored_filename") or "")
            if not filename or Path(filename).name != filename:
                continue
            if data_dir and not (data_dir / "attachments" / f"song_{song['id']}" / filename).is_file():
                continue
        elif not re.fullmatch(r"https?://[^/\s]+(?:/[^\s]*)?", url, re.I):
            continue
        # Exclude sheets and other non-performance assets even if mislabelled.
        if re.search(r"\.(?:pdf|jpe?g|png|webp|json|txt)(?:/download)?(?:[?#]|$)", url, re.I):
            continue
        seen.add(url)
    return len(seen)


def analyze(songs, data_dir=None):
    patterns, records = {}, []
    stamp = now()
    for song in sorted(songs, key=lambda s: s["id"]):
        sid = song["id"]
        record = {
            k: v
            for k, v in song.items()
            if k
            not in (
                "chart_json",
                "chart_bundle",
                "lyrics_json",
                "rowleadjson",
                "metadata_json",
            )
        }
        key = song.get("current_key") or song.get("key") or ""
        sections = sequence(song["chart_bundle"].get("sections"))
        record["tags_json"] = sequence(record["tags_json"])
        record.update(
            current_key=key,
            form=[],
            patterns=[],
            ending="No chart yet",
            measures=0,
            group=song["chart_bundle"].get("songGroup", ""),
        )
        chords = set()
        for idx, sec in enumerate(sections):
            sec = mapping(sec)
            notes = list(events(sec, pitch(key), song["rowleadjson"], idx))
            chords.update(n["chord"] for n in notes)
            typ = str(sec.get("type") or sec.get("name") or "Untitled section")
            size = len(sequence(sec.get("measures")))
            record["form"].append(dict(name=typ, size=size, events=notes))
            record["measures"] += size
            for length in (3, 4):
                for j in range(len(notes) - length + 1):
                    seq = notes[j : j + length]
                    shape = " ".join(n["degree"] for n in seq)
                    if not shape.strip() or len(set(shape.split())) < 2:
                        continue
                    name, kind = describe(shape)
                    p = patterns.setdefault(
                        shape,
                        dict(
                            shape=shape,
                            name=name,
                            kind=kind,
                            songs=[],
                            count=0,
                            sections=Counter(),
                            example=" · ".join(n["chord"] for n in seq),
                            key=key,
                            closes=0,
                            lead=0,
                            onsets=Counter(),
                            next=Counter(),
                        ),
                    )
                    p["count"] += 1
                    if sid not in p["songs"]:
                        p["songs"].append(sid)
                    p["sections"][typ] += 1
                    p["lead"] += int(any(n["lead"] for n in seq))
                    p["onsets"][seq[0]["beat"]] += 1
                    if j + length < len(notes):
                        p["next"][notes[j + length]["degree"]] += 1
                    elif idx == len(sections) - 1:
                        p["closes"] += 1
                    if shape not in record["patterns"]:
                        record["patterns"].append(shape)
        if record["form"]:
            last = record["form"][-1]
            end = re.sub(r"\s+\d+$", "", last["name"].strip().casefold())
            tonic = bool(last["events"] and last["events"][-1]["degree"] in ("I", "i"))
            record["ending"] = (
                "Written ending section"
                if end in ["ending", "outro", "coda"]
                else (
                    "Tag on the tonic"
                    if tonic
                    and (
                        "tag" in end
                        or len(last["events"]) > 1
                        and last["events"][-2]["degree"] in ("I", "i")
                    )
                    else (
                        "Final-chorus ending"
                        if end in ("chorus", "final chorus", "refrain")
                        else "Resolves to tonic" if tonic else "Other ending"
                    )
                )
            )
        record["chords"] = sorted(chords)
        record["recordings"] = recording_count(song, data_dir)
        records.append(record)
    recurring = {k: v for k, v in patterns.items() if len(v["songs"]) >= 2}
    for p in recurring.values():
        p["sections"] = dict(p["sections"].most_common())
        p["onsets"] = dict(p["onsets"].most_common())
        p["next"] = dict(p["next"].most_common())
    for r in records:
        r["patterns"] = [k for k in r["patterns"] if k in recurring]
        r["complexity"] = (
            len(r["form"]) + r["measures"] + len(r["chords"]) + len(r["patterns"])
        )
        r["terms"] = " ".join(
            str(r.get(k) or "")
            for k in (
                "title",
                "title_karen",
                "current_key",
                "category",
                "style",
                "notes",
                "tempo",
                "instruments",
                "group",
                "ending",
            )
        )
        r["terms"] += " " + " ".join(
            [str(t) for t in r["tags_json"]]
            + [s["name"] for s in r["form"]]
            + r["chords"]
            + [recurring[k]["name"] for k in r["patterns"]]
            + r["patterns"]
        )
        r["vector"] = song_vector(r)
    for r in records:

        def score(other):
            return sum(a * b for a, b in zip(r["vector"], other["vector"]))

        r["neighbors"] = [
            s["id"] for s in sorted(records, key=score, reverse=True) if s != r
        ][:5]
    return dict(songs=records, patterns=recurring, model=MODEL, stamp=stamp)


def changes(old, new):
    if not old:
        return "Song added"
    if not new:
        return "Song deleted"
    if (
        old["chart_json"] != new["chart_json"]
        or old["rowleadjson"] != new["rowleadjson"]
    ):
        for i, (a, b) in enumerate(
            zip_longest(
                sequence(old["chart_bundle"]["sections"]),
                sequence(new["chart_bundle"]["sections"]),
                fillvalue={},
            ),
            1,
        ):
            if a != b:
                a, b = mapping(a), mapping(b)
                label = (
                    f"Chart saved · section {i} · {b.get('type') or a.get('type','')}"
                )
                if a.get("preMeasure") != b.get("preMeasure"):
                    return label + " · pickup"
                for j, (x, y) in enumerate(
                    zip_longest(sequence(a.get("measures")), sequence(b.get("measures"))), 1
                ):
                    if x != y:
                        return f"{label} · measure {j}"
                return label
        before = mapping(old["rowleadjson"])
        after = mapping(new["rowleadjson"])
        for key in sorted(before.keys() | after.keys()):
            if before.get(key) != after.get(key) and re.fullmatch(r"\d{1,6}:(?:-1|\d{1,6})", key):
                section, measure = map(int, key.split(":"))
                location = "pickup" if measure == -1 else f"measure {measure + 1}"
                return f"Lead saved · section {section + 1} · {location}"
        return "Chart saved"
    fields = [
        k.replace("_json", "").replace("_", " ")
        for k in new
        if old.get(k) != new[k]
        and k not in ("version", "updated_at", "metadata_json", "chart_bundle")
    ]
    return "Edited " + ", ".join(fields) if fields else "Song saved"


QUESTION_WORDS = set("""
    a about all and are at by can charted did do does during find for from give have
    has how i in is it list many match me of on our please show song songs that the to
    use used uses using was we were what when which with would you yet
""".split())


def uses_shape(song, shape):
    # The board lists shapes shared by multiple songs. A direct question can
    # still cite a single exact occurrence in a smaller library.
    target = f" {shape} "
    return any(
        target in " " + " ".join(event["degree"] for event in section["events"]) + " "
        for section in song["form"]
    )


def answer_question(index, question):
    """Return only matching IDs and their evidence. Unrecognized terms narrow results."""
    text = question.strip(" ?!.")
    empty = dict(songs=[], basis=[], dates={})
    songs = index["songs"]
    basis = []
    dates = {}

    def require(label, predicate, value=""):
        nonlocal songs
        basis.append(dict(label=label, value=value))
        songs = [s for s in songs if predicate(s)]

    # Quoted names and searchable titles are content, never generated prose.
    title = re.search(r'["“]([^"”]+)["”]', text)
    if title:
        wanted = title[1].casefold()
        text = text.replace(title[0], " ")
        require(
            "Matches by title",
            lambda s: any(wanted == (s[k] or "").casefold() for k in ("title", "title_karen")),
        )
    text = text.replace("’", "'").replace("♭", "b").replace("♯", "#")
    if re.search(r"\b(?:where|venue)\b", text, re.I):
        return empty

    # Pattern names are case-insensitive. Literal degrees retain major/minor case.
    names = {name[0]: shape for shape, name in NAMES.items()}
    names.update({p["name"]: p["shape"] for p in index["patterns"].values()})
    for name in sorted(names, key=len, reverse=True):
        short = name.removeprefix("The ")
        pattern = re.compile(r"(?<!\w)" + re.escape(short) + r"(?!\w)", re.I)
        if pattern.search(text):
            text = pattern.sub(" ", text)
            require(name, lambda s: uses_shape(s, names[name]))
            break
    degree = r"(?:[b#]?(?:I{1,3}|IV|VI{0,2}|i{1,3}|iv|vi{0,2}))"
    literal = re.search(rf"(?<!\w){degree}(?:[–—→\s-]+{degree}){{2,3}}(?!\w)", text)
    if literal:
        shape = " ".join(re.split(r"[–—→\s-]+", literal[0]))
        text = text.replace(literal[0], " ")
        require("Progression", lambda s: uses_shape(s, shape), shape)

    q = text.casefold()
    key = re.search(r"\b(?:originally\s+in|in|key(?: of)?)\s+([a-g][b#]?)(?!\w)", q)
    original = re.search(r"\b(?:originally|original)\b", q)
    if key:
        q = q.replace(key[0], " ")
        note = pitch(key[1])
        field = "original_key" if original else "current_key"
        require("Original key" if original else "Current key", lambda s: pitch(s[field]) == note, NOTES[note])
    elif re.search(r"\bkeys?\b", q):
        field = "original_key" if original else "current_key"
        require("Original key" if original else "Current key", lambda s: bool(s[field]))
    q = re.sub(r"\b(?:key|original|current|keys|originally|progression|pattern)\b", " ", q)

    if re.search(r"\b(?:no|without|missing) (?:a )?charts?\b", q):
        q = re.sub(r"\b(?:no|without|missing) (?:a )?charts?\b", " ", q)
        require("No chart yet", lambda s: not s["form"])
    elif re.search(r"\bcharts?\b", q):
        q = re.sub(r"\bcharts?\b", " ", q)
        require("With charts", lambda s: bool(s["form"]))
    if re.search(r"\b(?:performance )?recordings?\b", q):
        q = re.sub(r"\b(?:performance )?recordings?\b", " ", q)
        require("With recordings", lambda s: s["recordings"] > 0)

    # The calendar is only a filter on dates that actually exist in the library.
    father = re.search(r"\bfather'?s day\b", q)
    iso = re.search(r"\b\d{4}-\d{2}-\d{2}\b", q)
    year = re.search(r"\b(?:19|20)\d\d\b", q)
    past = re.search(r"\b(?:play(?:ed)?|perform(?:ed|ances?)?)\b", q)
    next_date = re.search(r"\b(?:scheduled|upcoming|next)\b", q)
    future = re.search(r"\b(?:upcoming|next)\b", q)
    if father or iso or year or past or next_date:
        if father:
            basis.append(dict(label="Recorded performances on the third Sunday in June"))
        if iso or year:
            basis.append(dict(label="Date" if iso else "Year", value=(iso or year)[0]))
        if next_date and not father:
            basis.append(dict(label="Scheduled for"))
        elif past and not father:
            basis.append(dict(label="Recorded performances"))
        q = re.sub(r"\bfather'?s day\b|\b\d{4}(?:-\d\d-\d\d)?\b", " ", q)
        q = re.sub(r"\b(?:play(?:ed)?|perform(?:ed|ances?)?|scheduled|upcoming|next|dates?)\b", " ", q)
        for song in songs:
            values = [] if next_date and not father else song["performed_dates"].copy()
            if not father and (next_date or not past):
                values.append(song["next_performance_date"])
            matched = set()
            for value in values:
                if not isinstance(value, str):
                    continue
                try:
                    d = date.fromisoformat(value)
                except ValueError:
                    continue
                if future and d < date.today():
                    continue
                if (iso and value != iso[0]) or (year and str(d.year) != year[0]):
                    continue
                if father and not (d.month == 6 and d.weekday() == 6 and 15 <= d.day <= 21):
                    continue
                matched.add(value)
            if matched:
                dates[song["id"]] = sorted(matched)
        songs = [s for s in songs if s["id"] in dates]

    tokens = set(re.findall(r"[\w\u1000-\u109f]+", q)) - QUESTION_WORDS
    if tokens:
        require(
            "Matching library terms",
            lambda s: tokens.issubset(re.findall(r"[\w\u1000-\u109f]+", s["terms"].casefold())),
        )
    if not songs or not basis:
        return empty
    ids = [s["id"] for s in songs]
    return dict(songs=ids, basis=basis, dates={i: dates[i] for i in ids if i in dates})


def initialize(conn):
    conn.execute(
        "CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT, value TEXT)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS activity (at TEXT, label TEXT, song INTEGER, title TEXT)"
    )
    conn.execute("CREATE TABLE IF NOT EXISTS seed (version INTEGER PRIMARY KEY)")
    if conn.execute("INSERT OR IGNORE INTO seed VALUES(1)").rowcount:
        for i, title in enumerate(TASKS):
            conn.execute(
                "INSERT INTO items VALUES(?,?,?)",
                (f"task{i}", "tasks", json.dumps(dict(title=title, status="Open"))),
            )
        for i, (title, status) in enumerate(SYSTEMS.items()):
            conn.execute(
                "INSERT INTO items VALUES(?,?,?)",
                (f"system{i}", "systems", json.dumps(dict(title=title, status=status))),
            )
    conn.commit()


def install(app, data_dir, read_songs):
    api = APIRouter(prefix="/api/director")
    lock = RLock()
    cache = {}

    def store():
        conn = sqlite3.connect(data_dir() / "director.sqlite3")
        initialize(conn)
        return conn

    def refresh(force=False):
        with lock:
            records = {s["id"]: s for s in read_songs()}
            previous = cache.get("records", {})
            if force or records != previous or cache.get("path") != data_dir():
                result = analyze(list(records.values()), data_dir())
                with closing(store()) as c, c:
                    if cache.get("path") == data_dir():
                        for sid in previous.keys() | records.keys():
                            old, new = previous.get(sid), records.get(sid)
                            if old != new:
                                c.execute(
                                    "INSERT INTO activity VALUES(?,?,?,?)",
                                    (
                                        now(),
                                        changes(old, new),
                                        sid,
                                        (new or old)["title"],
                                    ),
                                )
                    if force:
                        c.execute(
                            "INSERT INTO activity VALUES(?,?,NULL,'')",
                            (now(), "Index rebuilt"),
                        )
                cache.update(path=data_dir(), records=records, result=result)
            return cache["result"]

    @api.get("")
    def dashboard():
        result = refresh()
        with closing(store()) as c:
            items = [
                dict(json.loads(v), id=i, kind=k)
                for i, k, v in c.execute("SELECT * FROM items ORDER BY rowid")
            ]
            feed = [
                dict(at=a, label=l, song=s, title=t)
                for a, l, s, t in c.execute(
                    "SELECT * FROM activity ORDER BY rowid DESC LIMIT 75"
                )
            ]
        sources = []
        ids = {s["id"] for s in result["songs"]}
        matches = {
            item["name"]: item["song"]
            for item in items
            if item["kind"] == "matches" and item["song"] in ids
        }
        for filename, title in SOURCES.items():
            s = next(
                (
                    r["id"]
                    for r in result["songs"]
                    if title and filename.lower().endswith((".jpeg", ".jpg", ".pdf", ".json"))
                    and filename != "karen-music-library-export.json"
                    and (r["title"] or "").strip().casefold() == title.casefold()
                ),
                None,
            )
            sources.append(
                dict(
                    name=filename,
                    title=title,
                    song=matches.get(filename, s),
                    matched=filename in matches,
                    local=scan(filename).is_file(),
                )
            )
        return dict(
            result,
            items=items,
            feed=feed,
            sources=sources,
            today=date.today().isoformat(),
        )

    @api.post("/resync")
    def resync():
        refresh(True)
        return dashboard()

    @api.post("/ask")
    def ask(data: dict):
        question = data.get("question")
        if not isinstance(question, str) or not 0 < len(question.strip()) <= 500:
            raise HTTPException(400, "Enter a question of up to 500 characters")
        return answer_question(refresh(), question)

    @api.get("/vector")
    def embed(q: str):
        return vector(q[:500])

    @api.post("/items/{kind}")
    def update(kind: str, data: dict):
        if kind not in (
            "tasks",
            "systems",
            "marks",
            "assignments",
            "hymns",
            "presets",
            "melodies",
            "jobs",
            "order",
            "matches",
        ):
            raise HTTPException(400, "Unknown list")
        identity = str(data.pop("id", None) or uuid.uuid4())
        data.pop("kind", None)
        if len(json.dumps(data)) > 32000:
            raise HTTPException(413, "Entry too long")
        if data.get("url") and not re.match(r"^https?://[^\s/]+", str(data["url"])):
            raise HTTPException(400, "Enter a web link")
        if kind == "matches":
            name = data.get("name")
            song = data.get("song")
            if not isinstance(name, str) or SOURCES.get(name) != "":
                raise HTTPException(400, "Only unidentified scans can be matched")
            if type(song) is not int or not any(s["id"] == song for s in refresh()["songs"]):
                raise HTTPException(400, "Unknown song")
            identity = "match-" + name
            data = dict(name=name, song=song)
        with closing(store()) as c, c:
            if kind == "systems":
                row = c.execute(
                    "SELECT value FROM items WHERE id=? AND kind='systems'", (identity,)
                ).fetchone()
                if not row or data.get("status") not in (
                    "Planned",
                    "Pending",
                    "Under review",
                    "Manual",
                    "Paused",
                    *SYSTEMS.values(),
                ):
                    raise HTTPException(400, "Unknown integration state")
                name = json.loads(row[0])["title"]
                if (
                    data["status"] in SYSTEMS.values()
                    and data["status"] != SYSTEMS[name]
                ):
                    raise HTTPException(400, "Unsupported integration state")
                data = dict(title=name, status=data["status"])
            changed = c.execute(
                "INSERT INTO items VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value WHERE kind=excluded.kind",
                (identity, kind, json.dumps(data, ensure_ascii=False)),
            )
            if not changed.rowcount:
                raise HTTPException(409, "Entry belongs to another list")
        return dict(data, id=identity, kind=kind)

    @api.delete("/items/{identity}")
    def remove(identity: str):
        with closing(store()) as c, c:
            if not c.execute(
                "DELETE FROM items WHERE id=? AND kind!='systems'", (identity,)
            ).rowcount:
                raise HTTPException(404, "Item unavailable")
        return {"success": True}

    def scan(name):
        return ROOT / "chart_hand" / "Youth" / name

    @api.get("/scan/{name}")
    def sheet(name: str):
        if (
            name not in SOURCES
            or not name.lower().endswith((".jpeg", ".jpg"))
            or not scan(name).is_file()
        ):
            raise HTTPException(404, "Scan unavailable")
        return FileResponse(scan(name))

    @api.get("/audit")
    def audit():
        base = ROOT / "docs" / "ground-truth"
        return {
            k: (
                (base / (k + ".md")).read_text(encoding="utf8")
                if (base / (k + ".md")).exists()
                else "Document unavailable in this build."
            )
            for k in ["content-sync", "ledger", "asset-map"]
        }

    app.include_router(api)
    return refresh
