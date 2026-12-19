from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

REQUIRED = {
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
    "B1",
    "B2",
    "B3",
    "C1",
    "C3",
    "D1",
    "D3",
    "F9",
    "F10",
    "G4",
}
EVIDENCE = [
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
    "backend/tests/test_openjiuwen_agent.py",
    "backend/src/avatar/services/policy.py",
    "backend/tests/test_memory_provenance.py",
    "backend/tests/test_conversation_summary.py",
    "web/src/components/VoiceRecorder.tsx",
    "web/src/media.ts",
    "backend/tests/test_presenter_preview.py",
    "backend/tests/test_brand_kit.py",
    "backend/tests/test_aigc_metadata.py",
    "backend/tests/test_compliance_profile.py",
    "backend/src/avatar/services/aigc.py",
    "backend/src/avatar/services/compliance.py",
    "backend/tests/test_export_provenance.py",
    "backend/src/avatar/services/provenance.py",
    "web/src/components/VerifyPage.tsx",
    "docs/benchmarks.md",
    "docs/benchmarks-latest.md",
]


def test_plan_has_completed_items_backed_by_shipped_files() -> None:
    plan = (ROOT / "docs" / "plan.md").read_text(encoding="utf-8")
    done = re.findall(r"^- \[x\] \*\*([A-P]\d+)", plan, flags=re.M)
    assert REQUIRED <= set(done)
    assert len(done) >= 30
    for relative in EVIDENCE:
        assert (ROOT / relative).is_file(), relative
