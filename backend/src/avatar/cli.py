"""Command line entry point for Avatar."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import uvicorn

from avatar import __version__
from avatar.app import create_app
from avatar.config import Settings
from avatar.services.backup import BackupError, create_backup, restore_backup
from avatar.services.doctor import format_report, run_doctor


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="avatar", description="Private embodied AI agents.")
    sub = parser.add_subparsers(dest="command")

    serve = sub.add_parser("serve", help="Run the Avatar API and studio")
    serve.add_argument("--host", default="127.0.0.1", help="Bind host (default: loopback)")
    serve.add_argument("--port", type=int, default=8787, help="Bind port (default: 8787)")
    serve.add_argument("--home", type=Path, default=None, help="Avatar home directory")
    serve.add_argument("--web-dist", type=Path, default=None, help="Built web studio directory")
    serve.add_argument("--log-level", default="info")

    doctor = sub.add_parser(
        "doctor",
        help="Check configuration, storage, worker connectivity and GPU/VRAM readiness",
    )
    doctor.add_argument("--json", action="store_true", help="Print the report as JSON")
    doctor.add_argument(
        "--no-probe", action="store_true", help="Skip network probes for worker/JiuwenSwarm"
    )

    backup = sub.add_parser(
        "backup", help="Create a consistent local ZIP backup of the Avatar home"
    )
    backup.add_argument("--output", type=Path, default=None, help="Backup ZIP path")
    backup.add_argument("--home", type=Path, default=None, help="Avatar home directory")

    restore = sub.add_parser("restore", help="Restore an Avatar backup into a home directory")
    restore.add_argument("--from", dest="source", type=Path, required=True, help="Backup ZIP")
    restore.add_argument("--home", type=Path, default=None, help="Destination home directory")
    restore.add_argument(
        "--force",
        action="store_true",
        help="Keep an existing non-empty home aside as <home>.pre-restore-<time>",
    )

    sub.add_parser("version", help="Print the Avatar version")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "version":
        print(f"avatar {__version__}")
        return 0
    if args.command == "doctor":
        report = run_doctor(Settings(), probe=not args.no_probe)
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            print(format_report(report))
        return 0 if report.get("status") != "fail" else 1
    if args.command in {"backup", "restore"}:
        backup_updates = {"home": args.home} if getattr(args, "home", None) is not None else {}
        settings = Settings().model_copy(update=backup_updates)
        try:
            if args.command == "backup":
                summary = create_backup(settings, args.output)
                print(
                    f"Backup written: {summary['output']} "
                    f"({summary['file_count']} files, {summary['bytes']} bytes)"
                )
            else:
                summary = restore_backup(settings, args.source, force=args.force)
                previous = summary.get("previous_home")
                suffix = f" (previous home kept at {previous})" if previous else ""
                print(f"Restored {summary['restored_files']} files into {summary['home']}{suffix}")
        except BackupError as exc:
            print(f"Backup error: {exc}")
            return 1
        return 0
    if args.command != "serve":
        build_parser().print_help()
        return 2

    settings = Settings()
    updates: dict[str, object] = {}
    if args.home is not None:
        updates["home"] = args.home
    if args.web_dist is not None:
        updates["web_dist"] = args.web_dist
    if updates:
        settings = settings.model_copy(update=updates)
    app = create_app(settings)
    uvicorn.run(app, host=args.host, port=args.port, log_level=args.log_level)
    return 0
