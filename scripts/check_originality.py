#!/usr/bin/env python3
"""Fail if peer/competitor product names leak into Avatar's shipped surfaces.

Research/legal documents (docs/plan.md, THIRD_PARTY_NOTICES.md, decisions/0002, positioning) are
allowed to cite projects and products for transparent comparison. Everything a user or reviewer
sees first — README, website, API, worker, deploy scripts and shipped docs — must speak in
Avatar's own voice and must not name other products or brands.

Run locally:  python scripts/check_originality.py
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Files/directories allowed to cite peers for research, attribution or legal comparison.
CITATION_ALLOWLIST = {
    "docs/plan.md",
    "docs/positioning.md",
    "docs/design/hero-concepts.md",
    "docs/decisions/0002-clean-room-and-licensing.md",
    "THIRD_PARTY_NOTICES.md",
    "docs/release-notes-v0.1.0.md",
    "scripts/check_originality.py",
}

# Directories never scanned (generated, ignored, heavy).
SKIP_DIRS = {".git", "node_modules", ".venv", "dist", "__pycache__", "third_party", ".mypy_cache",
             ".pytest_cache", ".ruff_cache", "build", "htmlcov"}

SCAN_SUFFIXES = {".md", ".py", ".ts", ".tsx", ".js", ".jsx", ".html", ".css", ".json", ".yml",
                 ".yaml", ".toml", ".svg", ".sh", ".ps1", ".txt", ""}

# Peer projects, commercial products and brands studied during research. Matching is
# case-insensitive and uses word boundaries where the term is a normal word.
TERMS = [
    "mynah", "cyberverse", "ai-avatar-system", "opentalking", "openavatarchat", "livetalking",
    "sparklive", "openspline", "flashhead", "liveavatar", "open-llm-vtuber",
    "echo mimic", "echomimic", "omn iavatar", "omniavatar", "fantasytalking", "linly-talker",
    "duix", "heygem", "heygen", "synthesia", "d-id", "tavus", "hedra", "akool", "colossyan",
    "elai.io", "lemonslice", "anam ai", "simli", "runway characters", "runway ml", "captions app",
    "mirage", "soulx", "cosyvoice", "megatts", "chatterbox",
    "硅基智能", "硅语", "腾讯智影", "百度曦灵", "讯飞智作", "魔珐有言", "商汤如影", "京东言犀",
    "火山引擎", "小冰", "即梦", "剪映", "可灵", "星野", "猫箱", "筑梦岛",
    "character.ai", "talkie", "replika", "moflin", "bubblepal", "fuzozo", "soundgym", "signa ai",
    "hyperbound", "second nature", "zenarate", "metaseum", "ropet", "afterlife.ai", "hereafter",
    "storyfile", "storyworth", "myheritage", "vtube studio", "live2d", "vrm", "nvidia ace",
    "convai", "inworld", "charisma.ai", "livekit", "pipecat", "mediamtx", "agora",
]
# The persona named "Muse" was renamed to "Lyra"; keep the engine name allowed but flag a bare
# persona reference to "Muse". MuseTalk is a legitimate, attributed dependency.
BARE_MUSE = re.compile(r"(?<![A-Za-z])Muse(?![A-Za-z])")


def compile_patterns() -> list[tuple[str, re.Pattern[str]]]:
    patterns: list[tuple[str, re.Pattern[str]]] = []
    for term in TERMS:
        escaped = re.escape(term)
        if re.match(r"^[a-z0-9 .-]+$", term) and " " in term or re.match(r"^[a-z0-9-]+$", term):
            pattern = re.compile(rf"(?<![A-Za-z0-9]){escaped}(?![A-Za-z0-9])", re.IGNORECASE)
        else:
            pattern = re.compile(escaped, re.IGNORECASE)
        patterns.append((term, pattern))
    return patterns


def scan_file(path: Path, patterns: list[tuple[str, re.Pattern[str]]]) -> list[str]:
    findings: list[str] = []
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return findings
    for term, pattern in patterns:
        for match in pattern.finditer(text):
            line = text.count("\n", 0, match.start()) + 1
            findings.append(f"{path.relative_to(ROOT).as_posix()}:{line}: '{term}'")
    if path.suffix in {".md", ".tsx", ".ts", ".py", ".svg", ".html", ".json"}:
        for match in BARE_MUSE.finditer(text):
            line = text.count("\n", 0, match.start()) + 1
            findings.append(f"{path.relative_to(ROOT).as_posix()}:{line}: 'bare Muse'")
    return findings


def main() -> int:
    patterns = compile_patterns()
    findings: list[str] = []
    scanned = 0
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [name for name in dirnames if name not in SKIP_DIRS]
        for filename in filenames:
            path = Path(dirpath) / filename
            rel = path.relative_to(ROOT).as_posix()
            if rel in CITATION_ALLOWLIST:
                continue
            if path.suffix.lower() not in SCAN_SUFFIXES and filename not in {"Dockerfile", "LICENSE"}:
                continue
            if rel.startswith("docs/assets/") and path.suffix.lower() in {
                ".jpg", ".jpeg", ".png", ".gif", ".mp4", ".woff2"
            }:
                continue
            scanned += 1
            findings.extend(scan_file(path, patterns))
    if findings:
        print("Originality check FAILED — peer/competitor names found on shipped surfaces:")
        for finding in findings[:80]:
            print("  " + finding)
        if len(findings) > 80:
            print(f"  … and {len(findings) - 80} more")
        print("\nResearch/legal citations belong only in allowlisted documents (see docstring).")
        return 1
    print(f"Originality check passed: scanned {scanned} files, no peer/competitor names on shipped surfaces.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
