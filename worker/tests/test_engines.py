from __future__ import annotations

import pytest

from avatar_worker.engines import EngineError, resolve_chatterbox_language


@pytest.mark.parametrize(
    ("tag", "expected"),
    [
        ("en", "en"),
        ("en-US", "en"),
        ("ru_RU", "ru"),
        ("zh", "zh"),
        ("ZH-cn", "zh"),
    ],
)
def test_resolve_chatterbox_language(tag: str, expected: str) -> None:
    assert resolve_chatterbox_language(tag) == expected


def test_resolve_chatterbox_language_rejects_unknown() -> None:
    with pytest.raises(EngineError):
        resolve_chatterbox_language("klingon")
