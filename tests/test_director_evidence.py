"""Regression coverage for cited answers and chart analysis, using only synthetic fixtures."""

from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

import app


@pytest.fixture
def web(tmp_path, monkeypatch):
    for key, location in {
        "DATA_DIR": ".", "DB_PATH": "songs.db", "CHART_CODE_DIR": "chart_code",
        "LOCAL_IMAGE_DIR": "chart_images", "ATTACHMENT_DIR": "attachments",
        "IMPORT_DIR": "imports", "EXPORT_DIR": "exports",
    }.items():
        monkeypatch.setattr(app, key, tmp_path / location)
    with TestClient(app.app) as client:
        yield client


def beat(note):
    return {"chordState": {"root": note.upper(), "minor": note.islower()}}


def fixture(title, key, notes, **attrs):
    return {
        "title": title,
        "key": key,
        "chart_json": {
            "sections": [
                {"type": "Verse", "measures": [{"beats": [beat(n) for n in notes]}]},
            ]
        },
        **attrs,
    }


def add(web, data):
    result = web.post("/api/songs", json=data)
    assert result.is_success, result.text
    return result.json()["id"]


def test_cited_questions_distinguish_schedule_history_and_key(web):
    day = "2026-06-21"
    one = add(web, fixture(
        "Practice one", "D", "DAbG", original_key="C", performed_dates=[day, "2026-05-31"]
    ))
    two = add(web, fixture("Practice two", "C", "CGaF", next_performance_date=day))
    three = add(web, fixture("Practice three", "D", "DA", performed_dates=[day]))
    four = add(web, {"title": "Blank practice"})
    before = app.DB_PATH.read_bytes()

    def answer(question):
        result = web.post("/api/director/ask", json={"question": question})
        assert result.is_success
        return result.json()

    assert answer("Which songs use the Axis Loop in D?")["songs"] == [one]
    assert answer("Which songs use I–V–vi–IV in D?")["songs"] == [one]
    assert answer("Which songs were originally in C?")["songs"] == [one, two]
    assert answer('Which songs match "Practice one"?')["songs"] == [one]
    assert answer('What original key is "Practice one" in?')["basis"][-1]["label"] == "Original key"
    assert answer("Which songs have no chart?")["songs"] == [four]
    played = answer("What did we play on Father's Day?")
    assert played["songs"] == [one, three]
    assert played["dates"] == {str(one): [day], str(three): [day]}
    assert answer("What did we play on Father’s Day 2025?")["songs"] == []
    assert answer(f"Which songs were scheduled for {day}?")["songs"] == [two]
    assert answer(f"What did we play on {day}?")["songs"] == [one, three]
    assert answer("Which songs use the imaginary loop in D?")["songs"] == []
    assert answer("Where did we play on Father's Day?")["songs"] == []
    assert answer("Unknown request")["songs"] == []
    assert web.post("/api/director/ask", json={"question": ""}).status_code == 400
    assert app.DB_PATH.read_bytes() == before


def test_chart_evidence_preserves_pickups_and_indexes_lead_only_edits(web):
    data = fixture("Practice A", "C", "FGC")
    section = data["chart_json"]["sections"][0]
    section["preMeasure"] = {"beats": [beat("C")]}
    data["rowleadjson"] = {
        "0:0": {"slotsByBeat": [3, 6, 4], "cells": {"base:8": "2", "up:0": ""}}
    }
    sid = add(web, data)
    add(web, fixture("Practice B", "D", "DGAD"))
    add(web, fixture("No key", "", "CFGC"))
    initial = web.get("/api/director").json()
    first, second, unknown = initial["songs"]
    notes = first["form"][0]["events"]
    assert [e["measure"] for e in notes] == [0, 1, 1, 1]
    assert [e["lead"] for e in notes] == [False, False, True, False]
    assert first["measures"] == 1
    assert unknown["patterns"] == []
    assert first["ending"] == second["ending"] == "Resolves to tonic"
    pattern = initial["patterns"]["I IV V I"]
    assert pattern["closes"] == 2 and pattern["lead"] == 1
    assert pattern["name"].startswith("Return to I")
    assert initial["patterns"]["IV V I"]["name"] == "The Climbing Cadence"

    revised = deepcopy(data)
    revised["rowleadjson"] = {}
    assert web.put(f"/api/songs/{sid}", json=revised).is_success
    changed = web.get("/api/director").json()
    assert changed["stamp"] != initial["stamp"]
    assert changed["patterns"]["I IV V I"]["lead"] == 0
    assert changed["feed"][0]["label"] == "Lead saved · section 1 · measure 1"


def test_confidence_requires_labelled_unique_media(web):
    ref = "https://example.invalid/performance"
    song = {
        "title": "Practice",
        "reference_media": {
            "videos": [
                {"url": ref, "kind": "performance"},
                {"url": ref, "type": "Recording"},
                {"url": "https://example.invalid/reference", "kind": "youtube"},
            ]
        },
        "file_metadata": [
            {"url": ref, "role": "Recording"},
            {"url": "https://example.invalid/notes.pdf", "kind": "performance"},
            {
                "url": "/api/songs/1/files/gone.wav/download",
                "kind": "recording",
                "stored_filename": "gone.wav",
            },
        ],
    }
    sid = add(web, song)
    add(web, {"title": "No history", "performed_dates": ["2026-05-31"]})
    assert [s["recordings"] for s in web.get("/api/director").json()["songs"]] == [1, 0]
    for content in (b"first synthetic file", b"second synthetic file"):
        result = web.post(
            f"/api/songs/{sid}/files",
            data={"kind": "Performance recording"},
            files={"file": ("practice.wav", content, "audio/wav")},
        )
        assert result.is_success
    stored = web.get("/api/director").json()["songs"][0]
    assert stored["recordings"] == 3
    first, second = stored["file_metadata"][-2:]
    assert first["url"] != second["url"]
    assert web.get(first["url"]).content == b"first synthetic file"
    assert web.get(second["url"]).content == b"second synthetic file"


def test_manual_scan_matching_writes_only_sidecar(web):
    sid = add(web, {"title": "Synthetic review"})
    before = app.DB_PATH.read_bytes()
    path = "/api/director/items/matches"

    def source(name):
        return next(s for s in web.get("/api/director").json()["sources"] if s["name"] == name)

    name = "idk_1_sheet.jpg"
    assert source(name)["song"] is None
    assert web.post(path, json={"name": name, "song": 999}).status_code == 400
    assert web.post(path, json={"name": "move_your_boat_sheet.jpg", "song": sid}).status_code == 400
    match = web.post(path, json={"name": name, "song": sid}).json()
    assert source(name)["song"] == sid and source(name)["matched"]
    assert web.delete("/api/director/items/" + match["id"]).is_success
    assert source(name)["song"] is None
    assert app.DB_PATH.read_bytes() == before


def test_vector_search_balances_long_scores_and_short_queries(web):
    first = add(web, fixture("Practice one", "C", "CGaF" * 40))
    result = web.post("/api/director/ask", json={"question": "Which songs use the Axis Loop?"})
    assert result.json()["songs"] == [first]
    second = add(web, fixture("Practice two", "D", "DAbG"))
    add(web, fixture("Other chart", "C", "CCC"))
    add(web, {"title": "No chart"})
    index = web.get("/api/director").json()
    query = web.get("/api/director/vector", params={"q": "Axis Loop"}).json()

    def score(song):
        return sum(a * b for a, b in zip(song["vector"], query))

    top = sorted(index["songs"], key=score, reverse=True)[:2]
    assert {s["id"] for s in top} == {first, second}
    for song in index["songs"]:
        assert abs(sum(x * x for x in song["vector"]) - 1) < 0.0001
