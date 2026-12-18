from __future__ import annotations

import pytest

from avatar_worker.engines import (
    EngineError,
    resolve_qwen3_language,
    resolve_voice_id,
)


@pytest.mark.parametrize(
    ("tag", "expected"),
    [
        ("en", "English"),
        ("en-US", "English"),
        ("ru_RU", "Russian"),
        ("zh", "Chinese"),
        ("ZH-cn", "Chinese"),
        ("de", "German"),
    ],
)
def test_resolve_qwen3_language(tag: str, expected: str) -> None:
    assert resolve_qwen3_language(tag) == expected


def test_resolve_qwen3_language_rejects_unknown() -> None:
    with pytest.raises(EngineError):
        resolve_qwen3_language("klingon")


def test_resolve_voice_id_defaults_and_aliases() -> None:
    assert resolve_voice_id("", "vivian") == "vivian"
    assert resolve_voice_id("default", "vivian") == "vivian"
    assert resolve_voice_id("Aiden", "vivian") == "aiden"
    with pytest.raises(EngineError):
        resolve_voice_id("narrator", "vivian")
