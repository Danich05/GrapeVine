"""Python GrapeVine Interpreter / Simulator (mirrors web/js/interpreter.js)."""

from __future__ import annotations

import copy
import math
import random
from typing import Any

from .ir import find_node, find_grape, find_grape_by_name


def _to_str(val: Any) -> str:
    if val is None:
        return "null"
    if isinstance(val, dict) and {"x", "y", "z"}.issubset(val.keys()):
        return f"({float(val['x']):.2f}, {float(val['y']):.2f}, {float(val['z']):.2f})"
    if isinstance(val, bool):
        return "true" if val else "false"
    return str(val)


def _to_num(val: Any) -> float:
    if isinstance(val, bool):
        return 1.0 if val else 0.0
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else 0.0
    try:
        n = float(val)
        return n if math.isfinite(n) else 0.0
    except (TypeError, ValueError):
        return 0.0


def run_graph(
    graph: dict[str, Any],
    *,
    ticks: int = 3,
    delta: float = 0.016,
    max_steps: int = 500,
) -> dict[str, Any]:
    logs: list[dict[str, Any]] = []
    trace: list[dict[str, Any]] = []
    visited_nodes: set[str] = set()
    visited_vines: set[str] = set()
    vine_values: dict[str, str] = {}
    errors: list[str] = []

    variables: dict[str, Any] = {
        v["name"]: copy.deepcopy(v.get("defaultValue"))
        for v in graph.get("variables", [])
        if "name" in v
    }
    transform = {
        "pos": {"x": 0.0, "y": 0.0, "z": 0.0},
        "rot": {"x": 0.0, "y": 0.0, "z": 0.0},
    }
    lists: dict[str, list[str]] = {}
    saved_store: dict[str, Any] = {}
    runtime_outputs: dict[tuple[str, str], Any] = {}
    step_counter = 0

    def log(level: str, message: str, tick: int) -> None:
        logs.append({"level": level, "message": str(message), "tick": tick})

    def record(node: dict[str, Any], detail: str, tick: int) -> None:
        nonlocal step_counter
        step_counter += 1
        visited_nodes.add(node["id"])
        trace.append({
            "step": step_counter,
            "nodeId": node["id"],
            "nodeTitle": node.get("title", node["id"]),
            "nodeType": node.get("type", ""),
            "detail": detail,
            "tick": tick,
        })

    def incoming_vine(node_id: str, grape_id: str) -> dict[str, Any] | None:
        for v in graph.get("vines", []):
            to = v.get("to", {})
            if to.get("nodeId") == node_id and to.get("grapeId") == grape_id:
                return v
        return None

    def outgoing_flows(node_id: str, grape_id: str) -> list[dict[str, Any]]:
        out = []
        for v in graph.get("vines", []):
            frm = v.get("from", {})
            if frm.get("nodeId") == node_id and frm.get("grapeId") == grape_id:
                out.append(v)
        return out

    def eval_input(node: dict[str, Any], name: str, visiting: set[tuple[str, str]]) -> Any:
        grape = find_grape_by_name(node, name)
        if not grape:
            return None
        vine = incoming_vine(node["id"], grape["id"])
        if vine:
            visited_vines.add(vine.get("id", ""))
            src_node = find_node(graph, vine["from"]["nodeId"])
            src_grape = find_grape(src_node, vine["from"]["grapeId"])
            if src_node and src_grape:
                val = eval_output(src_node, src_grape, visiting)
                if vine.get("id"):
                    vine_values[vine["id"]] = _to_str(val)
                return val
        return grape.get("value")

    def eval_output(node: dict[str, Any], grape: dict[str, Any], visiting: set[tuple[str, str]]) -> Any:
        key = (node["id"], grape["id"])
        if key in runtime_outputs:
            return runtime_outputs[key]
        if key in visiting:
            errors.append(f"Cycle detected evaluating {node.get('title')}.{grape.get('name')}")
            return grape.get("value")
        visiting.add(key)
        visited_nodes.add(node["id"])

        ntype = node.get("type")
        result = grape.get("value")
        if ntype in {"value.number", "value.string", "value.bool", "value.vec3"}:
            result = grape.get("value")
        elif ntype == "var.get":
            vname = str(eval_input(node, "varName", visiting) or "")
            result = variables.get(vname)
        elif ntype == "math.binary":
            op = str(eval_input(node, "op", visiting) or "+")
            a = _to_num(eval_input(node, "a", visiting))
            b = _to_num(eval_input(node, "b", visiting))
            if op == "+":
                result = a + b
            elif op == "-":
                result = a - b
            elif op == "*":
                result = a * b
            elif op == "/":
                result = 0.0 if b == 0 else a / b
            elif op == "%":
                result = 0.0 if b == 0 else a % b
            elif op == "^":
                result = math.pow(a, b)
            else:
                result = a + b
        elif ntype == "math.clamp":
            val = _to_num(eval_input(node, "value", visiting))
            lo = _to_num(eval_input(node, "min", visiting))
            hi = _to_num(eval_input(node, "max", visiting))
            result = min(max(val, lo), hi)
        elif ntype == "math.lerp":
            a = _to_num(eval_input(node, "a", visiting))
            b = _to_num(eval_input(node, "b", visiting))
            t = _to_num(eval_input(node, "t", visiting))
            result = a + (b - a) * t
        elif ntype == "math.random":
            lo_raw = _to_num(eval_input(node, "min", visiting))
            hi_raw = _to_num(eval_input(node, "max", visiting))
            whole = bool(eval_input(node, "whole", visiting))
            lo, hi = min(lo_raw, hi_raw), max(lo_raw, hi_raw)
            result = float(random.randint(math.ceil(lo), math.floor(hi))) if whole and math.floor(hi) >= math.ceil(lo) else random.uniform(lo, hi)
        elif ntype == "math.round":
            result = round(_to_num(eval_input(node, "value", visiting)))
        elif ntype == "logic.compare":
            op = str(eval_input(node, "op", visiting) or "==")
            a = eval_input(node, "a", visiting)
            b = eval_input(node, "b", visiting)
            if op == "==":
                result = a == b
            elif op == "!=":
                result = a != b
            elif op == "<":
                result = _to_num(a) < _to_num(b)
            elif op == "<=":
                result = _to_num(a) <= _to_num(b)
            elif op == ">":
                result = _to_num(a) > _to_num(b)
            elif op == ">=":
                result = _to_num(a) >= _to_num(b)
            else:
                result = False
        elif ntype == "logic.gate":
            op = str(eval_input(node, "op", visiting) or "AND")
            a = bool(eval_input(node, "a", visiting))
            b = bool(eval_input(node, "b", visiting))
            if op == "AND":
                result = a and b
            elif op == "OR":
                result = a or b
            elif op == "NOT":
                result = not a
            else:
                result = a and b
        elif ntype == "string.concat":
            a = _to_str(eval_input(node, "a", visiting))
            b = _to_str(eval_input(node, "b", visiting))
            sep = str(eval_input(node, "separator", visiting) or "")
            result = f"{a}{sep}{b}"
        elif ntype == "string.format":
            tpl = str(eval_input(node, "template", visiting) or "")
            a = _to_str(eval_input(node, "a", visiting))
            b = _to_str(eval_input(node, "b", visiting))
            result = tpl.replace("{a}", a).replace("{b}", b)
        elif ntype == "list.has":
            ln = str(eval_input(node, "listName", visiting) or "inventory")
            item = str(eval_input(node, "item", visiting) or "")
            result = item in lists.get(ln, [])
        elif ntype == "data.load":
            k = str(eval_input(node, "key", visiting) or "")
            fb = eval_input(node, "fallback", visiting)
            result = saved_store.get(k, fb)

        visiting.discard(key)
        return result

    def exec_flow_from(node: dict[str, Any], flow_name: str, tick: int) -> None:
        g = find_grape_by_name(node, flow_name)
        if not g:
            return
        for vine in outgoing_flows(node["id"], g["id"]):
            visited_vines.add(vine.get("id", ""))
            nxt = find_node(graph, vine["to"]["nodeId"])
            if nxt:
                exec_node(nxt, tick)

    def exec_node(node: dict[str, Any], tick: int) -> None:
        if step_counter >= max_steps:
            msg = f"Step limit ({max_steps}) reached — stopping execution."
            if msg not in errors:
                errors.append(msg)
            return

        ntype = node.get("type")
        if ntype == "event.start":
            record(node, "Program started", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "event.update":
            dg = find_grape_by_name(node, "delta")
            if dg:
                runtime_outputs[(node["id"], dg["id"])] = delta
            record(node, f"Tick {tick} (delta={delta:.3f}s)", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "event.key":
            key_name = str(eval_input(node, "key", set()) or "Space")
            record(node, f"Key pressed: {key_name}", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "control.every":
            interval = _to_num(eval_input(node, "interval", set()) or 1)
            record(node, f"Timer every {interval}s", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "game.on_touch":
            tag = str(eval_input(node, "tag", set()) or "Coin")
            og = find_grape_by_name(node, "otherName")
            if og:
                runtime_outputs[(node["id"], og["id"])] = tag
            record(node, f"Touched '{tag}'", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "ui.on_click":
            btn = str(eval_input(node, "buttonId", set()) or "PlayButton")
            record(node, f"Button clicked: {btn}", tick)
            exec_flow_from(node, "next", tick)
        elif ntype == "game.damage":
            vname = str(eval_input(node, "varName", set()) or "health")
            amt = _to_num(eval_input(node, "amount", set()))
            cur = _to_num(variables.get(vname, 100))
            variables[vname] = max(0.0, cur - amt)
            record(node, f"{vname} -= {amt} -> {variables[vname]}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "game.heal":
            vname = str(eval_input(node, "varName", set()) or "health")
            amt = _to_num(eval_input(node, "amount", set()))
            max_hp = _to_num(eval_input(node, "maxHealth", set()) or 100)
            cur = _to_num(variables.get(vname, 100))
            variables[vname] = min(max_hp, cur + amt)
            record(node, f"{vname} += {amt} -> {variables[vname]}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "game.play_sound":
            snd = str(eval_input(node, "soundName", set()) or "sound")
            vol = _to_num(eval_input(node, "volume", set()) or 1.0)
            record(node, f"Play sound '{snd}'", tick)
            log("info", f"[Audio] Playing '{snd}' (vol {vol:.1f})", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "game.spawn_fx":
            fx = str(eval_input(node, "effectName", set()) or "Sparkles")
            pos = eval_input(node, "position", set()) or {"x": 0, "y": 0, "z": 0}
            record(node, f"Spawn FX '{fx}'", tick)
            log("info", f"[FX] Spawned '{fx}' at {_to_str(pos)}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "list.add":
            ln = str(eval_input(node, "listName", set()) or "inventory")
            item = str(eval_input(node, "item", set()) or "")
            lists.setdefault(ln, []).append(item)
            record(node, f"Added '{item}' to {ln}", tick)
            log("info", f"[Inventory] {ln}: [{', '.join(lists[ln])}]", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "list.remove":
            ln = str(eval_input(node, "listName", set()) or "inventory")
            item = str(eval_input(node, "item", set()) or "")
            if item in lists.get(ln, []):
                lists[ln].remove(item)
            record(node, f"Removed '{item}' from {ln}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "ui.set_text":
            lbl = str(eval_input(node, "labelId", set()) or "Label")
            txt = _to_str(eval_input(node, "text", set()))
            record(node, f'{lbl}.text = "{txt}"', tick)
            log("info", f'[UI] {lbl}: "{txt}"', tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "ui.popup":
            title = str(eval_input(node, "title", set()) or "Notice")
            msg = _to_str(eval_input(node, "message", set()))
            record(node, f"Popup '{title}'", tick)
            log("info", f"[Popup: {title}] {msg}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "data.save":
            k = str(eval_input(node, "key", set()) or "data")
            val = eval_input(node, "value", set())
            saved_store[k] = val
            record(node, f"Saved '{k}' = {_to_str(val)}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "net.fetch":
            url = str(eval_input(node, "url", set()) or "")
            rg = find_grape_by_name(node, "response")
            sim = f'{{"ok":true,"url":"{url}"}}'
            if rg:
                runtime_outputs[(node["id"], rg["id"])] = sim
            record(node, f"Fetch {url}", tick)
            log("info", f"[Web] Simulated fetch from {url}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "var.set":
            vname = str(eval_input(node, "varName", set()) or "")
            val = eval_input(node, "value", set())
            if vname:
                variables[vname] = val
            record(node, f"{vname} = {_to_str(val)}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "var.change":
            vname = str(eval_input(node, "varName", set()) or "")
            amt = _to_num(eval_input(node, "amount", set()))
            if vname:
                variables[vname] = _to_num(variables.get(vname, 0)) + amt
            record(node, f"{vname} += {amt} -> {_to_str(variables.get(vname))}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "control.branch":
            cond = bool(eval_input(node, "condition", set()))
            record(node, f"condition -> {'then' if cond else 'else'}", tick)
            exec_flow_from(node, "then" if cond else "else", tick)
        elif ntype == "control.loop":
            start = int(_to_num(eval_input(node, "start", set())))
            end = int(_to_num(eval_input(node, "end", set())))
            step_raw = int(_to_num(eval_input(node, "step", set())))
            step = 1 if step_raw == 0 else step_raw
            idx_g = find_grape_by_name(node, "index")
            record(node, f"for ({start}..{end}, step {step})", tick)
            for count, i in enumerate(range(start, end, step)):
                if count >= 100 or step_counter >= max_steps:
                    break
                if idx_g:
                    runtime_outputs[(node["id"], idx_g["id"])] = i
                exec_flow_from(node, "body", tick)
            exec_flow_from(node, "completed", tick)
        elif ntype == "control.sequence":
            record(node, "Sequence", tick)
            exec_flow_from(node, "then_1", tick)
            exec_flow_from(node, "then_2", tick)
        elif ntype == "control.wait":
            secs = _to_num(eval_input(node, "seconds", set()))
            record(node, f"Wait {secs}s (simulated)", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "unity.set_position":
            pos = eval_input(node, "position", set()) or {"x": 0, "y": 0, "z": 0}
            transform["pos"] = {"x": _to_num(pos.get("x")), "y": _to_num(pos.get("y")), "z": _to_num(pos.get("z"))}
            record(node, f"Set pos {_to_str(transform['pos'])}", tick)
            log("info", f"[Transform] Position set to {_to_str(transform['pos'])}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "unity.transform_move":
            d = eval_input(node, "direction", set()) or {"x": 0, "y": 0, "z": 0}
            speed = _to_num(eval_input(node, "speed", set()))
            dt = _to_num(eval_input(node, "delta", set()))
            dx, dy, dz = _to_num(d.get("x")) * speed * dt, _to_num(d.get("y")) * speed * dt, _to_num(d.get("z")) * speed * dt
            transform["pos"]["x"] += dx
            transform["pos"]["y"] += dy
            transform["pos"]["z"] += dz
            record(node, f"Move d=({dx:.3f}, {dy:.3f}, {dz:.3f})", tick)
            log("info", f"[Transform] Moved by ({dx:.3f}, {dy:.3f}, {dz:.3f}) -> pos {_to_str(transform['pos'])}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "unity.transform_rotate":
            a = eval_input(node, "axis", set()) or {"x": 0, "y": 0, "z": 0}
            dt = _to_num(eval_input(node, "delta", set()))
            rx, ry, rz = _to_num(a.get("x")) * dt, _to_num(a.get("y")) * dt, _to_num(a.get("z")) * dt
            transform["rot"]["x"] += rx
            transform["rot"]["y"] += ry
            transform["rot"]["z"] += rz
            record(node, f"Rotate d=({rx:.2f}, {ry:.2f}, {rz:.2f})", tick)
            log("info", f"[Transform] Rotated -> euler {_to_str(transform['rot'])}", tick)
            exec_flow_from(node, "out", tick)
        elif ntype == "io.log":
            msg = eval_input(node, "message", set())
            level = str(eval_input(node, "level", set()) or "info")
            record(node, f"log({level}): {_to_str(msg)}", tick)
            log(level if level in {"info", "warn", "error"} else "info", _to_str(msg), tick)
            exec_flow_from(node, "out", tick)
        else:
            label = eval_input(node, "label", set())
            record(node, f"Custom({label})" if label else "Custom Bunch", tick)
            exec_flow_from(node, "out", tick)

    start_nodes = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    entry_extras = [n for n in graph.get("nodes", []) if n.get("type") in {"event.key", "game.on_touch", "ui.on_click", "control.every"}]
    update_nodes = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    if not start_nodes and not update_nodes and not entry_extras:
        errors.append("No entry event found (add a 'When Game Starts', 'When Key Pressed', 'When Button Clicked', or 'Every Frame' bunch to run).")
    else:
        for s in start_nodes:
            exec_node(s, 0)
        for k in entry_extras:
            exec_node(k, 0)
        for t in range(1, max(0, ticks) + 1):
            if not update_nodes:
                break
            for u in update_nodes:
                exec_node(u, t)

    return {
        "logs": logs,
        "trace": trace,
        "visitedNodes": sorted(visited_nodes),
        "visitedVines": sorted(visited_vines),
        "vineValues": vine_values,
        "variables": variables,
        "errors": errors,
    }
