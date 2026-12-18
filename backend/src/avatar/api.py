"""HTTP API for Avatar."""

from __future__ import annotations

import importlib.util
import re
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from avatar import APP_NAME, __version__
from avatar.config import Settings
from avatar.models import Conversation, Memory, Message, Persona
from avatar.modes import MODES
from avatar.schemas import (
    ApprovalRequest,
    ApprovalResponse,
    Capabilities,
    ChatResponse,
    ConversationCreate,
    ConversationDetail,
    ConversationRead,
    HealthRead,
    MemoryCreate,
    MemoryRead,
    MessageCreate,
    MessageRead,
    MetaRead,
    ModeInfo,
    NoteRead,
    PendingActionRead,
    PersonaCreate,
    PersonaRead,
    PersonaUpdate,
    PresenterDraftRead,
    PresenterDraftRequest,
    ProviderInfo,
    TranscriptionRead,
    TTSRequest,
    VideoRequest,
    VoiceOption,
    VoicesRead,
    VoiceStatus,
)
from avatar.services.audit import AuditLog
from avatar.services.chat import (
    ChatError,
    list_messages,
    send_agent_message,
    send_message,
    touch_conversation,
)
from avatar.services.llm import ChatMessage, LLMError, LLMProvider
from avatar.services.media import (
    PHOTO_CONTENT_TYPES,
    MediaError,
    read_persona_voice,
    read_voice_upload,
    remove_persona_media,
    remove_persona_voice,
    save_persona_photo,
    save_persona_voice,
)
from avatar.services.openjiuwen_agent import AgentError, OpenJiuwenManager, PendingAction
from avatar.services.voice import VoiceClient, VoiceUnavailable

router = APIRouter()

ALLOWED_AUDIO_UPLOAD_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/mpeg",
    "audio/mp3",
    "audio/ogg",
    "audio/mp4",
    "audio/aac",
    "audio/flac",
    "video/webm",
}


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_session(request: Request) -> Iterator[Session]:
    factory = request.app.state.session_factory
    session: Session = factory()
    try:
        yield session
    finally:
        session.close()


def get_llm(request: Request) -> LLMProvider:
    llm: LLMProvider = request.app.state.llm
    return llm


def get_voice(request: Request) -> VoiceClient:
    voice: VoiceClient = request.app.state.voice
    return voice


def get_agent_manager(request: Request) -> OpenJiuwenManager:
    manager: OpenJiuwenManager | None = getattr(request.app.state, "agent_manager", None)
    if manager is None:
        manager = OpenJiuwenManager(request.app.state.settings)
        request.app.state.agent_manager = manager
    return manager


def _agent_runtime_ready(settings: Settings, llm: LLMProvider) -> bool:
    if settings.assistant_runtime.strip().lower() != "openjiuwen":
        return False
    if llm.is_mock or settings.llm_provider.strip().lower() == "mock":
        return False
    if not (settings.llm_base_url and settings.llm_model and settings.llm_api_key):
        return False
    return importlib.util.find_spec("openjiuwen") is not None


def _pending_action_read(action: PendingAction | None) -> PendingActionRead | None:
    if action is None:
        return None
    return PendingActionRead(
        tool_name=action.tool_name,
        summary=action.summary,
        interrupt_kind=action.interrupt_kind,
        expires_at=action.expires_at,
    )


def _now() -> datetime:
    return datetime.now(UTC)


def serialize_persona(persona: Persona) -> PersonaRead:
    photo_url = None
    if persona.photo_path:
        stamp = int(persona.updated_at.timestamp()) if persona.updated_at else 0
        photo_url = f"/api/personas/{persona.id}/photo?v={stamp}"
    return PersonaRead(
        id=persona.id,
        name=persona.name,
        tagline=persona.tagline,
        mode=persona.mode,  # type: ignore[arg-type]
        language=persona.language,
        system_prompt=persona.system_prompt,
        voice_id=persona.voice_id,
        photo_url=photo_url,
        voice_ready=bool(persona.voice_sample_path),
        is_preset=persona.is_preset,
        created_at=persona.created_at,
        updated_at=persona.updated_at,
    )


def _get_persona(session: Session, persona_id: str) -> Persona:
    persona = session.get(Persona, persona_id)
    if persona is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Persona not found")
    return persona


def _get_conversation(session: Session, conversation_id: str) -> Conversation:
    conversation = session.get(Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    return conversation


@router.get("/health", response_model=HealthRead)
def health(settings: Settings = Depends(get_settings)) -> HealthRead:
    return HealthRead(
        app=APP_NAME,
        version=__version__,
        llm_provider=settings.llm_provider,
        llm_configured=settings.llm_configured,
    )


@router.get("/meta", response_model=MetaRead)
def meta(
    settings: Settings = Depends(get_settings), llm: LLMProvider = Depends(get_llm)
) -> MetaRead:
    modes = [
        ModeInfo(id=spec.id, label=spec.label, description=spec.description)  # type: ignore[arg-type]
        for spec in MODES.values()
    ]
    configured = settings.llm_configured or not llm.is_mock
    return MetaRead(
        app=APP_NAME,
        version=__version__,
        modes=modes,
        provider=ProviderInfo(
            llm_provider=llm.name,
            llm_model=llm.model,
            llm_configured=configured,
            mock=llm.is_mock,
        ),
        capabilities=Capabilities(
            voice=settings.worker_configured,
            speech_to_text=settings.worker_configured,
            tools=_agent_runtime_ready(settings, llm),
        ),
    )


# --- Voice worker proxy -------------------------------------------------------


NOTE_FILENAME = re.compile(r"^note-[A-Za-z0-9-]+\.md$")


@router.get("/audit")
def list_audit(
    settings: Settings = Depends(get_settings),
    limit: int = Query(default=100, ge=1, le=500),
) -> list[dict[str, Any]]:
    return AuditLog(settings.home).recent(limit)


@router.get("/notes", response_model=list[NoteRead])
def list_notes(settings: Settings = Depends(get_settings)) -> list[NoteRead]:
    directory = settings.home / "notes"
    if not directory.is_dir():
        return []
    notes: list[NoteRead] = []
    for path in directory.glob("*.md"):
        if not path.is_file() or not NOTE_FILENAME.match(path.name):
            continue
        try:
            content = path.read_text(encoding="utf-8")
            created = datetime.fromtimestamp(path.stat().st_mtime, UTC)
        except OSError:
            continue
        notes.append(NoteRead(id=path.name, content=content.strip(), created_at=created))
    notes.sort(key=lambda note: note.created_at, reverse=True)
    return notes


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(note_id: str, settings: Settings = Depends(get_settings)) -> None:
    if not NOTE_FILENAME.match(note_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    directory = (settings.home / "notes").resolve()
    candidate = (settings.home / "notes" / note_id).resolve()
    if not candidate.is_relative_to(directory) or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    candidate.unlink(missing_ok=True)


@router.get("/voice/status", response_model=VoiceStatus)
def voice_status(voice: VoiceClient = Depends(get_voice)) -> VoiceStatus:
    return VoiceStatus(**voice.status())


@router.get("/voices", response_model=VoicesRead)
def voices(voice: VoiceClient = Depends(get_voice)) -> VoicesRead:
    try:
        raw = voice.voices()
    except VoiceUnavailable:
        return VoicesRead(voices=[], default_voice="default")
    options: list[VoiceOption] = []
    for item in raw.get("voices", []):
        if not isinstance(item, dict) or not isinstance(item.get("id"), str):
            continue
        languages = item.get("languages")
        options.append(
            VoiceOption(
                id=item["id"],
                name=str(item.get("name", item["id"])),
                languages=[str(x) for x in languages] if isinstance(languages, list) else [],
                clone=bool(item.get("clone", False)),
            )
        )
    return VoicesRead(
        voices=options,
        default_voice=str(raw.get("default_voice", "default")),
    )


def _persona_voice_audio(
    persona: Persona,
    settings: Settings,
) -> tuple[bytes, str, str, str] | None:
    if not persona.voice_sample_path:
        return None
    try:
        return read_persona_voice(settings.media_root, persona.id, persona.voice_sample_path)
    except OSError:
        return None


@router.post("/tts")
def text_to_speech(
    payload: TTSRequest,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    voice: VoiceClient = Depends(get_voice),
) -> Response:
    text = payload.text.strip()
    if not text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text cannot be empty"
        )
    reference_audio: tuple[str, bytes, str] | None = None
    reference_text = ""
    effective_voice = payload.voice_id
    if payload.persona_id:
        persona = _get_persona(session, payload.persona_id)
        custom = _persona_voice_audio(persona, settings)
        if custom is not None:
            sample_bytes, filename, content_type, reference_text = custom
            reference_audio = (filename, sample_bytes, content_type)
        elif effective_voice in {"", "default"} and persona.voice_id.strip() not in {"", "custom"}:
            effective_voice = persona.voice_id.strip()
    try:
        audio = voice.synthesize(
            text,
            language=payload.language,
            voice_id=effective_voice or "default",
            reference_audio=reference_audio,
            reference_text=reference_text,
        )
    except VoiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    return Response(content=audio, media_type="audio/wav")


def _resolve_speech_language(text: str, language: str) -> str:
    requested = language.strip().lower().replace("_", "-")
    if requested and requested != "auto":
        return requested.split("-")[0] or "en"
    if any("\u4e00" <= char <= "\u9fff" for char in text):
        return "zh"
    if any("\u0400" <= char <= "\u04ff" for char in text):
        return "ru"
    return "en"


@router.post("/presenter/draft", response_model=PresenterDraftRead)
def presenter_draft(
    payload: PresenterDraftRequest,
    session: Session = Depends(get_session),
    llm: LLMProvider = Depends(get_llm),
) -> PresenterDraftRead:
    persona = _get_persona(session, payload.persona_id)
    brief = payload.brief.strip()
    if not brief:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Brief cannot be empty"
        )
    tone = (
        f" Persona guidance: {persona.system_prompt.strip()}"
        if persona.system_prompt.strip()
        else ""
    )
    system_prompt = (
        "You are an editor preparing a short spoken script for a talking avatar video. "
        f"The presenter's name is {persona.name}.{tone} "
        "Rewrite the user's brief as 2–5 short, natural, easy-to-speak sentences. "
        "Write for the ear: no markdown, no headings, no emoji, no scene directions, "
        "no quotes around the script. Output only the spoken words, at most 1200 characters."
    )
    try:
        script = llm.complete(
            [
                ChatMessage(role="system", content=system_prompt),
                ChatMessage(role="user", content=brief),
            ]
        )
    except LLMError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Presenter drafting failed",
        ) from exc
    cleaned = " ".join(script.split())[:2000]
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The language model returned an empty script",
        )
    return PresenterDraftRead(script=cleaned)


@router.post("/personas/{persona_id}/video")
def persona_video(
    persona_id: str,
    payload: VideoRequest,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    voice: VoiceClient = Depends(get_voice),
) -> Response:
    persona = _get_persona(session, persona_id)
    if not persona.photo_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add a photo to this persona to enable lip-synced video replies",
        )
    media_root = settings.media_root.resolve()
    photo_path = (settings.media_root / persona.photo_path).resolve()
    if not photo_path.is_relative_to(media_root) or not photo_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Persona photo not found")
    text = payload.text.strip()
    if not text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Text cannot be empty"
        )
    language = _resolve_speech_language(text, payload.language)
    photo_bytes = photo_path.read_bytes()
    photo_type = PHOTO_CONTENT_TYPES.get(photo_path.suffix.lower(), "image/png")
    reference_audio: tuple[str, bytes, str] | None = None
    reference_text = ""
    effective_voice = payload.voice_id
    custom = _persona_voice_audio(persona, settings)
    if custom is not None:
        sample_bytes, filename, content_type, reference_text = custom
        reference_audio = (filename, sample_bytes, content_type)
    elif effective_voice in {"", "default"} and persona.voice_id.strip() not in {"", "custom"}:
        effective_voice = persona.voice_id.strip()
    try:
        audio = voice.synthesize(
            text,
            language=language,
            voice_id=effective_voice or "default",
            reference_audio=reference_audio,
            reference_text=reference_text,
        )
        video = voice.lipsync(
            photo_bytes,
            f"avatar{photo_path.suffix.lower()}",
            photo_type,
            audio,
            "speech.wav",
            "audio/wav",
        )
    except VoiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    return Response(content=video, media_type="video/mp4")


@router.post("/stt", response_model=TranscriptionRead)
async def speech_to_text(
    audio: UploadFile = File(...),
    settings: Settings = Depends(get_settings),
    voice: VoiceClient = Depends(get_voice),
) -> TranscriptionRead:
    content_type = (audio.content_type or "").split(";")[0].strip().lower()
    if content_type and content_type not in ALLOWED_AUDIO_UPLOAD_TYPES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Unsupported audio type",
        )
    data = await audio.read(settings.max_audio_upload_bytes + 1)
    if len(data) > settings.max_audio_upload_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Audio upload is too large",
        )
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Audio upload is empty")
    try:
        result = voice.transcribe(
            data,
            filename=(audio.filename or "speech.webm")[:80],
            content_type=content_type or "application/octet-stream",
        )
    except VoiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    return TranscriptionRead(
        text=result.get("text", ""),
        language=result.get("language"),
        duration_seconds=result.get("duration_seconds"),
    )


# --- Personas -----------------------------------------------------------------


@router.get("/personas", response_model=list[PersonaRead])
def list_personas(session: Session = Depends(get_session)) -> list[PersonaRead]:
    personas = session.scalars(select(Persona).order_by(Persona.created_at, Persona.name))
    return [serialize_persona(p) for p in personas]


@router.post("/personas", response_model=PersonaRead, status_code=status.HTTP_201_CREATED)
def create_persona(payload: PersonaCreate, session: Session = Depends(get_session)) -> PersonaRead:
    persona = Persona(
        name=payload.name.strip(),
        tagline=payload.tagline.strip(),
        mode=payload.mode,
        language=payload.language.strip(),
        system_prompt=payload.system_prompt.strip(),
        voice_id=payload.voice_id.strip(),
    )
    session.add(persona)
    session.commit()
    session.refresh(persona)
    return serialize_persona(persona)


@router.get("/personas/{persona_id}", response_model=PersonaRead)
def get_persona(persona_id: str, session: Session = Depends(get_session)) -> PersonaRead:
    return serialize_persona(_get_persona(session, persona_id))


@router.patch("/personas/{persona_id}", response_model=PersonaRead)
def update_persona(
    persona_id: str,
    payload: PersonaUpdate,
    session: Session = Depends(get_session),
) -> PersonaRead:
    persona = _get_persona(session, persona_id)
    updates = payload.model_dump(exclude_unset=True)
    for key, value in updates.items():
        if isinstance(value, str):
            value = value.strip()
        setattr(persona, key, value)
    persona.updated_at = _now()
    session.commit()
    session.refresh(persona)
    return serialize_persona(persona)


@router.delete("/personas/{persona_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_persona(
    persona_id: str,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> None:
    persona = _get_persona(session, persona_id)
    session.delete(persona)
    session.commit()
    remove_persona_media(settings.media_root, persona_id)


@router.post("/personas/{persona_id}/photo", response_model=PersonaRead)
async def upload_persona_photo(
    persona_id: str,
    photo: UploadFile = File(...),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> PersonaRead:
    persona = _get_persona(session, persona_id)
    try:
        relative = await save_persona_photo(
            photo, settings.media_root, persona.id, settings.max_upload_bytes
        )
    except MediaError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    persona.photo_path = relative
    persona.updated_at = _now()
    session.commit()
    session.refresh(persona)
    return serialize_persona(persona)


@router.post("/personas/{persona_id}/voice", response_model=PersonaRead)
async def upload_persona_voice(
    persona_id: str,
    voice_sample: UploadFile = File(...),
    consent: bool = Form(default=False),
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    voice: VoiceClient = Depends(get_voice),
) -> PersonaRead:
    if not consent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit consent is required to clone a voice sample",
        )
    persona = _get_persona(session, persona_id)
    try:
        data, extension, content_type = await read_voice_upload(
            voice_sample, settings.max_audio_upload_bytes
        )
    except MediaError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    try:
        result = voice.transcribe(data, f"voice_sample{extension}", content_type)
    except VoiceUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)
        ) from exc
    transcript = str(result.get("text", "")).strip()
    if not transcript:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not transcribe speech from the voice sample",
        )
    relative = save_persona_voice(settings.media_root, persona.id, data, extension, transcript)
    persona.voice_sample_path = relative
    persona.voice_id = "custom"
    persona.updated_at = _now()
    session.commit()
    session.refresh(persona)
    return serialize_persona(persona)


@router.delete("/personas/{persona_id}/voice", status_code=status.HTTP_204_NO_CONTENT)
def delete_persona_voice(
    persona_id: str,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> None:
    persona = _get_persona(session, persona_id)
    remove_persona_voice(settings.media_root, persona.id)
    persona.voice_sample_path = None
    persona.voice_id = ""
    persona.updated_at = _now()
    session.commit()


@router.get("/personas/{persona_id}/photo")
def get_persona_photo(
    persona_id: str,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    persona = _get_persona(session, persona_id)
    if not persona.photo_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Persona has no photo")
    media_root = settings.media_root.resolve()
    candidate = (settings.media_root / persona.photo_path).resolve()
    if not candidate.is_relative_to(media_root) or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Photo not found")
    return FileResponse(candidate)


# --- Memories -----------------------------------------------------------------


@router.get("/personas/{persona_id}/memories", response_model=list[MemoryRead])
def list_memories(persona_id: str, session: Session = Depends(get_session)) -> list[Memory]:
    _get_persona(session, persona_id)
    stmt = (
        select(Memory).where(Memory.persona_id == persona_id).order_by(Memory.created_at, Memory.id)
    )
    return list(session.scalars(stmt))


@router.post(
    "/personas/{persona_id}/memories",
    response_model=MemoryRead,
    status_code=status.HTTP_201_CREATED,
)
def add_memory(
    persona_id: str,
    payload: MemoryCreate,
    session: Session = Depends(get_session),
) -> Memory:
    _get_persona(session, persona_id)
    memory = Memory(persona_id=persona_id, content=payload.content.strip())
    session.add(memory)
    session.commit()
    session.refresh(memory)
    return memory


@router.delete(
    "/personas/{persona_id}/memories/{memory_id}", status_code=status.HTTP_204_NO_CONTENT
)
def delete_memory(persona_id: str, memory_id: str, session: Session = Depends(get_session)) -> None:
    _get_persona(session, persona_id)
    memory = session.get(Memory, memory_id)
    if memory is None or memory.persona_id != persona_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Memory not found")
    session.delete(memory)
    session.commit()


# --- Conversations -------------------------------------------------------------


@router.get("/conversations", response_model=list[ConversationRead])
def list_conversations(session: Session = Depends(get_session)) -> list[Conversation]:
    return list(session.scalars(select(Conversation).order_by(Conversation.updated_at.desc())))


@router.post("/conversations", response_model=ConversationRead, status_code=status.HTTP_201_CREATED)
def create_conversation(
    payload: ConversationCreate, session: Session = Depends(get_session)
) -> Conversation:
    persona = _get_persona(session, payload.persona_id)
    title = (payload.title or "New conversation").strip() or "New conversation"
    conversation = Conversation(persona_id=persona.id, mode=persona.mode, title=title)
    session.add(conversation)
    session.commit()
    session.refresh(conversation)
    return conversation


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: str, session: Session = Depends(get_session)
) -> ConversationDetail:
    conversation = _get_conversation(session, conversation_id)
    return ConversationDetail(
        id=conversation.id,
        persona_id=conversation.persona_id,
        title=conversation.title,
        mode=conversation.mode,  # type: ignore[arg-type]
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[MessageRead.model_validate(m) for m in list_messages(session, conversation.id)],
    )


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: str, session: Session = Depends(get_session)) -> None:
    conversation = _get_conversation(session, conversation_id)
    session.delete(conversation)
    session.commit()


def _extract_memories_task(
    session_factory: sessionmaker[Session],
    settings: Settings,
    llm: LLMProvider,
    persona_id: str,
    user_text: str,
    assistant_text: str,
) -> None:
    from avatar.services.memory import extract_memories

    session = session_factory()
    try:
        extract_memories(session, settings, llm, persona_id, user_text, assistant_text)
    except Exception:
        session.rollback()
    finally:
        session.close()


@router.post("/conversations/{conversation_id}/messages", response_model=ChatResponse)
def post_message(
    conversation_id: str,
    payload: MessageCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    session: Session = Depends(get_session),
    settings: Settings = Depends(get_settings),
    llm: LLMProvider = Depends(get_llm),
) -> ChatResponse:
    conversation = _get_conversation(session, conversation_id)
    if len(payload.content) > settings.max_message_chars:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Message is longer than {settings.max_message_chars} characters",
        )
    persona = _get_persona(session, conversation.persona_id)
    pending: PendingAction | None = None
    use_agent = persona.mode == "assistant" and _agent_runtime_ready(settings, llm)
    try:
        if use_agent:
            manager = get_agent_manager(request)
            user_message, assistant_message, pending = send_agent_message(
                session, settings, manager, conversation, persona, payload.content
            )
        else:
            user_message, assistant_message = send_message(
                session, settings, llm, conversation, persona, payload.content
            )
    except (ChatError, LLMError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except AgentError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    if (
        not use_agent
        and settings.auto_memory
        and not llm.is_mock
        and persona.mode in {"companion", "coach"}
        and not pending
    ):
        background_tasks.add_task(
            _extract_memories_task,
            request.app.state.session_factory,
            settings,
            llm,
            persona.id,
            payload.content,
            assistant_message.content,
        )
    return ChatResponse(
        conversation=ConversationRead.model_validate(conversation),
        user_message=MessageRead.model_validate(user_message),
        assistant_message=MessageRead.model_validate(assistant_message),
        pending_action=_pending_action_read(pending),
    )


@router.post("/conversations/{conversation_id}/approvals", response_model=ApprovalResponse)
def approve_action(
    conversation_id: str,
    payload: ApprovalRequest,
    request: Request,
    session: Session = Depends(get_session),
) -> ApprovalResponse:
    conversation = _get_conversation(session, conversation_id)
    manager = get_agent_manager(request)
    try:
        result = manager.resolve(conversation_id, payload.approved)
    except AgentError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    assistant_message = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=result.text,
    )
    conversation.messages.append(assistant_message)
    touch_conversation(conversation)
    session.commit()
    session.refresh(assistant_message)
    session.refresh(conversation)
    return ApprovalResponse(
        conversation=ConversationRead.model_validate(conversation),
        assistant_message=MessageRead.model_validate(assistant_message),
        pending_action=_pending_action_read(result.pending_action),
    )
