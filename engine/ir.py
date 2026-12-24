"""GrapeVine IR (.gv) loader, saver, validator, and lookup helpers."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

FORMAT_ID = "grapevine/1.0"
VALID_KINDS = {"flow", "data", "property", "action"}
VALID_DIRECTIONS = {"in", "out", "local"}
VALID_DATA_TYPES = {"flow", "any", "number", "int", "float", "string", "bool", "vec3"}


def load_graph(path: str | Path) -> dict[str, Any]:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_graph(graph: dict[str, Any], path: str | Path) -> None:
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(graph, f, indent=2)


def find_node(graph: dict[str, Any], node_id: str) -> dict[str, Any] | None:
    for node in graph.get("nodes", []):
        if node.get("id") == node_id:
            return node
    return None


def find_grape(node: dict[str, Any] | None, grape_id: str) -> dict[str, Any] | None:
    if not node:
        return None
    for grape in node.get("grapes", []):
        if grape.get("id") == grape_id:
            return grape
    return None


def find_grape_by_name(node: dict[str, Any] | None, name: str) -> dict[str, Any] | None:
    if not node:
        return None
    for grape in node.get("grapes", []):
        if grape.get("name") == name:
            return grape
    return None


def sanitize_identifier(name: str, fallback: str = "item") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]+", "_", str(name or "")).strip("_")
    if not cleaned:
        return fallback
    return f"_{cleaned}" if cleaned[0].isdigit() else cleaned


def to_pascal_case(name: str, fallback: str = "GrapeVineProgram") -> str:
    words = [w for w in re.sub(r"[^a-zA-Z0-9]+", " ", str(name or "")).split() if w]
    if not words:
        return fallback
    joined = "".join(w[0].upper() + w[1:] for w in words)
    return f"GV{joined}" if joined[0].isdigit() else joined


def validate_graph(graph: dict[str, Any]) -> list[str]:
    """Returns a list of validation error strings (empty list means valid)."""
    errors: list[str] = []
    if not isinstance(graph, dict):
        return ["Graph root must be a JSON object."]

    nodes = graph.get("nodes")
    vines = graph.get("vines")
    if not isinstance(nodes, list):
        errors.append("Missing or invalid `nodes` array.")
        return errors
    if not isinstance(vines, list):
        errors.append("Missing or invalid `vines` array.")
        return errors

    node_ids: set[str] = set()
    grape_index: dict[tuple[str, str], dict[str, Any]] = {}

    for i, node in enumerate(nodes):
        nid = node.get("id")
        if not nid:
            errors.append(f"Node #{i} is missing an `id`.")
            continue
        if nid in node_ids:
            errors.append(f"Duplicate node id: {nid}")
        node_ids.add(nid)

        grapes = node.get("grapes")
        if not isinstance(grapes, list):
            errors.append(f"Node `{nid}` is missing a `grapes` array.")
            continue

        seen_grapes: set[str] = set()
        for j, g in enumerate(grapes):
            gid = g.get("id")
            if not gid:
                errors.append(f"Node `{nid}` grape #{j} is missing an `id`.")
                continue
            if gid in seen_grapes:
                errors.append(f"Duplicate grape id `{gid}` in node `{nid}`.")
            seen_grapes.add(gid)
            if g.get("kind") not in VALID_KINDS:
                errors.append(f"Node `{nid}` grape `{gid}` has invalid kind `{g.get('kind')}`.")
            if g.get("direction") not in VALID_DIRECTIONS:
                errors.append(f"Node `{nid}` grape `{gid}` has invalid direction `{g.get('direction')}`.")
            if g.get("dataType") not in VALID_DATA_TYPES:
                errors.append(f"Node `{nid}` grape `{gid}` has invalid dataType `{g.get('dataType')}`.")
            grape_index[(nid, gid)] = g

    for k, vine in enumerate(vines):
        vid = vine.get("id", f"#{k}")
        frm = vine.get("from", {})
        to = vine.get("to", {})
        f_key = (frm.get("nodeId"), frm.get("grapeId"))
        t_key = (to.get("nodeId"), to.get("grapeId"))
        if f_key not in grape_index:
            errors.append(f"Vine `{vid}` source {f_key} does not exist.")
            continue
        if t_key not in grape_index:
            errors.append(f"Vine `{vid}` target {t_key} does not exist.")
            continue
        fg = grape_index[f_key]
        tg = grape_index[t_key]
        if fg.get("direction") != "out":
            errors.append(f"Vine `{vid}` source `{fg.get('name')}` must have direction `out`.")
        if tg.get("direction") != "in":
            errors.append(f"Vine `{vid}` target `{tg.get('name')}` must have direction `in`.")
        f_flow = fg.get("kind") == "flow" or fg.get("dataType") == "flow"
        t_flow = tg.get("kind") == "flow" or tg.get("dataType") == "flow"
        if f_flow != t_flow:
            errors.append(f"Vine `{vid}` cannot connect flow grape to data grape.")

    return errors
