from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_plan_has_completed_items_backed_by_shipped_files() -> None:
    plan = (ROOT / "docs" / "plan.md").read_text(encoding="utf-8")
    done = re.findall(r"^- \[x\] \*\*([A-P]\d+)", plan, flags=re.M)
    assert {
        "D7",
        "D8",
        "D9",
        "E4",
        "E5",
        "H3",
        "C2",
        "C4",
        "B7",
        "B12",
        "D4",
        "F4",
        "E2",
        "E3",
        "D2",
        "A13",
        "F5",
        "F7",
        "G5",
        "A5",
    } <= set(done)
    assert len(done) >= 20
    evidence = [
        "backend/tests/test_sidechannel.py",
        "web/src/components/FirstRunTour.tsx",
        "backend/tests/test_export.py",
        "backend/tests/test_presenter_export.py",
        "backend/tests/test_analytics.py",
        "web/src/components/CompanionFace.tsx",
        "docs/decisions/0003-companion-face.md",
        "backend/tests/test_memory_candidates.py",
        "backend/tests/test_knowledge.py",
        "backend/tests/test_mcp_connectors.py",
        "backend/tests/test_webhooks.py",
        "docs/integrations/webhooks.md",
        "backend/tests/test_presenter_file.py",
        "backend/tests/test_moderation.py",
        "backend/tests/test_shares.py",
        "web/src/components/SharePage.tsx",
        "web/public/manifest.webmanifest",
        "web/public/sw.js",
        "backend/tests/test_coach.py",
        "web/src/components/CoachFeedbackModal.tsx",
        "backend/tests/test_live_call.py",
        "web/src/components/LiveCallModal.tsx",
        "web/src/components/CallPreflightModal.tsx",
        "backend/tests/test_wellbeing.py",
        "backend/src/avatar/services/wellbeing.py",
        "backend/tests/test_audit_export.py",
        "backend/src/avatar/services/audit.py",
        "backend/tests/test_auth.py",
        "backend/src/avatar/middleware.py",
        "backend/tests/test_vision.py",
    ]
    for relative in evidence:
        assert (ROOT / relative).is_file(), relative
