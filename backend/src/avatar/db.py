"""Database engine and session helpers."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import Engine, create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Declarative base for all Avatar models."""


def create_db_engine(home: Path) -> Engine:
    """Create the SQLite engine for an Avatar home directory."""

    home.mkdir(parents=True, exist_ok=True)
    db_path = home / "avatar.db"
    engine = create_engine(
        f"sqlite:///{db_path.as_posix()}",
        # Background workers (live calls, clips, memory extraction) share this SQLite file with
        # request handlers; give writers time to finish instead of failing with "database is
        # locked" after sqlite's short default 5s busy timeout.
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.execute("PRAGMA synchronous=NORMAL")
        finally:
            cursor.close()

    return engine


def apply_light_migrations(engine: Engine) -> None:
    """Additive SQLite column migrations for databases created by earlier versions."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "channels" in tables:
        columns = {column["name"] for column in inspector.get_columns("channels")}
        additions = {
            "voice_enabled": "BOOLEAN NOT NULL DEFAULT 0",
            "abilities": "TEXT NOT NULL DEFAULT '[]'",
            "allowed_cidrs": "VARCHAR(1000) NOT NULL DEFAULT ''",
            "rate_limit_per_minute": "INTEGER NOT NULL DEFAULT 0",
            "max_concurrent": "INTEGER NOT NULL DEFAULT 0",
        }
        for column, ddl in additions.items():
            if column not in columns:
                with engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE channels ADD COLUMN {column} {ddl}"))
    if "coach_sessions" in tables:
        columns = {column["name"] for column in inspector.get_columns("coach_sessions")}
        if "plan_id" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text("ALTER TABLE coach_sessions ADD COLUMN plan_id VARCHAR(36)")
                )
    if "messages" in tables:
        columns = {column["name"] for column in inspector.get_columns("messages")}
        additions = {
            "emotion": "VARCHAR(24) NOT NULL DEFAULT 'neutral'",
            "intensity": "FLOAT NOT NULL DEFAULT 0.5",
            "gesture": "VARCHAR(24) NOT NULL DEFAULT 'none'",
            "pause_ms": "INTEGER NOT NULL DEFAULT 0",
            "sources_json": "TEXT NOT NULL DEFAULT '[]'",
            "grounding": "VARCHAR(16) NOT NULL DEFAULT ''",
        }
        for column, ddl in additions.items():
            if column not in columns:
                with engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE messages ADD COLUMN {column} {ddl}"))
    if "knowledge_chunks" in tables:
        columns = {column["name"] for column in inspector.get_columns("knowledge_chunks")}
        if "embedding" not in columns:
            with engine.begin() as connection:
                connection.execute(text("ALTER TABLE knowledge_chunks ADD COLUMN embedding TEXT"))
    if "render_jobs" in tables:
        columns = {column["name"] for column in inspector.get_columns("render_jobs")}
        if "aspect" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text(
                        "ALTER TABLE render_jobs ADD COLUMN aspect VARCHAR(12) NOT NULL "
                        "DEFAULT 'original'"
                    )
                )
        if "captions" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text(
                        "ALTER TABLE render_jobs ADD COLUMN captions VARCHAR(16) NOT NULL "
                        "DEFAULT 'none'"
                    )
                )
    if "personas" in tables:
        columns = {column["name"] for column in inspector.get_columns("personas")}
        if "knowledge_enabled" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text(
                        "ALTER TABLE personas ADD COLUMN knowledge_enabled BOOLEAN NOT NULL "
                        "DEFAULT 0"
                    )
                )
        if "photo_fingerprint" not in columns:
            with engine.begin() as connection:
                connection.execute(
                    text("ALTER TABLE personas ADD COLUMN photo_fingerprint VARCHAR(16)")
                )
        capability_columns = {
            "role_label": "VARCHAR(80) NOT NULL DEFAULT ''",
            "purpose": "VARCHAR(400) NOT NULL DEFAULT ''",
            "enabled_jobs": "TEXT NOT NULL DEFAULT '[]'",
            "tools_enabled": "BOOLEAN NOT NULL DEFAULT 0",
        }
        for column, ddl in capability_columns.items():
            if column not in columns:
                with engine.begin() as connection:
                    connection.execute(text(f"ALTER TABLE personas ADD COLUMN {column} {ddl}"))
    with engine.begin() as connection:
        connection.execute(
            text(
                "CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_fts USING fts5("
                "chunk_id UNINDEXED, document_id UNINDEXED, persona_id UNINDEXED, content)"
            )
        )


def create_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def session_scope(factory: sessionmaker[Session]) -> Iterator[Session]:
    session = factory()
    try:
        yield session
    finally:
        session.close()
