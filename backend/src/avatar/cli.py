"""Command line entry point for Avatar."""

from __future__ import annotations

import argparse
from pathlib import Path

import uvicorn

from avatar import __version__
from avatar.app import create_app
from avatar.config import Settings


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="avatar", description="Private embodied AI agents.")
    sub = parser.add_subparsers(dest="command")

    serve = sub.add_parser("serve", help="Run the Avatar API and studio")
    serve.add_argument("--host", default="127.0.0.1", help="Bind host (default: loopback)")
    serve.add_argument("--port", type=int, default=8787, help="Bind port (default: 8787)")
    serve.add_argument("--home", type=Path, default=None, help="Avatar home directory")
    serve.add_argument("--web-dist", type=Path, default=None, help="Built web studio directory")
    serve.add_argument("--log-level", default="info")

    sub.add_parser("version", help="Print the Avatar version")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "version":
        print(f"avatar {__version__}")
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
