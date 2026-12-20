"""Diagram: deterministic local outline -> flowchart / mind map SVG renderer.

Rule-based parsing turns plain text outlines into nodes and edges:
- lines containing arrows (``->``, ``=>`` or a Unicode arrow) become a left-to-right flowchart;
- headings, bullets and indentation become a left-to-right mind map.

Layout, label wrapping, palettes and SVG/HTML/JSON exports are fully deterministic and run on
CPU with no LLM or network call. An LLM structure planner is optional later and not required.
"""

from __future__ import annotations

import html
import json
import re
from typing import Any

LABEL = "Local diagram"
NOTE = (
    "Rendered locally with deterministic SVG layout; no LLM or network call is used. "
    "Structure parsing is rule-based (arrows, headings, bullets and indentation)."
)
MAX_TITLE = 120
MAX_OUTLINE = 8000
MAX_NODES = 60
MAX_EDGES = 160
MAX_LABEL = 120

NODE_WIDTH = 200
COL_GAP = 78
ROW_GAP = 24
MARGIN = 36
HEADER_HEIGHT = 88
TITLE_FONT = 22
NODE_FONT = 12.5
NODE_LINE_HEIGHT = 15.0
WRAP_CHARS = 24
MAX_LINES = 3

PALETTES: dict[str, dict[str, str]] = {
    "calm": {
        "id": "calm",
        "title": "Calm",
        "background": "#f5f7fb",
        "surface": "#ffffff",
        "border": "#c8d4e6",
        "text": "#1f2a44",
        "muted": "#5d6f8f",
        "accent": "#4f7cac",
        "edge": "#8ea6c8",
        "root_fill": "#e6eef9",
        "root_text": "#1b2740",
        "section_fill": "#eef3fa",
    },
    "dark": {
        "id": "dark",
        "title": "Dark",
        "background": "#151a23",
        "surface": "#1f2633",
        "border": "#39465c",
        "text": "#eef2f8",
        "muted": "#a5b2c8",
        "accent": "#7aa7e0",
        "edge": "#63769a",
        "root_fill": "#27344a",
        "root_text": "#f4f7fc",
        "section_fill": "#232d3e",
    },
    "forest": {
        "id": "forest",
        "title": "Forest",
        "background": "#f2f7ee",
        "surface": "#ffffff",
        "border": "#bfd3b4",
        "text": "#1f3326",
        "muted": "#57705f",
        "accent": "#3f7a57",
        "edge": "#86ab8c",
        "root_fill": "#dcecd8",
        "root_text": "#183122",
        "section_fill": "#e8f2e3",
    },
}
DEFAULT_STYLE = "calm"
EXPORT_FORMATS = ("svg", "html", "json")
ARROW_RE = re.compile(r"\s*(?:-->|->|=>|→)\s*")
BULLET_RE = re.compile(r"^(?:[-*+•]|\d+[.)])\s+")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.+)$")


def list_palettes() -> list[dict[str, str]]:
    return [dict(palette) for palette in PALETTES.values()]


def _clean_title(value: str) -> str:
    return " ".join(str(value or "").split())[:MAX_TITLE]


def _clean_label(value: str) -> str:
    return " ".join(str(value or "").split())[:MAX_LABEL]


def wrap_label(label: str, max_chars: int = WRAP_CHARS, max_lines: int = MAX_LINES) -> list[str]:
    """Wrap a node label deterministically into a small number of lines."""
    text = " ".join(str(label or "").split())
    if not text:
        return [""]
    if len(text) <= max_chars:
        return [text]
    words: list[str] = []
    for word in text.split(" "):
        while len(word) > max_chars:
            words.append(word[:max_chars])
            word = word[max_chars:]
        if word:
            words.append(word)
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        last = lines[-1]
        lines[-1] = (last[: max_chars - 3].rstrip() + "...") if max_chars > 3 else last[:max_chars]
    return lines


def _node_height(label: str) -> float:
    return max(48.0, len(wrap_label(label)) * NODE_LINE_HEIGHT + 24.0)


def _outline_lines(outline: str) -> list[str]:
    normalized = str(outline or "").replace("\r\n", "\n").replace("\r", "\n")
    raw = normalized.replace("\t", "    ").split("\n")
    return [line.rstrip() for line in raw if line.strip()]


def _parse_flowchart(title: str, lines: list[str]) -> dict[str, Any]:
    nodes: list[dict[str, Any]] = []
    edges: list[dict[str, Any]] = []
    by_key: dict[str, str] = {}
    edge_seen: set[tuple[str, str]] = set()

    def add_node(label: str) -> str | None:
        cleaned = _clean_label(label)
        if not cleaned:
            return None
        key = cleaned.casefold()
        if key in by_key:
            return by_key[key]
        if len(nodes) >= MAX_NODES:
            raise ValueError(f"Outline has too many nodes (max {MAX_NODES})")
        node_id = f"n{len(nodes)}"
        by_key[key] = node_id
        nodes.append(
            {
                "id": node_id,
                "label": cleaned,
                "kind": "node",
                "parent": None,
                "depth": 0,
                "lines": wrap_label(cleaned),
            }
        )
        return node_id

    for line in lines:
        stripped = line.strip()
        stripped = BULLET_RE.sub("", stripped).strip()
        if not stripped:
            continue
        parts = [part.strip() for part in ARROW_RE.split(stripped)]
        parts = [part for part in parts if part]
        if not parts:
            continue
        ids = [add_node(part) for part in parts]
        ids = [item for item in ids if item]
        for left, right in zip(ids, ids[1:], strict=False):
            if left == right:
                continue
            pair = (left, right)
            if pair in edge_seen:
                continue
            if len(edges) >= MAX_EDGES:
                raise ValueError(f"Outline has too many connections (max {MAX_EDGES})")
            edge_seen.add(pair)
            edges.append({"from": left, "to": right, "kind": "flow"})

    if not nodes:
        raise ValueError("Outline needs at least one node")

    # Longest-path layering with a deterministic Kahn pass; cycles keep their best layer.
    incoming: dict[str, int] = {node["id"]: 0 for node in nodes}
    outgoing: dict[str, list[str]] = {node["id"]: [] for node in nodes}
    for edge in edges:
        outgoing[edge["from"]].append(edge["to"])
        incoming[edge["to"]] += 1
    order = [node["id"] for node in nodes]
    layers: dict[str, int] = {node_id: 0 for node_id in order}
    queue = [node_id for node_id in order if incoming[node_id] == 0]
    processed: set[str] = set()
    cursor = 0
    while cursor < len(queue):
        current = queue[cursor]
        cursor += 1
        processed.add(current)
        for target in outgoing[current]:
            layers[target] = max(layers[target], layers[current] + 1)
            incoming[target] -= 1
            if incoming[target] == 0:
                queue.append(target)
    for node_id in order:
        if node_id in processed:
            continue
        for source in order:
            if node_id in outgoing[source] and source in processed:
                layers[node_id] = max(layers[node_id], layers[source] + 1)

    for node in nodes:
        depth = layers[node["id"]]
        node["depth"] = depth
        node["parent"] = None
        node["kind"] = "root" if incoming_from_any(node["id"], edges) == 0 else "node"
        node["width"] = NODE_WIDTH
        node["height"] = round(_node_height(node["label"]), 1)

    max_layer = max(layers.values()) if layers else 0
    columns: dict[int, list[dict[str, Any]]] = {}
    for node in nodes:
        columns.setdefault(layers[node["id"]], []).append(node)
    col_heights: dict[int, float] = {}
    for layer, items in columns.items():
        total = sum(item["height"] for item in items) + ROW_GAP * max(0, len(items) - 1)
        col_heights[layer] = total
    max_col_height = max(col_heights.values()) if col_heights else 0.0
    for layer, items in columns.items():
        x = float(MARGIN + layer * (NODE_WIDTH + COL_GAP))
        y = HEADER_HEIGHT + (max_col_height - col_heights[layer]) / 2.0
        for item in items:
            item["x"] = round(x, 1)
            item["y"] = round(y, 1)
            y += item["height"] + ROW_GAP
    width = max(340.0, MARGIN * 2 + (max_layer + 1) * NODE_WIDTH + max_layer * COL_GAP)
    height = max(220.0, HEADER_HEIGHT + max_col_height + MARGIN + 12)
    for node in nodes:
        node.pop("lines", None)
    return {"kind": "flowchart", "nodes": nodes, "edges": edges, "width": width, "height": height}


def incoming_from_any(node_id: str, edges: list[dict[str, Any]]) -> int:
    return sum(1 for edge in edges if edge["to"] == node_id)


def _parse_hierarchy(title: str, lines: list[str]) -> dict[str, Any]:
    items = list(lines)
    root_label = title
    if not root_label:
        first = items.pop(0)
        stripped = first.strip()
        heading = HEADING_RE.match(stripped)
        root_label = _clean_label(heading.group(2)) if heading else _clean_label(BULLET_RE.sub("", stripped))
    root_label = _clean_label(root_label) or "Diagram"
    nodes: list[dict[str, Any]] = [
        {
            "id": "n0",
            "label": root_label,
            "kind": "root",
            "parent": None,
            "depth": 0,
            "lines": wrap_label(root_label),
        }
    ]
    edges: list[dict[str, Any]] = []
    stack: list[tuple[int, str]] = []
    heading_stack: list[int] = []
    children_map: dict[str, list[str]] = {}

    for line in items:
        stripped = line.strip()
        if not stripped:
            continue
        indent = len(line) - len(line.lstrip(" "))
        heading = HEADING_RE.match(stripped)
        is_heading = heading is not None
        depth_raw: int
        if heading:
            level = min(len(heading.group(1)), 4)
            label = _clean_label(heading.group(2))
            depth_raw = level - 1
            while heading_stack and heading_stack[-1] >= level:
                heading_stack.pop()
            heading_stack.append(level)
            kind = "section"
        else:
            label = _clean_label(BULLET_RE.sub("", stripped))
            base = heading_stack[-1] if heading_stack else 0
            depth_raw = base + (indent // 2)
            kind = "node"
        if not label:
            continue
        if len(nodes) >= MAX_NODES:
            raise ValueError(f"Outline has too many nodes (max {MAX_NODES})")
        while stack and stack[-1][0] >= depth_raw:
            stack.pop()
        parent_id = stack[-1][1] if stack else "n0"
        node_id = f"n{len(nodes)}"
        nodes.append(
            {
                "id": node_id,
                "label": label,
                "kind": kind,
                "parent": parent_id,
                "depth": depth_raw + 1,
                "lines": wrap_label(label),
            }
        )
        edges.append({"from": parent_id, "to": node_id, "kind": "hierarchy"})
        children_map.setdefault(parent_id, []).append(node_id)
        stack.append((depth_raw, node_id))
        if is_heading:
            # Headings are containers; following lines attach to the heading itself.
            stack = [(item_depth, item_id) for item_depth, item_id in stack if item_depth < depth_raw]
            stack.append((depth_raw, node_id))
    if len(edges) >= MAX_EDGES + 1:
        raise ValueError(f"Outline has too many connections (max {MAX_EDGES})")

    index = {node["id"]: node for node in nodes}
    for node in nodes:
        node["width"] = NODE_WIDTH
        node["height"] = round(_node_height(node["label"]), 1)
        node.pop("lines", None)

    max_depth = max(node["depth"] for node in nodes)
    cursor = [float(HEADER_HEIGHT)]

    def place(node_id: str) -> float:
        node = index[node_id]
        children = children_map.get(node_id, [])
        if not children:
            top = cursor[0]
            cursor[0] += node["height"] + ROW_GAP
            center = top + node["height"] / 2.0
        else:
            centers = [place(child) for child in children]
            center = sum(centers) / len(centers)
        node["x"] = round(float(MARGIN + node["depth"] * (NODE_WIDTH + COL_GAP)), 1)
        node["y"] = round(center - node["height"] / 2.0, 1)
        return center

    place("n0")
    width = max(340.0, MARGIN * 2 + (max_depth + 1) * NODE_WIDTH + max_depth * COL_GAP)
    height = max(220.0, cursor[0] + MARGIN - ROW_GAP)
    return {"kind": "mindmap", "nodes": nodes, "edges": edges, "width": width, "height": height}


def _svg_text_lines(lines: list[str], center_x: float, center_y: float, fill: str, weight: str = "500") -> str:
    total = len(lines)
    start_y = center_y - (total - 1) * NODE_LINE_HEIGHT / 2.0 + 4.2
    spans = []
    for index, line in enumerate(lines):
        y = start_y + index * NODE_LINE_HEIGHT
        spans.append(f'<tspan x="{center_x:.1f}" y="{y:.1f}">{html.escape(line)}</tspan>')
    return (
        f'<text font-size="{NODE_FONT}" font-weight="{weight}" fill="{fill}" '
        f'text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif">' + "".join(spans) + "</text>"
    )


def _render_svg(layout: dict[str, Any], title: str, style: str, palette: dict[str, str]) -> str:
    width = layout["width"]
    height = layout["height"]
    nodes = layout["nodes"]
    edges = layout["edges"]
    index = {node["id"]: node for node in nodes}
    parts: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{int(round(width))}" '
        f'height="{int(round(height))}" viewBox="0 0 {int(round(width))} {int(round(height))}" '
        f'role="img" aria-label="{html.escape(title)} diagram">',
        f"<title>{html.escape(title)}</title>",
        "<defs>",
        f'<marker id="diagram-arrow" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" '
        f'orient="auto" markerUnits="strokeWidth"><path d="M0 0L9 4.5L0 9Z" '
        f'fill="{palette["edge"]}"/></marker>',
        "</defs>",
        f'<rect x="0" y="0" width="{width:.0f}" height="{height:.0f}" fill="{palette["background"]}"/>',
        f'<text x="{MARGIN}" y="42" font-size="{TITLE_FONT}" font-weight="700" '
        f'fill="{palette["text"]}" font-family="system-ui, -apple-system, Segoe UI, sans-serif">'
        f"{html.escape(title)}</text>",
        f'<text x="{MARGIN}" y="63" font-size="12" fill="{palette["muted"]}" '
        f'font-family="system-ui, -apple-system, Segoe UI, sans-serif">'
        f"{html.escape(layout['kind'].replace('_', ' ').title())} · {len(nodes)} node(s) · "
        f"{html.escape(palette['title'])} palette</text>",
    ]
    for edge in edges:
        source = index[edge["from"]]
        target = index[edge["to"]]
        x1 = source["x"] + source["width"]
        y1 = source["y"] + source["height"] / 2.0
        x2 = target["x"]
        y2 = target["y"] + target["height"] / 2.0
        span = abs(x2 - x1)
        if x2 >= x1:
            control = max(32.0, span * 0.5)
            c1x, c2x = x1 + control, x2 - control
        else:
            c1x, c2x = x1 + 64.0, x2 - 64.0
        marker = ' marker-end="url(#diagram-arrow)"' if layout["kind"] == "flowchart" else ""
        parts.append(
            f'<path d="M{x1:.1f} {y1:.1f} C{c1x:.1f} {y1:.1f} {c2x:.1f} {y2:.1f} '
            f'{x2:.1f} {y2:.1f}" fill="none" stroke="{palette["edge"]}" stroke-width="2" '
            f'stroke-linecap="round"{marker}/>'
        )
    for node in nodes:
        if node["kind"] == "root":
            fill = palette["root_fill"]
            stroke = palette["accent"]
            text_fill = palette["root_text"]
            stroke_width = 2.2
            weight = "700"
        elif node["kind"] == "section":
            fill = palette["section_fill"]
            stroke = palette["border"]
            text_fill = palette["text"]
            stroke_width = 1.4
            weight = "600"
        else:
            fill = palette["surface"]
            stroke = palette["border"]
            text_fill = palette["text"]
            stroke_width = 1.4
            weight = "500"
        lines = wrap_label(node["label"])
        cx = node["x"] + node["width"] / 2.0
        cy = node["y"] + node["height"] / 2.0
        parts.append(f'<g data-node="{html.escape(node["id"])}" data-kind="{node["kind"]}">')
        parts.append(
            f'<rect x="{node["x"]:.1f}" y="{node["y"]:.1f}" width="{node["width"]:.1f}" '
            f'height="{node["height"]:.1f}" rx="13" fill="{fill}" stroke="{stroke}" '
            f'stroke-width="{stroke_width}"/>'
        )
        parts.append(_svg_text_lines(lines, cx, cy, text_fill, weight))
        parts.append("</g>")
    parts.append("</svg>")
    return "".join(parts)


def _resolve_style(style: str) -> tuple[str, dict[str, str]]:
    style_id = str(style or DEFAULT_STYLE).strip().lower()
    if style_id not in PALETTES:
        raise ValueError(f"style must be one of {', '.join(PALETTES)}")
    return style_id, PALETTES[style_id]


def render_diagram(*, title: str = "", outline: str = "", style: str = DEFAULT_STYLE) -> dict[str, Any]:
    cleaned_title = _clean_title(title)
    raw_outline = str(outline or "")
    if not raw_outline.strip():
        raise ValueError("Outline cannot be empty")
    if len(raw_outline) > MAX_OUTLINE:
        raise ValueError(f"Outline is too long (max {MAX_OUTLINE} characters)")
    style_id, palette = _resolve_style(style)
    lines = _outline_lines(raw_outline)
    if not lines:
        raise ValueError("Outline cannot be empty")
    has_arrows = any(ARROW_RE.search(line.strip()) for line in lines)
    layout = _parse_flowchart(cleaned_title, lines) if has_arrows else _parse_hierarchy(cleaned_title, lines)
    title_text = cleaned_title or "Diagram"
    svg = _render_svg(layout, title_text, style_id, palette)
    nodes = [
        {
            "id": node["id"],
            "label": node["label"],
            "kind": node["kind"],
            "parent": node.get("parent"),
            "depth": node["depth"],
            "x": node["x"],
            "y": node["y"],
            "width": node["width"],
            "height": node["height"],
        }
        for node in layout["nodes"]
    ]
    edges = [dict(edge) for edge in layout["edges"]]
    return {
        "svg": svg,
        "nodes": nodes,
        "edges": edges,
        "title": title_text,
        "style": style_id,
        "style_title": palette["title"],
        "kind": layout["kind"],
        "node_count": len(nodes),
        "edge_count": len(edges),
        "label": LABEL,
        "note": NOTE,
    }


def _html_export(result: dict[str, Any]) -> str:
    return (
        '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
        f'<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{html.escape(result['title'])} - diagram</title>\n<style>\n"
        "body{margin:0;padding:24px;background:#f0f2f6;color:#1f2a44;"
        "font-family:system-ui,-apple-system,Segoe UI,sans-serif;}\n"
        "main{max-width:1040px;margin:0 auto;background:#fff;border-radius:16px;padding:16px;"
        "box-shadow:0 8px 30px rgba(15,23,42,.08);overflow:auto;}\n"
        "header,footer{max-width:1040px;margin:0 auto 12px;}\n"
        "footer{margin-top:12px;color:#5d6f8f;font-size:13px;}\n"
        "main svg{max-width:100%;height:auto;display:block;}\n"
        "</style>\n</head>\n<body>\n"
        f'<header><p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;'
        f'text-transform:uppercase;color:#4f7cac;">{html.escape(result["label"])}</p>'
        f'<h1 style="margin:0;font-size:22px;">{html.escape(result["title"])}</h1></header>\n'
        f"<main>{result['svg']}</main>\n"
        f"<footer>{html.escape(result['note'])} · {result['kind']} · "
        f"{result['node_count']} node(s) · {result['edge_count']} connection(s)</footer>\n"
        "</body>\n</html>\n"
    )


def export_diagram(*, title: str = "", outline: str = "", style: str = DEFAULT_STYLE, format: str = "svg") -> dict[str, Any]:
    fmt = str(format or "svg").strip().lower()
    if fmt not in EXPORT_FORMATS:
        raise ValueError(f"format must be one of {', '.join(EXPORT_FORMATS)}")
    result = render_diagram(title=title, outline=outline, style=style)
    if fmt == "svg":
        return {
            "content": result["svg"],
            "media_type": "image/svg+xml",
            "filename": "diagram.svg",
            "format": fmt,
            "label": LABEL,
            "note": NOTE,
        }
    if fmt == "html":
        return {
            "content": _html_export(result),
            "media_type": "text/html; charset=utf-8",
            "filename": "diagram.html",
            "format": fmt,
            "label": LABEL,
            "note": NOTE,
        }
    payload = {
        "title": result["title"],
        "style": result["style"],
        "kind": result["kind"],
        "nodes": result["nodes"],
        "edges": result["edges"],
        "label": result["label"],
        "note": result["note"],
    }
    return {
        "content": json.dumps(payload, ensure_ascii=False, indent=2),
        "media_type": "application/json",
        "filename": "diagram.json",
        "format": fmt,
        "label": LABEL,
        "note": NOTE,
    }
