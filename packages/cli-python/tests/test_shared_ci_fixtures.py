import json
from pathlib import Path

from errpilot.ci import extract_location


def test_extract_location_matches_shared_fixtures():
    fixtures = Path(__file__).resolve().parents[3] / "fixtures" / "shared" / "ci-location-cases.json"
    cases = json.loads(fixtures.read_text())

    for case in cases:
        expected = case["expect"]
        found = extract_location(case["text"])
        assert found.get("file") == expected["file"], case["name"]
        assert found.get("line") == expected["line"], case["name"]
        if "col" in expected:
            assert found.get("col") == expected["col"], case["name"]
