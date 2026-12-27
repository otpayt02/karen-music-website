"""Provider-independent fixtures exercise the complete sheet normalization."""


from import_service import normalize_vision_song


def test_vision_keeps_measure_roll_and_independent_lead_tracks():
    song = normalize_vision_song({
        "time_signature": "3/4",
        "sections": [{
            "type": "Intro",
            "measures": [{
                "roll": True,
                "beat_underlines_visible": True,
                "beats": [
                    {"chord": "Dbmaj7/Ab", "lead": ["", "1", "^4"]},
                    {"lead": ["", "", "_2", "", "3", ""]},
                    {"dot": True, "chord": "Gb"},
                ],
            }],
        }],
    })
    row = song["row_lead_json"]["0:0"]
    assert row["slotsByBeat"] == [3, 6, 4]
    assert row["cells"] == {"base:1": "1", "up:2": "4", "down:5": "2", "base:7": "3"}
    measure = song["chart_json"]["sections"][0]["measures"][0]
    assert measure["roll"]
    attack = measure["beats"][0]
    assert attack["bass"] == "Ab"
    assert attack["chordState"]["triangle"]
    assert attack["chordState"]["quality"] == ""
    assert measure["beats"][2]["dot"]
