"""Client for the optional Avatar GPU worker (speech recognition and synthesis)."""

from __future__ import annotations

import json
from typing import Any

import httpx

from avatar.config import Settings


class VoiceUnavailable(RuntimeError):
    """Raised when the voice worker is not configured, unreachable or rejects a request."""

    def __init__(self, message: str, *, unavailable: bool = True) -> None:
        super().__init__(message)
        self.unavailable = unavailable


class VoiceClient:
    def __init__(
        self,
        settings: Settings,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport

    @property
    def configured(self) -> bool:
        return self._settings.worker_configured

    @property
    def _base_url(self) -> str:
        return self._settings.worker_url.rstrip("/")

    def _headers(self) -> dict[str, str]:
        headers: dict[str, str] = {}
        if self._settings.worker_token:
            headers["X-Avatar-Token"] = self._settings.worker_token
        return headers

    def _client(self, timeout: float) -> httpx.Client:
        return httpx.Client(timeout=timeout, transport=self._transport)

    def status(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "configured": self.configured,
            "available": False,
            "device": None,
            "stt": False,
            "tts": False,
            "lipsync": False,
            "voice_clone": False,
            "error": None,
        }
        if not self.configured:
            return result
        try:
            # A busy GPU worker can take a few seconds to answer /health while rendering audio.
            with self._client(12.0) as client:
                response = client.get(f"{self._base_url}/health", headers=self._headers())
        except httpx.HTTPError as exc:
            result["error"] = f"Voice worker unreachable ({exc.__class__.__name__})"
            return result
        if response.status_code != 200:
            result["error"] = f"Voice worker returned HTTP {response.status_code}"
            return result
        try:
            body = response.json()
        except ValueError:
            result["error"] = "Voice worker returned an invalid response"
            return result
        capabilities = body.get("capabilities", {}) if isinstance(body, dict) else {}
        result["available"] = True
        result["device"] = body.get("device") if isinstance(body, dict) else None
        result["stt"] = bool(capabilities.get("stt", False))
        result["tts"] = bool(capabilities.get("tts", False))
        result["lipsync"] = bool(capabilities.get("lipsync", False))
        result["voice_clone"] = bool(capabilities.get("voice_clone", False))
        return result

    def voices(self) -> dict[str, Any]:
        if not self.configured:
            raise VoiceUnavailable("Voice worker is not configured")
        try:
            with self._client(10.0) as client:
                response = client.get(f"{self._base_url}/v1/voices", headers=self._headers())
        except httpx.HTTPError as exc:
            raise VoiceUnavailable(f"Voice worker unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            raise VoiceUnavailable(_worker_error(response))
        try:
            body = response.json()
        except ValueError as exc:
            raise VoiceUnavailable("Voice worker returned an invalid response") from exc
        if not isinstance(body, dict) or not isinstance(body.get("voices"), list):
            raise VoiceUnavailable("Voice worker returned an unexpected response")
        return body

    def synthesize(
        self,
        text: str,
        language: str = "en",
        voice_id: str = "default",
        reference_audio: tuple[str, bytes, str] | None = None,
        reference_text: str = "",
        instruct: str = "",
    ) -> bytes:
        if not self.configured:
            raise VoiceUnavailable("Voice worker is not configured")
        data: dict[str, str] = {
            "text": text,
            "language": language,
            "voice_id": voice_id,
        }
        if instruct.strip():
            data["instruct"] = instruct.strip()[:240]
        files: dict[str, tuple[str, bytes, str]] | None = None
        if reference_audio is not None:
            files = {"reference_audio": reference_audio}
            if reference_text:
                data["reference_text"] = reference_text
        try:
            with self._client(self._settings.worker_timeout_seconds) as client:
                response = client.post(
                    f"{self._base_url}/v1/tts",
                    data=data,
                    files=files,
                    headers=self._headers(),
                )
        except httpx.HTTPError as exc:
            raise VoiceUnavailable(f"Voice worker unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            raise VoiceUnavailable(_worker_error(response))
        audio = response.content
        if not audio:
            raise VoiceUnavailable("Voice worker returned empty audio")
        return audio

    def lipsync(
        self,
        photo: bytes,
        photo_filename: str,
        photo_content_type: str,
        audio: bytes,
        audio_filename: str,
        audio_content_type: str,
        aspect: str = "original",
        captions: list[str] | None = None,
    ) -> bytes:
        if not self.configured:
            raise VoiceUnavailable("Voice worker is not configured")
        from avatar.services.avatar_engines import call_external_lipsync, effective_engine

        engine_choice = effective_engine(self._settings)
        if engine_choice["effective"] == "external-http":
            try:
                return call_external_lipsync(
                    self._settings,
                    photo=photo,
                    photo_filename=photo_filename,
                    photo_content_type=photo_content_type,
                    audio=audio,
                    audio_filename=audio_filename,
                    audio_content_type=audio_content_type,
                    aspect=aspect,
                    captions=captions,
                )
            except VoiceUnavailable:
                if not engine_choice["fallback_to_musetalk"]:
                    raise
        files = {
            "photo": (photo_filename, photo, photo_content_type),
            "audio": (audio_filename, audio, audio_content_type),
        }
        form: dict[str, str] = {}
        if aspect != "original":
            form["aspect"] = aspect
        if captions:
            form["captions"] = json.dumps(captions, ensure_ascii=False)
        try:
            with self._client(self._settings.worker_timeout_seconds) as client:
                response = client.post(
                    f"{self._base_url}/v1/lipsync",
                    files=files,
                    data=form or None,
                    headers=self._headers(),
                )
        except httpx.HTTPError as exc:
            raise VoiceUnavailable(f"Voice worker unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            raise VoiceUnavailable(_worker_error(response))
        video = response.content
        if not video:
            raise VoiceUnavailable("Voice worker returned an empty video")
        return video

    def transcribe(
        self,
        audio: bytes,
        filename: str,
        content_type: str,
    ) -> dict[str, Any]:
        if not self.configured:
            raise VoiceUnavailable("Voice worker is not configured")
        try:
            with self._client(self._settings.worker_timeout_seconds) as client:
                response = client.post(
                    f"{self._base_url}/v1/stt",
                    files={"audio": (filename, audio, content_type)},
                    headers=self._headers(),
                )
        except httpx.HTTPError as exc:
            raise VoiceUnavailable(f"Voice worker unreachable ({exc.__class__.__name__})") from exc
        if response.status_code != 200:
            raise VoiceUnavailable(_worker_error(response))
        try:
            body = response.json()
        except ValueError as exc:
            raise VoiceUnavailable("Voice worker returned an invalid response") from exc
        if not isinstance(body, dict) or not isinstance(body.get("text"), str):
            raise VoiceUnavailable("Voice worker returned an unexpected response")
        return body


def _worker_error(response: httpx.Response) -> str:
    detail = ""
    try:
        body = response.json()
        if isinstance(body, dict) and isinstance(body.get("detail"), str):
            detail = body["detail"]
    except ValueError:
        detail = ""
    if detail:
        return detail[:300]
    return f"Voice worker returned HTTP {response.status_code}"
