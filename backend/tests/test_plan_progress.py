from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_plan_has_completed_items_backed_by_shipped_files() -> None:
    plan = (ROOT / "docs" / "plan.md").read_text(encoding="utf-8")
    done = re.findall(r"^- \[x\] \*\*([A-P]\d+)", plan, flags=re.M)
    assert {"D7", "D8", "D9", "E4", "E5", "H3"} <= set(done)
    assert len(done) >= 6
    evidence = [
        "backend/tests/test_sidechannel.py",
        "web/src/components/FirstRunTour.tsx",
        "backend/tests/test_export.py",
        "backend/tests/test_presenter_export.py",
        "backend/tests/test_analytics.py",
        "web/src/components/CompanionFace.tsx",
        "docs/decisions/0003-companion-face.md",
    ]
    for relative in evidence:
        assert (ROOT / relative).is_file(), relative
