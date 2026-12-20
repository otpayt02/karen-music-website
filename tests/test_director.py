"""Use a synthetic library only."""

import pytest
from fastapi.testclient import TestClient

import app
from director import vector
from import_service import normalize_vision_song


@pytest.fixture
def client(tmp_path, monkeypatch):
    for name, child in {
        "DATA_DIR": ".",
        "DB_PATH": "songs.db",
        "CHART_CODE_DIR": "chart_code",
        "LOCAL_IMAGE_DIR": "chart_images",
        "IMPORT_DIR": "imports",
        "EXPORT_DIR": "exports",
        "ATTACHMENT_DIR": "attachments",
    }.items():
        monkeypatch.setattr(app, name, tmp_path / child)
    with TestClient(app.app) as api:
        yield api


def chart(key, notes):
    return dict(
        title="Practice " + key,
        key=key,
        chart_json={
            "sections": [
                dict(
                    type="Verse",
                    measures=[
                        dict(
                            beats=[
                                dict(chordState=dict(root=n.upper(), minor=n.islower()))
                            ]
                        )
                        for n in notes
                    ],
                )
            ]
        },
    )


def test_analysis_across_keys_and_change_log(client):
    first = client.post("/api/songs", json=chart("C", "CGaF")).json()["id"]
    client.post("/api/songs", json=chart("D", "DAbG"))
    client.post("/api/songs", json={"title": "Empty fixture"})
    before = app.DB_PATH.read_bytes()
    doc = client.post("/api/director/resync").json()
    assert len(doc["songs"]) == 3
    assert doc["patterns"]["I V vi IV"]["name"] == "Axis Loop"
    assert doc["songs"][2]["ending"] == "No chart yet"
    assert len(doc["songs"][0]["vector"]) == 256
    assert doc["feed"][0]["label"] == "Index rebuilt"
    assert before == app.DB_PATH.read_bytes()
    client.put(f"/api/songs/{first}", json=chart("C", "CGaC"))
    changed = client.get("/api/director").json()
    assert "measure 4" in changed["feed"][0]["label"]
    assert "I V vi IV" not in changed["patterns"]
    assert changed["songs"][0]["ending"] == "Resolves to tonic"
    assert doc["songs"][0]["vector"] != changed["songs"][0]["vector"]
    client.delete(f"/api/songs/{first}")
    assert client.get("/api/director").json()["feed"][0]["label"] == "Song deleted"


def test_marks_tasks_and_integration_limits(client):
    def items():
        return client.get("/api/director").json()["items"]

    assert len([i for i in items() if i["kind"] == "tasks"]) == 7
    assert not any(i["kind"] in ("marks", "assignments") for i in items())
    before = app.DB_PATH.read_bytes()
    mark = client.post(
        "/api/director/items/marks", json=dict(song=1, title="Featured")
    ).json()
    assert mark in items()
    client.delete("/api/director/items/" + mark["id"])
    client.delete("/api/director/items/task1")
    assert not any(i["id"] in (mark["id"], "task1") for i in items())
    assert (
        client.post(
            "/api/director/items/systems", json=dict(id="system2", status="Connected")
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/director/items/hymns", json=dict(url="javascript:alert()")
        ).status_code
        == 400
    )
    assert before == app.DB_PATH.read_bytes()


def test_vision_slots_and_no_provider(client, monkeypatch):
    for env in ("GEMINI_API_KEY", "OPENAI_API_KEY", "NVIDIA_API_KEY"):
        monkeypatch.delenv(env, raising=False)
    result = client.post(
        "/api/import/vision", files={"file": ("test.png", b"test", "image/png")}
    )
    assert result.status_code == 503
    assert client.get("/api/songs").json() == []
    doc = normalize_vision_song(
        dict(
            sections=[
                dict(
                    type="Intro",
                    measures=[
                        dict(beats=[dict(chord="D", lead=["1", "^2", "", "_3"])])
                    ],
                )
            ]
        )
    )
    assert doc["row_lead_json"]["0:0"]["cells"] == {
        "base:0": "1",
        "up:1": "2",
        "down:3": "3",
    }


def test_vector_is_local_normalized_and_stable():
    v = vector("Morning Choir")
    assert v == vector("  morning    CHOIR ")
    assert abs(sum(i * i for i in v) - 1) < 0.0001
