"""Command line entry point for the Avatar GPU worker."""

from __future__ import annotations

import argparse

import uvicorn

from avatar_worker import __version__
from avatar_worker.app import create_app
from avatar_worker.config import WorkerSettings


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="avatar-worker", description="Avatar GPU worker.")
    sub = parser.add_subparsers(dest="command")
    serve = sub.add_parser("serve", help="Run the Avatar worker API")
    serve.add_argument("--host", default=None)
    serve.add_argument("--port", type=int, default=None)
    serve.add_argument("--device", default=None)
    serve.add_argument("--log-level", default="info")
    sub.add_parser("version", help="Print the worker version")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "version":
        print(f"avatar-worker {__version__}")
        return 0
    if args.command != "serve":
        parser.print_help()
        return 2
    settings = WorkerSettings()
    updates: dict[str, object] = {}
    if args.host is not None:
        updates["host"] = args.host
    if args.port is not None:
        updates["port"] = args.port
    if args.device is not None:
        updates["device"] = args.device
    if updates:
        settings = settings.model_copy(update=updates)
    app = create_app(settings)
    uvicorn.run(app, host=settings.host, port=settings.port, log_level=args.log_level)
    return 0
