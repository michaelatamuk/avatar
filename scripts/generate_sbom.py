#!/usr/bin/env python3
"""Generate a CycloneDX 1.5 software bill of materials for Avatar.

The SBOM lists:
- declared Python dependencies from backend/pyproject.toml and worker/pyproject.toml (with
  installed versions when the package is importable, or with ``--include-installed`` for every
  installed distribution in the current environment);
- the full resolved JavaScript dependency tree from web/package-lock.json (with dev flags);
- optional external engines, model weights and binaries that setup scripts download (Qwen3-TTS,
  Whisper large-v3, MuseTalk 1.5, FFmpeg static build) with their licence notes.

Usage:
    python scripts/generate_sbom.py --out dist/sbom.cdx.json
    python scripts/generate_sbom.py --include-installed --out dist/sbom.cdx.json
"""

from __future__ import annotations

import argparse
import datetime as dt
import importlib.metadata as metadata
import json
import re
import sys
import tomllib
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]

EXTERNAL_COMPONENTS: list[dict[str, Any]] = [
    {
        "name": "Qwen3-TTS 1.7B CustomVoice / Base model weights",
        "version": "external",
        "license": "Apache-2.0 (verify model card)",
        "note": "Downloaded separately by the GPU worker; weights not bundled in this repository.",
        "category": "model-weights",
    },
    {
        "name": "Whisper large-v3 model weights",
        "version": "external",
        "license": "MIT",
        "note": "Fetched by faster-whisper on the GPU worker; not bundled.",
        "category": "model-weights",
    },
    {
        "name": "MuseTalk 1.5",
        "version": "1.5",
        "license": "MIT (code); third-party checkpoints have their own terms",
        "note": "Installed by deploy/setup-musetalk.sh; weights and auxiliary checkpoints are not bundled.",
        "category": "engine",
    },
    {
        "name": "FFmpeg static build (MuseTalk third_party)",
        "version": "external",
        "license": "LGPL/GPL depending on build configuration",
        "note": "Installed by deploy/setup-musetalk.sh; not committed.",
        "category": "binary",
    },
    {
        "name": "openJiuwen agent runtime",
        "version": "optional extra (>=0.1.21,<0.2)",
        "license": "Apache-2.0",
        "note": "Installed via backend[agent]; ReActAgent runtime and interrupt rails.",
        "category": "framework",
    },
]

NAME_SPEC = re.compile(r"^\s*([A-Za-z0-9_.\-\[\]]+)")


def _strip_extras(name: str) -> str:
    return re.sub(r"\[.*\]$", "", name).strip()


def _normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _installed_version(name: str) -> str | None:
    try:
        return metadata.version(_strip_extras(name))
    except metadata.PackageNotFoundError:
        return None


def _parse_requirement(raw: str) -> tuple[str, str]:
    raw = raw.strip()
    match = NAME_SPEC.match(raw)
    name = _strip_extras(match.group(1)) if match else raw
    constraint = raw[len(match.group(1)) :].strip() if match else ""
    return name, constraint or "unspecified"


def _python_dependencies(include_installed: bool) -> tuple[dict[str, dict[str, Any]], set[str]]:
    components: dict[str, dict[str, Any]] = {}
    declared_keys: set[str] = set()
    for rel in ("backend/pyproject.toml", "worker/pyproject.toml"):
        path = ROOT / rel
        if not path.is_file():
            continue
        data = tomllib.loads(path.read_text(encoding="utf-8"))
        project = data.get("project", {})
        groups: list[tuple[str, list[str]]] = [("runtime", list(project.get("dependencies", [])))]
        optional = project.get("optional-dependencies", {})
        if isinstance(optional, dict):
            for extra, deps in optional.items():
                if extra == "dev" or not isinstance(deps, list):
                    continue
                groups.append((f"extra:{extra}", list(deps)))
        for group, deps in groups:
            for raw in deps:
                if not isinstance(raw, str):
                    continue
                name, constraint = _parse_requirement(raw)
                key = _normalize(name)
                declared_keys.add(key)
                installed = _installed_version(name)
                version = installed or constraint
                components[key] = {
                    "name": name,
                    "version": version,
                    "constraint": constraint,
                    "installed": installed is not None,
                    "group": group,
                    "source": rel,
                }
    if include_installed:
        for dist in metadata.distributions():
            name = dist.metadata.get("Name") or ""
            version = dist.version or ""
            if not name or not version:
                continue
            key = _normalize(name)
            if key in components:
                components[key]["version"] = version
                components[key]["installed"] = True
                continue
            license_text = dist.metadata.get("License-Expression") or dist.metadata.get("License")
            components[key] = {
                "name": name,
                "version": version,
                "constraint": "",
                "installed": True,
                "group": "transitive-installed",
                "source": "environment",
                "license": license_text.strip()[:120] if isinstance(license_text, str) and license_text.strip() else None,
            }
    return components, declared_keys


def _npm_components() -> list[dict[str, Any]]:
    lock_path = ROOT / "web" / "package-lock.json"
    if not lock_path.is_file():
        return []
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    packages = lock.get("packages", {})
    components: list[dict[str, Any]] = []
    for path, info in packages.items():
        if not path or not isinstance(info, dict):
            continue
        version = info.get("version")
        if not version:
            continue
        marker = "node_modules/"
        if marker in path:
            name = path.rsplit(marker, 1)[-1]
        else:
            name = lock.get("name", "avatar-web")
        if info.get("link"):
            continue
        license_value = info.get("license")
        components.append(
            {
                "name": name,
                "version": str(version),
                "dev": bool(info.get("dev")),
                "optional": bool(info.get("optional")),
                "license": license_value if isinstance(license_value, str) else None,
            }
        )
    components.sort(key=lambda item: (item["name"], item["version"]))
    return components


def build_sbom(include_installed: bool = False) -> dict[str, Any]:
    backend = tomllib.loads((ROOT / "backend" / "pyproject.toml").read_text(encoding="utf-8"))
    project = backend.get("project", {})
    app_name = str(project.get("name", "avatar-runtime"))
    app_version = str(project.get("version", "0.0.0"))
    components: list[dict[str, Any]] = []

    python_components, _ = _python_dependencies(include_installed)
    for key in sorted(python_components):
        item = python_components[key]
        properties = [
            {"name": "avatar:ecosystem", "value": "python"},
            {"name": "avatar:group", "value": item["group"]},
            {"name": "avatar:source", "value": item["source"]},
        ]
        if item.get("constraint"):
            properties.append({"name": "avatar:versionConstraint", "value": item["constraint"]})
        if item.get("installed"):
            properties.append({"name": "avatar:installed", "value": "true"})
        component: dict[str, Any] = {
            "type": "library",
            "bom-ref": f"pypi:{key}@{item['version']}",
            "name": item["name"],
            "version": str(item["version"]),
            "purl": f"pkg:pypi/{key}@{item['version']}",
            "properties": properties,
        }
        if item.get("license"):
            component["licenses"] = [{"license": {"name": item["license"]}}]
        components.append(component)

    for item in _npm_components():
        purl_name = item["name"].replace("@", "%40") if item["name"].startswith("@") else item["name"]
        properties = [
            {"name": "avatar:ecosystem", "value": "npm"},
            {"name": "avatar:dev", "value": "true" if item["dev"] else "false"},
        ]
        if item["optional"]:
            properties.append({"name": "avatar:optional", "value": "true"})
        component = {
            "type": "library",
            "bom-ref": f"npm:{item['name']}@{item['version']}@{'dev' if item['dev'] else 'prod'}",
            "name": item["name"],
            "version": item["version"],
            "purl": f"pkg:npm/{purl_name}@{item['version']}",
            "properties": properties,
        }
        if item.get("license"):
            component["licenses"] = [{"license": {"name": item["license"]}}]
        components.append(component)

    for item in EXTERNAL_COMPONENTS:
        slug = re.sub(r"[^a-z0-9]+", "-", item["name"].lower()).strip("-")
        components.append(
            {
                "type": "library",
                "bom-ref": f"external:{slug}@{item['version']}",
                "name": item["name"],
                "version": item["version"],
                "licenses": [{"license": {"name": item["license"]}}],
                "properties": [
                    {"name": "avatar:ecosystem", "value": "external"},
                    {"name": "avatar:category", "value": item["category"]},
                    {"name": "avatar:note", "value": item["note"]},
                ],
            }
        )

    return {
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "version": 1,
        "metadata": {
            "timestamp": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
            "tools": {
                "components": [
                    {
                        "type": "application",
                        "name": "avatar-generate-sbom",
                        "version": app_version,
                    }
                ]
            },
            "component": {
                "type": "application",
                "bom-ref": f"avatar@{app_version}",
                "name": app_name,
                "version": app_version,
                "licenses": [{"license": {"name": "Apache-2.0"}}],
            },
            "supplier": {"name": "Avatar contributors"},
        },
        "components": components,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", default="dist/sbom.cdx.json", help="Output JSON path")
    parser.add_argument(
        "--include-installed",
        action="store_true",
        help="Also include every distribution installed in the current Python environment",
    )
    args = parser.parse_args(argv)
    sbom = build_sbom(include_installed=args.include_installed)
    out = Path(args.out)
    if not out.is_absolute():
        out = ROOT / out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(sbom, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    counts: dict[str, int] = {}
    for component in sbom["components"]:
        for prop in component.get("properties", []):
            if prop["name"] == "avatar:ecosystem":
                counts[prop["value"]] = counts.get(prop["value"], 0) + 1
    print(f"Wrote {out} with {len(sbom['components'])} components {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
