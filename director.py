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
MODEL = "Local character 2–4 gram · signed CRC32 · L2"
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
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def vector(text):
    value = " " + " ".join(text.casefold().split()) + " "
    v = [0] * 256
    for n in range(2, 5):
        for i in range(len(value) - n + 1):
            h = zlib.crc32(value[i : i + n].encode())
            v[h % 256] += 1 if h & 256 else -1
    norm = math.sqrt(sum(x * x for x in v)) or 1
    return [round(x / norm, 6) for x in v]


def pitch(text):
    m = re.fullmatch(r"([A-G])([b♭#♯]?)", str(text))
    if m:
        return (
            NOTES.index(m[1]) + {"b": -1, "♭": -1, "#": 1, "♯": 1}.get(m[2], 0)
        ) % 12


def events(section, key):
    for number, measure in enumerate(section.get("measures", []), 1):
        for pos, beat in enumerate(measure.get("beats", []), 1):
            cs = beat.get("chordState") or {}
            root = (cs.get("root") or "") + ("b" if cs.get("flat") else "")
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
                + (cs.get("quality") or "")
            )
            if beat.get("bass"):
                name += "/" + str(beat["bass"])
            yield dict(
                chord=name,
                degree=degree,
                measure=number,
                beat=pos,
                lead=any(beat.get("lead") or []),
            )


def analyze(songs):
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
        record.update(
            current_key=key,
            form=[],
            patterns=[],
            ending="No chart yet",
            measures=0,
            group=song["chart_bundle"].get("songGroup", ""),
        )
        chords = set()
        for idx, sec in enumerate(song["chart_bundle"]["sections"]):
            notes = list(events(sec, pitch(key)))
            for event in notes:
                row = song["rowleadjson"].get(f"{idx}:{event['measure']-1}", {})
                if isinstance(row, dict) and row.get("cells"):
                    widths = row.get("slotsByBeat") or [row.get("slots") or 4] * 6
                    offset = sum(widths[: event["beat"] - 1])
                    end = sum(widths[: event["beat"]])
                    event["lead"] |= any(
                        offset <= int(key.split(":")[-1]) < end
                        for key in row["cells"]
                        if key.split(":")[-1].isdigit()
                    )
            chords.update(n["chord"] for n in notes)
            typ = sec.get("type") or "Untitled section"
            size = len(sec.get("measures", []))
            record["form"].append(dict(name=typ, size=size, events=notes))
            record["measures"] += size
            for length in (3, 4):
                for j in range(len(notes) - length + 1):
                    seq = notes[j : j + length]
                    shape = " ".join(n["degree"] for n in seq)
                    if not shape.strip() or len(set(shape.split())) < 2:
                        continue
                    name, kind = NAMES.get(
                        shape,
                        (
                            shape.replace(" ", "–"),
                            (
                                "return"
                                if seq[0]["degree"] == seq[-1]["degree"]
                                else (
                                    "cadence"
                                    if seq[-1]["degree"] == "I"
                                    else "progression"
                                )
                            ),
                        ),
                    )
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
                    elif idx == len(song["chart_bundle"]["sections"]) - 1:
                        p["closes"] += 1
                    if shape not in record["patterns"]:
                        record["patterns"].append(shape)
        if record["form"]:
            last = record["form"][-1]
            end = last["name"].casefold()
            tonic = bool(last["events"] and last["events"][-1]["degree"] in ("I", "i"))
            record["ending"] = (
                "Written ending section"
                if end in ["ending", "outro"]
                else (
                    "Tag on the tonic"
                    if tonic
                    and (
                        "tag" in end
                        or len(last["events"]) > 1
                        and last["events"][-2]["degree"] == "I"
                    )
                    else (
                        "Final-chorus ending"
                        if end == "chorus"
                        else "Resolves to tonic" if tonic else "Other ending"
                    )
                )
            )
        record["chords"] = sorted(chords)
        record["recordings"] = sum(
            bool(v.get("url")) and v.get("kind") in ("performance", "recording")
            for v in song["reference_media"].get("videos", [])
            if isinstance(v, dict)
        )
        record["recordings"] += sum(
            bool(f.get("url"))
            and re.search(
                "performance|recording",
                str(f.get("role", "")) + " " + str(f.get("kind", "")),
                re.I,
            )
            is not None
            for f in song["file_metadata"]
            if isinstance(f, dict)
        )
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
        )
        r["vector"] = vector(
            r["terms"]
            + " "
            + " ".join(n["degree"] for s in r["form"] for n in s["events"])
        )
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
                old["chart_bundle"]["sections"],
                new["chart_bundle"]["sections"],
                fillvalue={},
            ),
            1,
        ):
            if a != b:
                label = (
                    f"Chart saved · section {i} · {b.get('type') or a.get('type','')}"
                )
                for j, (x, y) in enumerate(
                    zip_longest(a.get("measures", []), b.get("measures", [])), 1
                ):
                    if x != y:
                        return f"{label} · measure {j}"
                return label
        return "Chart saved"
    fields = [
        k
        for k in new
        if old.get(k) != new[k]
        and k not in ("version", "updated_at", "metadata_json", "chart_bundle")
    ]
    return "Edited " + ", ".join(fields) if fields else "Song saved"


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
                result = analyze(list(records.values()))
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
        for filename, title in SOURCES.items():
            s = next(
                (
                    r["id"]
                    for r in result["songs"]
                    if title
                    and (r["title"] or "").strip().casefold() == title.casefold()
                ),
                None,
            )
            sources.append(
                dict(name=filename, title=title, song=s, local=scan(filename).is_file())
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
        ):
            raise HTTPException(400, "Unknown list")
        identity = str(data.pop("id", None) or uuid.uuid4())
        data.pop("kind", None)
        if len(json.dumps(data)) > 32000:
            raise HTTPException(413, "Entry too long")
        if data.get("url") and not re.match(r"^https?://[^\s/]+", str(data["url"])):
            raise HTTPException(400, "Enter a web link")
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
            c.execute(
                "INSERT INTO items VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value WHERE kind=excluded.kind",
                (identity, kind, json.dumps(data, ensure_ascii=False)),
            )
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
