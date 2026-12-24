"""Python multi-language transpilers for GrapeVine (mirrors web/js/transpilers.js)."""

from __future__ import annotations

import json
import math
from typing import Any, Callable

from .ir import (
    find_node,
    find_grape,
    find_grape_by_name,
    sanitize_identifier,
    to_pascal_case,
)


def _incoming_vine(graph: dict[str, Any], node_id: str, grape_id: str) -> dict[str, Any] | None:
    for v in graph.get("vines", []):
        to = v.get("to", {})
        if to.get("nodeId") == node_id and to.get("grapeId") == grape_id:
            return v
    return None


def _outgoing_flows(graph: dict[str, Any], node_id: str, grape_id: str) -> list[dict[str, Any]]:
    return [
        v for v in graph.get("vines", [])
        if v.get("from", {}).get("nodeId") == node_id and v.get("from", {}).get("grapeId") == grape_id
    ]


def _esc_str(s: Any) -> str:
    return (
        str("" if s is None else s)
        .replace("\\", "\\\\")
        .replace('"', '\\"')
        .replace("\n", "\\n")
        .replace("\r", "")
    )


def _fmt_num(v: Any) -> str:
    try:
        n = float(0 if v is None else v)
        if not math.isfinite(n):
            return "0"
        return str(int(n)) if n.is_integer() else str(n)
    except (TypeError, ValueError):
        return "0"


def _fmt_float_cs(v: Any) -> str:
    s = _fmt_num(v)
    return f"{s}f" if "." in s else f"{s}.0f"


def _collect_exposed_props(graph: dict[str, Any]) -> list[dict[str, Any]]:
    skip = {"value.number", "value.string", "value.bool", "value.vec3"}
    out = []
    for node in graph.get("nodes", []):
        if node.get("type") in skip:
            continue
        for g in node.get("grapes", []):
            props = g.get("properties") or {}
            if g.get("kind") == "property" and props.get("exposed"):
                if g.get("direction") == "in" and _incoming_vine(graph, node["id"], g["id"]):
                    continue
                base = sanitize_identifier(g.get("name", "prop"), "prop")
                suffix = sanitize_identifier(node["id"][-4:], "0")
                out.append({"node": node, "grape": g, "field": f"{base}_{suffix}"})
    return out


class _Codegen:
    def __init__(self, graph: dict[str, Any], lang: str) -> None:
        self.graph = graph
        self.lang = lang
        self.props = _collect_exposed_props(graph)
        self.prop_map = {
            (p["node"]["id"], p["grape"]["id"]): p["field"] for p in self.props
        }
        self.loop_index_map: dict[str, str] = {}
        self.var_set = {v["name"] for v in graph.get("variables", []) if "name" in v}

    def var_ref(self, name: str) -> str:
        return sanitize_identifier(name, "var0")

    def lit(self, dtype: str, val: Any) -> str:
        lang = self.lang
        is_lua = lang in {"roblox_luau", "love2d"}
        if val is None:
            if lang == "python":
                return "None"
            if lang == "c":
                return "0"
            if lang == "unreal_cpp":
                return "nullptr"
            return "nil" if is_lua else "null"
        if dtype == "vec3" or (isinstance(val, dict) and "x" in val):
            x, y, z = val.get("x", 0), val.get("y", 0), val.get("z", 0)
            if lang == "csharp":
                return f"new Vector3({_fmt_float_cs(x)}, {_fmt_float_cs(y)}, {_fmt_float_cs(z)})"
            if lang == "gdscript":
                return f"Vector3({_fmt_num(x)}, {_fmt_num(y)}, {_fmt_num(z)})"
            if lang == "unreal_cpp":
                return f"FVector({_fmt_float_cs(x)}, {_fmt_float_cs(y)}, {_fmt_float_cs(z)})"
            if lang == "roblox_luau":
                return f"Vector3.new({_fmt_num(x)}, {_fmt_num(y)}, {_fmt_num(z)})"
            if lang == "c":
                return f"(GVVec3){{ {_fmt_float_cs(x)}, {_fmt_float_cs(y)}, {_fmt_float_cs(z)} }}"
            if lang == "python":
                return f"({_fmt_num(x)}, {_fmt_num(y)}, {_fmt_num(z)})"
            return f"{{ x: {_fmt_num(x)}, y: {_fmt_num(y)}, z: {_fmt_num(z)} }}"
        if dtype == "bool" or isinstance(val, bool):
            b = bool(val)
            if lang == "python":
                return "True" if b else "False"
            if lang == "c":
                return "1" if b else "0"
            return "true" if b else "false"
        if dtype == "string" or isinstance(val, str):
            if lang == "unreal_cpp":
                return f'FString(TEXT("{_esc_str(val)}"))'
            return f'"{_esc_str(val)}"'
        if dtype == "int":
            return str(int(float(val or 0)))
        if dtype == "float":
            return _fmt_float_cs(val) if lang in {"csharp", "c", "unreal_cpp"} else _fmt_num(val)
        return _fmt_num(val)

    def expr_input(self, node: dict[str, Any], name: str, visiting: set[tuple[str, str]] | None = None) -> str:
        visiting = set() if visiting is None else visiting
        g = find_grape_by_name(node, name)
        if not g:
            return self.lit("number", 0)
        key = (node["id"], g["id"])
        vine = _incoming_vine(self.graph, node["id"], g["id"])
        if vine:
            src_n = find_node(self.graph, vine["from"]["nodeId"])
            src_g = find_grape(src_n, vine["from"]["grapeId"])
            if src_n and src_g:
                return self.expr_output(src_n, src_g, visiting)
        if key in self.prop_map:
            field = self.prop_map[key]
            if self.lang == "python":
                return f"self.{field}"
            if self.lang in {"typescript", "javascript"}:
                return f"this.{field}"
            return field
        return self.lit(g.get("dataType", "any"), g.get("value"))

    def expr_output(self, node: dict[str, Any], grape: dict[str, Any], visiting: set[tuple[str, str]]) -> str:
        key = (node["id"], grape["id"])
        if node["id"] in self.loop_index_map and grape.get("name") == "index":
            return self.loop_index_map[node["id"]]
        if node.get("type") == "event.update" and grape.get("name") == "delta":
            if self.lang == "csharp":
                return "Time.deltaTime"
            if self.lang == "unreal_cpp":
                return "DeltaTime"
            if self.lang == "love2d":
                return "dt"
            return "delta"
        if key in visiting:
            return self.lit(grape.get("dataType", "any"), grape.get("value"))
        visiting.add(key)

        ntype = node.get("type")
        lang = self.lang
        out = self.lit(grape.get("dataType", "any"), grape.get("value"))

        if ntype in {"value.number", "value.string", "value.bool", "value.vec3"}:
            out = self.lit(grape.get("dataType", "any"), grape.get("value"))
        elif ntype == "var.get":
            name = str((find_grape_by_name(node, "varName") or {}).get("value", "value"))
            vid = self.var_ref(name)
            if lang == "python":
                out = f"self.{vid}"
            elif lang in {"typescript", "javascript"}:
                out = f"this.{vid}"
            else:
                out = vid
        elif ntype == "math.binary":
            op = str((find_grape_by_name(node, "op") or {}).get("value", "+"))
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            if op == "^":
                if lang == "csharp":
                    out = f"Mathf.Pow({a}, {b})"
                elif lang == "unreal_cpp":
                    out = f"FMath::Pow({a}, {b})"
                elif lang == "c":
                    out = f"powf({a}, {b})"
                elif lang == "gdscript":
                    out = f"pow({a}, {b})"
                elif lang in {"roblox_luau", "love2d"}:
                    out = f"({a} ^ {b})"
                else:
                    out = f"({a} ** {b})"
            else:
                out = f"({a} {op} {b})"
        elif ntype == "math.clamp":
            val = self.expr_input(node, "value", visiting)
            lo = self.expr_input(node, "min", visiting)
            hi = self.expr_input(node, "max", visiting)
            if lang == "csharp":
                out = f"Mathf.Clamp({val}, {lo}, {hi})"
            elif lang == "unreal_cpp":
                out = f"FMath::Clamp({val}, {lo}, {hi})"
            elif lang == "gdscript":
                out = f"clamp({val}, {lo}, {hi})"
            elif lang == "roblox_luau":
                out = f"math.clamp({val}, {lo}, {hi})"
            elif lang == "love2d":
                out = f"math.max({lo}, math.min({hi}, {val}))"
            elif lang == "python":
                out = f"max({lo}, min({hi}, {val}))"
            elif lang == "c":
                out = f"gv_clamp({val}, {lo}, {hi})"
            else:
                out = f"Math.min(Math.max({val}, {lo}), {hi})"
        elif ntype == "math.lerp":
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            t = self.expr_input(node, "t", visiting)
            if lang == "csharp":
                out = f"Mathf.Lerp({a}, {b}, {t})"
            elif lang == "unreal_cpp":
                out = f"FMath::Lerp({a}, {b}, {t})"
            elif lang == "gdscript":
                out = f"lerp({a}, {b}, {t})"
            else:
                out = f"({a} + ({b} - {a}) * {t})"
        elif ntype == "math.random":
            lo = self.expr_input(node, "min", visiting)
            hi = self.expr_input(node, "max", visiting)
            whole = bool((find_grape_by_name(node, "whole") or {}).get("value", True))
            if lang == "csharp":
                out = f"Random.Range((int){lo}, (int){hi} + 1)" if whole else f"Random.Range({lo}, {hi})"
            elif lang == "unreal_cpp":
                out = f"FMath::RandRange((int32){lo}, (int32){hi})" if whole else f"FMath::FRandRange({lo}, {hi})"
            elif lang == "gdscript":
                out = f"randi_range(int({lo}), int({hi}))" if whole else f"randf_range({lo}, {hi})"
            elif lang == "roblox_luau":
                out = f"math.random({lo}, {hi})" if whole else f"({lo} + math.random() * ({hi} - {lo}))"
            elif lang == "love2d":
                out = f"love.math.random({lo}, {hi})" if whole else f"({lo} + love.math.random() * ({hi} - {lo}))"
            elif lang == "python":
                out = f"random.randint(int({lo}), int({hi}))" if whole else f"random.uniform({lo}, {hi})"
            elif lang == "c":
                out = f"((int)({lo}) + rand() % ((int)({hi}) - (int)({lo}) + 1))" if whole else f"({lo} + ((float)rand() / RAND_MAX) * ({hi} - {lo}))"
            else:
                out = f"Math.floor(Math.random() * ({hi} - {lo} + 1) + {lo})" if whole else f"(Math.random() * ({hi} - {lo}) + {lo})"
        elif ntype == "math.round":
            val = self.expr_input(node, "value", visiting)
            if lang == "csharp":
                out = f"Mathf.RoundToInt({val})"
            elif lang == "unreal_cpp":
                out = f"FMath::RoundToInt({val})"
            elif lang == "gdscript":
                out = f"roundi({val})"
            elif lang == "roblox_luau":
                out = f"math.round({val})"
            elif lang == "love2d":
                out = f"math.floor({val} + 0.5)"
            elif lang == "python":
                out = f"round({val})"
            elif lang == "c":
                out = f"(int)roundf({val})"
            else:
                out = f"Math.round({val})"
        elif ntype == "logic.compare":
            op = str((find_grape_by_name(node, "op") or {}).get("value", "=="))
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            lua_op = "~=" if op == "!=" and lang in {"roblox_luau", "love2d"} else op
            out = f"({a} {lua_op} {b})"
        elif ntype == "logic.gate":
            op = str((find_grape_by_name(node, "op") or {}).get("value", "AND"))
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            word_bool = lang in {"python", "gdscript", "roblox_luau", "love2d"}
            if op == "NOT":
                out = f"(not {a})" if word_bool else f"(!{a})"
            elif op == "OR":
                out = f"({a} or {b})" if word_bool else f"({a} || {b})"
            else:
                out = f"({a} and {b})" if word_bool else f"({a} && {b})"
        elif ntype == "string.concat":
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            sep = _esc_str((find_grape_by_name(node, "separator") or {}).get("value", ""))
            if lang == "python":
                out = f'f"{{{a}}}{sep}{{{b}}}"'
            elif lang == "csharp":
                out = f'$"\u007b{a}\u007d{sep}\u007b{b}\u007d"'
            elif lang == "gdscript":
                mid = f' + "{sep}" + ' if sep else " + "
                out = f"str({a}){mid}str({b})"
            elif lang in {"roblox_luau", "love2d"}:
                mid = f' .. "{sep}" .. ' if sep else " .. "
                out = f"tostring({a}){mid}tostring({b})"
            elif lang == "unreal_cpp":
                out = f'({a} + FString(TEXT("{sep}")) + {b})'
            elif lang == "c":
                out = f"gv_concat_str({a}, {b})"
            else:
                mid = f' + "{sep}" + ' if sep else " + "
                out = f"String({a}){mid}String({b})"
        elif ntype == "string.format":
            tpl = str((find_grape_by_name(node, "template") or {}).get("value", ""))
            a = self.expr_input(node, "a", visiting)
            b = self.expr_input(node, "b", visiting)
            esc = _esc_str(tpl)
            if lang == "csharp":
                out = f'$"{esc.replace("{a}", "{" + a + "}").replace("{b}", "{" + b + "}")}"'
            elif lang == "python":
                out = f'f"{esc.replace("{a}", "{" + a + "}").replace("{b}", "{" + b + "}")}"'
            elif lang in {"javascript", "typescript", "vscode_ext"}:
                js_tpl = esc.replace("`", "\\`").replace("{a}", "${" + a + "}").replace("{b}", "${" + b + "}")
                out = f"`{js_tpl}`"
            elif lang == "gdscript":
                gd_tpl = esc.replace("{a}", "%s").replace("{b}", "%s")
                args = []
                if "{a}" in tpl:
                    args.append(f"str({a})")
                if "{b}" in tpl:
                    args.append(f"str({b})")
                out = f'"{gd_tpl}" % [{", ".join(args)}]' if args else f'"{gd_tpl}"'
            elif lang in {"roblox_luau", "love2d"}:
                l_tpl = esc.replace("{a}", "%s").replace("{b}", "%s")
                args = []
                if "{a}" in tpl:
                    args.append(f"tostring({a})")
                if "{b}" in tpl:
                    args.append(f"tostring({b})")
                out = f'string.format("{l_tpl}", {", ".join(args)})' if args else f'"{l_tpl}"'
            elif lang == "unreal_cpp":
                out = f'FString(TEXT("{esc}"))'
            else:
                out = f'"{esc}" /* a={a}, b={b} */'
        elif ntype == "list.has":
            ln = sanitize_identifier(str((find_grape_by_name(node, "listName") or {}).get("value", "inventory")))
            item = self.expr_input(node, "item", visiting)
            if lang == "python":
                out = f"({item} in {ln})"
            elif lang == "gdscript":
                out = f"{ln}.has({item})"
            elif lang in {"csharp", "unreal_cpp"}:
                out = f"{ln}.Contains({item})"
            elif is_lua := lang in {"roblox_luau", "love2d"}:
                out = f"(table.find({ln}, {item}) ~= nil)"
            elif lang == "c":
                out = f"0 /* has({ln}, {item}) */"
            else:
                out = f"{ln}.includes({item})"
        elif ntype == "data.load":
            k = _esc_str((find_grape_by_name(node, "key") or {}).get("value", "data"))
            fb = self.expr_input(node, "fallback", visiting)
            if lang == "csharp":
                out = f'PlayerPrefs.GetString("{k}", System.Convert.ToString({fb}))'
            elif lang in {"javascript", "typescript"}:
                out = f'(localStorage.getItem("{k}") ?? {fb})'
            else:
                out = f'{fb} /* load("{k}") */'
        elif ntype == "game.on_touch":
            tag = str((find_grape_by_name(node, "tag") or {}).get("value", "Coin"))
            out = self.lit("string", tag)
        elif ntype == "net.fetch":
            url = _esc_str((find_grape_by_name(node, "url") or {}).get("value", ""))
            out = f'"response_from_{url}"'

        visiting.discard(key)
        return out

    def emit_flow(self, node: dict[str, Any], flow_name: str, indent: str, lines: list[str], depth: int) -> None:
        g = find_grape_by_name(node, flow_name)
        if not g:
            return
        for v in _outgoing_flows(self.graph, node["id"], g["id"]):
            nxt = find_node(self.graph, v["to"]["nodeId"])
            if nxt:
                self.emit_node(nxt, indent, lines, depth + 1)

    def emit_node(self, node: dict[str, Any], indent: str, lines: list[str], depth: int = 0) -> None:
        if depth > 64:
            lines.append(f"{indent}// Max recursion depth reached")
            return
        lang = self.lang
        is_lua = lang in {"roblox_luau", "love2d"}
        pad = "    "
        semi = "" if lang in {"python", "gdscript"} or is_lua else ";"
        ntype = node.get("type")

        if ntype == "event.start":
            self.emit_flow(node, "next", indent, lines, depth)
        elif ntype == "event.update":
            self.emit_flow(node, "next", indent, lines, depth)
        elif ntype == "event.key":
            key_name = str((find_grape_by_name(node, "key") or {}).get("value", "Space"))
            body: list[str] = []
            self.emit_flow(node, "next", indent + pad, body, depth)
            if lang == "csharp":
                lines.append(f"{indent}if (Input.GetKeyDown(KeyCode.{key_name})) {{")
                lines.extend(body)
                lines.append(f"{indent}}}")
            elif lang == "unreal_cpp":
                ue_key = "SpaceBar" if key_name == "Space" else key_name
                lines.append(f"{indent}if (APlayerController* PC = GetWorld() ? GetWorld()->GetFirstPlayerController() : nullptr) {{")
                lines.append(f"{indent}    if (PC->WasInputKeyJustPressed(EKeys::{ue_key})) {{")
                self.emit_flow(node, "next", indent + pad + pad, lines, depth)
                lines.append(f"{indent}    }}")
                lines.append(f"{indent}}}")
            elif lang == "gdscript":
                lines.append(f'{indent}if Input.is_action_just_pressed("{_esc_str(key_name)}"):')
                lines.extend(body or [f"{indent}{pad}pass"])
            elif lang == "roblox_luau":
                lines.append(f"{indent}if input.KeyCode == Enum.KeyCode.{key_name} then")
                lines.extend(body)
                lines.append(f"{indent}end")
            elif lang == "love2d":
                lines.append(f'{indent}if key == "{_esc_str(key_name.lower())}" then')
                lines.extend(body)
                lines.append(f"{indent}end")
            elif lang == "python":
                lines.append(f"{indent}# When key '{key_name}' pressed")
                self.emit_flow(node, "next", indent, lines, depth)
            else:
                lines.append(f"{indent}// When key '{key_name}' pressed")
                self.emit_flow(node, "next", indent, lines, depth)
        elif ntype == "var.set":
            name = str((find_grape_by_name(node, "varName") or {}).get("value", "value"))
            vid = self.var_ref(name)
            val = self.expr_input(node, "value")
            target = (
                f"self.{vid}" if lang == "python"
                else f"this.{vid}" if lang in {"typescript", "javascript"}
                else vid
            )
            if name not in self.var_set and lang == "c":
                lines.append(f"{indent}float {target} = {val};")
            else:
                lines.append(f"{indent}{target} = {val}{semi}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "var.change":
            name = str((find_grape_by_name(node, "varName") or {}).get("value", "value"))
            vid = self.var_ref(name)
            amt = self.expr_input(node, "amount")
            target = (
                f"self.{vid}" if lang == "python"
                else f"this.{vid}" if lang in {"typescript", "javascript"}
                else vid
            )
            lines.append(f"{indent}{target} += {amt}{semi}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "control.branch":
            cond = self.expr_input(node, "condition")
            then_l: list[str] = []
            else_l: list[str] = []
            self.emit_flow(node, "then", indent + pad, then_l, depth)
            self.emit_flow(node, "else", indent + pad, else_l, depth)
            if lang in {"python", "gdscript"}:
                lines.append(f"{indent}if {cond}:")
                lines.extend(then_l or [f"{indent}{pad}pass"])
                if else_l:
                    lines.append(f"{indent}else:")
                    lines.extend(else_l)
            elif is_lua:
                lines.append(f"{indent}if {cond} then")
                lines.extend(then_l)
                if else_l:
                    lines.append(f"{indent}else")
                    lines.extend(else_l)
                lines.append(f"{indent}end")
            else:
                lines.append(f"{indent}if ({cond}) {{")
                lines.extend(then_l)
                if else_l:
                    lines.append(f"{indent}}} else {{")
                    lines.extend(else_l)
                lines.append(f"{indent}}}")
        elif ntype == "control.loop":
            start = self.expr_input(node, "start")
            end = self.expr_input(node, "end")
            step = self.expr_input(node, "step")
            idx_var = f"i_{sanitize_identifier(node['id'][-3:], '0')}"
            self.loop_index_map[node["id"]] = idx_var
            body_l: list[str] = []
            self.emit_flow(node, "body", indent + pad, body_l, depth)
            if lang in {"python", "gdscript"}:
                lines.append(f"{indent}for {idx_var} in range(int({start}), int({end}), int({step})):")
                lines.extend(body_l or [f"{indent}{pad}pass"])
            elif is_lua:
                lines.append(f"{indent}for {idx_var} = {start}, ({end}) - 1, {step} do")
                lines.extend(body_l)
                lines.append(f"{indent}end")
            elif lang in {"c", "csharp", "unreal_cpp"}:
                lines.append(f"{indent}for (int {idx_var} = (int)({start}); {idx_var} < (int)({end}); {idx_var} += (int)({step})) {{")
                lines.extend(body_l)
                lines.append(f"{indent}}}")
            else:
                lines.append(f"{indent}for (let {idx_var} = {start}; {idx_var} < {end}; {idx_var} += {step}) {{")
                lines.extend(body_l)
                lines.append(f"{indent}}}")
            self.emit_flow(node, "completed", indent, lines, depth)
        elif ntype == "control.sequence":
            self.emit_flow(node, "then_1", indent, lines, depth)
            self.emit_flow(node, "then_2", indent, lines, depth)
        elif ntype == "control.wait":
            secs = self.expr_input(node, "seconds")
            if lang == "roblox_luau":
                lines.append(f"{indent}task.wait({secs})")
            elif lang == "gdscript":
                lines.append(f"{indent}await get_tree().create_timer({secs}).timeout")
            else:
                cmt = "#" if lang == "python" else "--" if is_lua else "//"
                lines.append(f"{indent}{cmt} Wait {secs} second(s)")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "unity.set_position":
            pos = self.expr_input(node, "position")
            if lang == "csharp":
                lines.append(f"{indent}transform.position = {pos};")
            elif lang == "gdscript":
                lines.append(f"{indent}position = {pos}")
            elif lang == "unreal_cpp":
                lines.append(f"{indent}if (GetOwner()) {{ GetOwner()->SetActorLocation({pos}); }}")
            elif lang == "roblox_luau":
                lines.append(f"{indent}targetPart.Position = {pos}")
            elif lang == "love2d":
                lines.append(f"{indent}entity.x, entity.y = ({pos}).x, ({pos}).y")
            elif lang == "python":
                lines.append(f"{indent}# set position = {pos}")
            else:
                lines.append(f"{indent}// set position = {pos}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "unity.transform_move":
            d = self.expr_input(node, "direction")
            s = self.expr_input(node, "speed")
            dt = self.expr_input(node, "delta")
            if lang == "csharp":
                lines.append(f"{indent}transform.Translate({d} * ({s} * {dt}));")
            elif lang == "gdscript":
                lines.append(f"{indent}translate({d} * ({s} * {dt}))")
            elif lang == "unreal_cpp":
                lines.append(f"{indent}if (GetOwner()) {{ GetOwner()->AddActorLocalOffset({d} * ({s} * {dt})); }}")
            elif lang == "roblox_luau":
                lines.append(f"{indent}targetPart.CFrame = targetPart.CFrame + ({d} * ({s} * {dt}))")
            elif lang == "love2d":
                lines.append(f"{indent}entity.x = entity.x + ({d}).x * {s} * {dt}")
                lines.append(f"{indent}entity.y = entity.y + ({d}).y * {s} * {dt}")
            elif lang == "c":
                lines.append(f"{indent}gv_translate({d}, {s}, {dt});")
            elif lang == "python":
                lines.append(f"{indent}self.translate({d}, {s}, {dt})")
            else:
                lines.append(f"{indent}this.translate({d}, {s}, {dt});")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "unity.transform_rotate":
            a = self.expr_input(node, "axis")
            dt = self.expr_input(node, "delta")
            if lang == "csharp":
                lines.append(f"{indent}transform.Rotate({a} * {dt});")
            elif lang == "gdscript":
                lines.append(f"{indent}rotation_degrees += {a} * {dt}")
            elif lang == "unreal_cpp":
                lines.append(f"{indent}if (GetOwner()) {{ GetOwner()->AddActorLocalRotation(FRotator(({a}).Y * {dt}, ({a}).Z * {dt}, ({a}).X * {dt})); }}")
            elif lang == "roblox_luau":
                lines.append(f"{indent}targetPart.CFrame = targetPart.CFrame * CFrame.Angles(math.rad(({a}).X * {dt}), math.rad(({a}).Y * {dt}), math.rad(({a}).Z * {dt}))")
            elif lang == "love2d":
                lines.append(f"{indent}entity.angle = entity.angle + ({a}).z * {dt}")
            elif lang == "c":
                lines.append(f"{indent}gv_rotate({a}, {dt});")
            elif lang == "python":
                lines.append(f"{indent}self.rotate({a}, {dt})")
            else:
                lines.append(f"{indent}this.rotate({a}, {dt});")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "io.log":
            msg = self.expr_input(node, "message")
            level = str((find_grape_by_name(node, "level") or {}).get("value", "info"))
            if lang == "csharp":
                fn = "LogError" if level == "error" else "LogWarning" if level == "warn" else "Log"
                lines.append(f"{indent}Debug.{fn}({msg});")
            elif lang == "unreal_cpp":
                verb = "Error" if level == "error" else "Warning" if level == "warn" else "Log"
                lines.append(f'{indent}UE_LOG(LogTemp, {verb}, TEXT("%s"), *FString({msg}));')
            elif lang == "vscode_ext":
                fn = "showErrorMessage" if level == "error" else "showWarningMessage" if level == "warn" else "showInformationMessage"
                lines.append(f"{indent}vscode.window.{fn}(String({msg}));")
            elif lang == "gdscript":
                fn = "push_error" if level == "error" else "push_warning" if level == "warn" else "print"
                lines.append(f"{indent}{fn}({msg})")
            elif is_lua:
                fn = "warn" if level == "warn" and lang == "roblox_luau" else "print"
                lines.append(f"{indent}{fn}({msg})")
            elif lang == "python":
                pfx = "" if level == "info" else f'"[{level.upper()}]", '
                lines.append(f"{indent}print({pfx}{msg})")
            elif lang == "c":
                is_str = msg.startswith('"')
                lines.append(
                    f'{indent}printf("%s\\n", {msg});' if is_str else f'{indent}printf("%g\\n", (double)({msg}));'
                )
            else:
                fn = "error" if level == "error" else "warn" if level == "warn" else "log"
                lines.append(f"{indent}console.{fn}({msg});")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype in {"game.damage", "game.heal"}:
            vname = self.var_ref(str((find_grape_by_name(node, "varName") or {}).get("value", "health")))
            amt = self.expr_input(node, "amount")
            target = f"self.{vname}" if lang == "python" else f"this.{vname}" if lang in {"typescript", "javascript"} else vname
            if ntype == "game.damage":
                if lang == "python":
                    lines.append(f"{indent}{target} = max(0, {target} - {amt})")
                elif lang == "csharp":
                    lines.append(f"{indent}{target} = Mathf.Max(0, {target} - {amt});")
                elif lang == "gdscript" or is_lua:
                    lines.append(f"{indent}{target} = max(0, {target} - {amt})")
                else:
                    lines.append(f"{indent}{target} = Math.max(0, {target} - {amt}){semi}")
            else:
                max_hp = self.expr_input(node, "maxHealth")
                if lang == "python":
                    lines.append(f"{indent}{target} = min({max_hp}, {target} + {amt})")
                elif lang == "csharp":
                    lines.append(f"{indent}{target} = Mathf.Min({max_hp}, {target} + {amt});")
                elif lang == "gdscript" or is_lua:
                    lines.append(f"{indent}{target} = min({max_hp}, {target} + {amt})")
                else:
                    lines.append(f"{indent}{target} = Math.min({max_hp}, {target} + {amt}){semi}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype in {"game.play_sound", "game.spawn_fx", "net.fetch"}:
            cmt = "#" if lang in {"python", "gdscript"} else "--" if is_lua else "//"
            lines.append(f"{indent}{cmt} {ntype}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "list.add":
            ln = sanitize_identifier(str((find_grape_by_name(node, "listName") or {}).get("value", "inventory")))
            item = self.expr_input(node, "item")
            if lang in {"python", "gdscript"}:
                lines.append(f"{indent}{ln}.append({item})")
            elif lang in {"csharp", "unreal_cpp"}:
                lines.append(f"{indent}{ln}.Add({item});")
            elif is_lua:
                lines.append(f"{indent}table.insert({ln}, {item})")
            elif lang == "c":
                lines.append(f"{indent}/* add {item} to {ln} */")
            else:
                lines.append(f"{indent}{ln}.push({item});")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype == "list.remove":
            ln = sanitize_identifier(str((find_grape_by_name(node, "listName") or {}).get("value", "inventory")))
            item = self.expr_input(node, "item")
            if lang == "python":
                lines.append(f"{indent}if {item} in {ln}: {ln}.remove({item})")
            elif lang == "gdscript":
                lines.append(f"{indent}{ln}.erase({item})")
            elif lang in {"csharp", "unreal_cpp"}:
                lines.append(f"{indent}{ln}.Remove({item});")
            else:
                cmt = "--" if is_lua else "//"
                lines.append(f"{indent}{cmt} remove {item} from {ln}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype in {"ui.set_text", "ui.popup", "data.save"}:
            cmt = "#" if lang in {"python", "gdscript"} else "--" if is_lua else "//"
            lines.append(f"{indent}{cmt} {ntype}")
            self.emit_flow(node, "out", indent, lines, depth)
        elif ntype in {"control.every", "game.on_touch", "ui.on_click"}:
            self.emit_flow(node, "next", indent, lines, depth)
        else:
            label = (find_grape_by_name(node, "label") or {}).get("value", node.get("title", "Custom"))
            cmt = "#" if lang in {"python", "gdscript"} else "//"
            lines.append(f"{indent}{cmt} Custom bunch: {label}")
            self.emit_flow(node, "out", indent, lines, depth)


def _cs_type(t: str) -> str:
    return {"int": "int", "float": "float", "number": "float", "string": "string", "bool": "bool", "vec3": "Vector3"}.get(t, "object")


def _c_type(t: str) -> str:
    return {"int": "int", "float": "float", "number": "float", "string": "const char*", "bool": "int", "vec3": "GVVec3"}.get(t, "double")


def _py_type(t: str) -> str:
    return {"int": "int", "float": "float", "number": "float", "string": "str", "bool": "bool", "vec3": "tuple[float, float, float]"}.get(t, "object")


def _ts_type(t: str) -> str:
    return {"int": "number", "float": "number", "number": "number", "string": "string", "bool": "boolean", "vec3": "{ x: number; y: number; z: number }"}.get(t, "unknown")


def _gd_type(t: str) -> str:
    return {"int": "int", "float": "float", "number": "float", "string": "String", "bool": "bool", "vec3": "Vector3"}.get(t, "Variant")


def transpile_csharp(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "csharp")
    meta = graph.get("metadata") or {}
    cls = to_pascal_case(meta.get("className") or graph.get("name", "GrapeVineProgram"))
    ns = meta.get("namespace") or "GrapeVine.Generated"
    base = meta.get("baseClass") or "MonoBehaviour"
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    lines = [
        f"// Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        f"// Target: Unity C# ({base})",
        "using UnityEngine;",
        "",
        f"namespace {ns}",
        "{",
        f"    public class {cls} : {base}",
        "    {",
    ]
    for p in cg.props:
        gp = p["grape"].get("properties") or {}
        if gp.get("description"):
            lines.append(f'        [Tooltip("{_esc_str(gp["description"])}")]')
        if gp.get("min") is not None and gp.get("max") is not None:
            lines.append(f"        [Range({_fmt_float_cs(gp['min'])}, {_fmt_float_cs(gp['max'])})]")
        lines.append(
            f"        [SerializeField] private {_cs_type(p['grape'].get('dataType', 'any'))} {p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))};"
        )
    for v in graph.get("variables", []):
        attr = "[SerializeField] public" if v.get("exposed") else "private"
        lines.append(f"        {attr} {_cs_type(v.get('dataType', 'any'))} {cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};")
    if cg.props or graph.get("variables"):
        lines.append("")
    if starts:
        lines.extend(["        private void Start()", "        {"])
        for s in starts:
            cg.emit_node(s, "            ", lines)
        lines.extend(["        }", ""])
    if updates or keys:
        lines.extend(["        private void Update()", "        {"])
        for u in updates:
            cg.emit_node(u, "            ", lines)
        for k in keys:
            cg.emit_node(k, "            ", lines)
        lines.append("        }")
    lines.extend(["    }", "}"])
    return "\n".join(lines)


def transpile_c(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "c")
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]
    lines = [
        f"/* Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')} */",
        "/* Target: C99 */",
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "#include <math.h>",
        "",
        "typedef struct { float x, y, z; } GVVec3;",
        "static float gv_clamp(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }",
        "static void gv_translate(GVVec3 d, float s, float dt) {",
        '    printf("[Transform] move (%g, %g, %g)\\n", d.x * s * dt, d.y * s * dt, d.z * s * dt);',
        "}",
        "static void gv_rotate(GVVec3 a, float dt) {",
        '    printf("[Transform] rotate (%g, %g, %g)\\n", a.x * dt, a.y * dt, a.z * dt);',
        "}",
        "",
    ]
    for p in cg.props:
        lines.append(f"static {_c_type(p['grape'].get('dataType', 'any'))} {p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))};")
    for v in graph.get("variables", []):
        lines.append(f"static {_c_type(v.get('dataType', 'any'))} {cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};")
    if cg.props or graph.get("variables"):
        lines.append("")
    lines.append("void gv_start(void) {")
    for s in starts:
        cg.emit_node(s, "    ", lines)
    for k in keys:
        cg.emit_node(k, "    ", lines)
    lines.extend(["}", ""])
    if updates:
        lines.append("void gv_update(float delta) {")
        for u in updates:
            cg.emit_node(u, "    ", lines)
        lines.extend(["}", ""])
    lines.extend(["int main(void) {", "    gv_start();"])
    if updates:
        lines.append("    for (int tick = 0; tick < 3; tick++) { gv_update(0.016f); }")
    lines.extend(["    return 0;", "}"])
    return "\n".join(lines)


def transpile_python(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "python")
    meta = graph.get("metadata") or {}
    cls = to_pascal_case(meta.get("className") or graph.get("name", "GrapeVineProgram"))
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]
    lines = [
        f"# Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "# Target: Python 3",
        "from __future__ import annotations",
        "import random",
        "",
        "",
        f"class {cls}:",
        "    def __init__(self) -> None:",
    ]
    init_lines = [
        f"        self.{p['field']}: {_py_type(p['grape'].get('dataType', 'any'))} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))}"
        for p in cg.props
    ] + [
        f"        self.{cg.var_ref(v['name'])}: {_py_type(v.get('dataType', 'any'))} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))}"
        for v in graph.get("variables", [])
    ]
    lines.extend(init_lines or ["        pass"])
    lines.extend([
        "",
        "    def translate(self, direction, speed: float, delta: float) -> None:",
        "        dx, dy, dz = (direction[0] * speed * delta, direction[1] * speed * delta, direction[2] * speed * delta)",
        '        print(f"[Transform] move ({dx:.3f}, {dy:.3f}, {dz:.3f})")',
        "",
        "    def rotate(self, axis, delta: float) -> None:",
        '        print(f"[Transform] rotate ({axis[0]*delta:.2f}, {axis[1]*delta:.2f}, {axis[2]*delta:.2f})")',
        "",
        "    def start(self) -> None:",
    ])
    s_lines: list[str] = []
    for s in starts:
        cg.emit_node(s, "        ", s_lines)
    for k in keys:
        cg.emit_node(k, "        ", s_lines)
    lines.extend(s_lines or ["        pass"])
    if updates:
        lines.extend(["", "    def update(self, delta: float = 0.016) -> None:"])
        u_lines: list[str] = []
        for u in updates:
            cg.emit_node(u, "        ", u_lines)
        lines.extend(u_lines or ["        pass"])
    lines.extend(["", "", 'if __name__ == "__main__":', f"    app = {cls}()", "    app.start()"])
    if updates:
        lines.extend(["    for _ in range(3):", "        app.update(0.016)"])
    return "\n".join(lines)


def transpile_typescript(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "typescript")
    meta = graph.get("metadata") or {}
    cls = to_pascal_case(meta.get("className") or graph.get("name", "GrapeVineProgram"))
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]
    lines = [
        f"// Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "// Target: TypeScript",
        "",
        f"export class {cls} {{",
    ]
    for p in cg.props:
        lines.append(f"    public {p['field']}: {_ts_type(p['grape'].get('dataType', 'any'))} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))};")
    for v in graph.get("variables", []):
        mod = "public" if v.get("exposed") else "private"
        lines.append(f"    {mod} {cg.var_ref(v['name'])}: {_ts_type(v.get('dataType', 'any'))} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};")
    lines.extend([
        "",
        "    protected translate(dir: { x: number; y: number; z: number }, speed: number, delta: number): void {",
        "        console.log(`[Transform] move (${(dir.x * speed * delta).toFixed(3)}, ${(dir.y * speed * delta).toFixed(3)}, ${(dir.z * speed * delta).toFixed(3)})`);",
        "    }",
        "    protected rotate(axis: { x: number; y: number; z: number }, delta: number): void {",
        "        console.log(`[Transform] rotate (${(axis.x * delta).toFixed(2)}, ${(axis.y * delta).toFixed(2)}, ${(axis.z * delta).toFixed(2)})`);",
        "    }",
        "",
        "    public start(): void {",
    ])
    for s in starts:
        cg.emit_node(s, "        ", lines)
    lines.append("    }")
    if updates:
        lines.extend(["", "    public update(delta = 0.016): void {"])
        for u in updates:
            cg.emit_node(u, "        ", lines)
        lines.append("    }")
    lines.append("}")
    return "\n".join(lines)


def transpile_javascript(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "javascript")
    meta = graph.get("metadata") or {}
    cls = to_pascal_case(meta.get("className") or graph.get("name", "GrapeVineProgram"))
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]
    lines = [
        f"// Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "// Target: JavaScript (ES Module)",
        "",
        f"export class {cls} {{",
        "    constructor() {",
    ]
    for p in cg.props:
        lines.append(f"        this.{p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))};")
    for v in graph.get("variables", []):
        lines.append(f"        this.{cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};")
    lines.extend([
        "    }",
        "",
        "    translate(dir, speed, delta) { console.log('[Transform] move', dir.x * speed * delta, dir.y * speed * delta, dir.z * speed * delta); }",
        "    rotate(axis, delta) { console.log('[Transform] rotate', axis.x * delta, axis.y * delta, axis.z * delta); }",
        "",
        "    start() {",
    ])
    for s in starts:
        cg.emit_node(s, "        ", lines)
    lines.append("    }")
    if updates:
        lines.extend(["", "    update(delta = 0.016) {"])
        for u in updates:
            cg.emit_node(u, "        ", lines)
        lines.append("    }")
    lines.append("}")
    return "\n".join(lines)


def transpile_gdscript(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "gdscript")
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]
    lines = [
        f"# Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "# Target: Godot 4 GDScript",
        "extends Node3D",
        "",
    ]
    for p in cg.props:
        gp = p["grape"].get("properties") or {}
        exp = f"@export_range({gp['min']}, {gp['max']})" if gp.get("min") is not None and gp.get("max") is not None else "@export"
        lines.append(f"{exp} var {p['field']}: {_gd_type(p['grape'].get('dataType', 'any'))} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))}")
    for v in graph.get("variables", []):
        exp = "@export " if v.get("exposed") else ""
        lines.append(f"{exp}var {cg.var_ref(v['name'])}: {_gd_type(v.get('dataType', 'any'))} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))}")
    if cg.props or graph.get("variables"):
        lines.append("")
    if starts:
        lines.append("func _ready() -> void:")
        s_lines: list[str] = []
        for s in starts:
            cg.emit_node(s, "    ", s_lines)
        lines.extend(s_lines or ["    pass"])
        lines.append("")
    if updates or keys:
        lines.append("func _process(delta: float) -> void:")
        u_lines: list[str] = []
        for u in updates:
            cg.emit_node(u, "    ", u_lines)
        for k in keys:
            cg.emit_node(k, "    ", u_lines)
        lines.extend(u_lines or ["    pass"])
    return "\n".join(lines)


def _ue_type(t: str) -> str:
    return {
        "int": "int32",
        "float": "float",
        "number": "float",
        "string": "FString",
        "bool": "bool",
        "vec3": "FVector",
    }.get(t, "FString")


def transpile_unreal_cpp(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "unreal_cpp")
    meta = graph.get("metadata") or {}
    cls = f"U{to_pascal_case(meta.get('className') or graph.get('name', 'GrapeVineProgram'))}Component"
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    lines = [
        f"// Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "// Target: Unreal Engine 5 C++ (ActorComponent)",
        "#pragma once",
        '#include "CoreMinimal.h"',
        '#include "Components/ActorComponent.h"',
        '#include "GameFramework/PlayerController.h"',
        '#include "InputCoreTypes.h"',
        "",
        "UCLASS(ClassGroup=(GrapeVine), meta=(BlueprintSpawnableComponent))",
        f"class {cls} : public UActorComponent",
        "{",
        "    GENERATED_BODY()",
        "",
        "public:",
        f"    {cls}() {{ PrimaryComponentTick.bCanEverTick = true; }}",
        "",
    ]
    for p in cg.props:
        lines.append('    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GrapeVine")')
        lines.append(f"    {_ue_type(p['grape'].get('dataType', 'any'))} {p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))};")
    for v in graph.get("variables", []):
        if v.get("exposed"):
            lines.append('    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GrapeVine")')
        lines.append(f"    {_ue_type(v.get('dataType', 'any'))} {cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};")
    lines.extend([
        "",
        "    virtual void BeginPlay() override",
        "    {",
        "        Super::BeginPlay();",
    ])
    for s in starts:
        cg.emit_node(s, "        ", lines)
    lines.extend([
        "    }",
        "",
        "    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override",
        "    {",
        "        Super::TickComponent(DeltaTime, TickType, ThisTickFunction);",
    ])
    for u in updates:
        cg.emit_node(u, "        ", lines)
    for k in keys:
        cg.emit_node(k, "        ", lines)
    lines.extend(["    }", "};"])
    return "\n".join(lines)


def transpile_vscode_ext(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "vscode_ext")
    cmd_id = f"grapevine.{sanitize_identifier(graph.get('name', 'run'), 'run').lower()}"
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    lines = [
        f"// Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "// Target: VS Code Extension (TypeScript)",
        'import * as vscode from "vscode";',
        "",
        "export function activate(context: vscode.ExtensionContext): void {",
        '    const config = vscode.workspace.getConfiguration("grapevine");',
    ]
    for p in cg.props:
        lines.append(
            f'    let {p["field"]}: {_ts_type(p["grape"].get("dataType", "any"))} = config.get("{p["field"]}", {cg.lit(p["grape"].get("dataType", "any"), p["grape"].get("value"))});'
        )
    for v in graph.get("variables", []):
        lines.append(
            f"    let {cg.var_ref(v['name'])}: {_ts_type(v.get('dataType', 'any'))} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))};"
        )
    lines.extend([
        "",
        f'    const disposable = vscode.commands.registerCommand("{cmd_id}", () => {{',
        "        const delta = 0.016;",
    ])
    for s in starts:
        cg.emit_node(s, "        ", lines)
    for k in keys:
        cg.emit_node(k, "        ", lines)
    for u in updates:
        cg.emit_node(u, "        ", lines)
    lines.extend([
        "    });",
        "",
        "    context.subscriptions.push(disposable);",
        "}",
        "",
        "export function deactivate(): void {}",
    ])
    return "\n".join(lines)


def transpile_roblox_luau(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "roblox_luau")
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    lines = [
        f"-- Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "-- Target: Roblox (Luau)",
        'local RunService = game:GetService("RunService")',
        'local UserInputService = game:GetService("UserInputService")',
        "local targetPart = script.Parent",
        "",
    ]
    for p in cg.props:
        lines.append(f"local {p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))}")
    for v in graph.get("variables", []):
        lines.append(f"local {cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))}")
    if cg.props or graph.get("variables"):
        lines.append("")
    for s in starts:
        cg.emit_node(s, "", lines)
    if updates:
        lines.extend(["", "RunService.Heartbeat:Connect(function(delta)"])
        for u in updates:
            cg.emit_node(u, "    ", lines)
        lines.append("end)")
    if keys:
        lines.extend(["", "UserInputService.InputBegan:Connect(function(input, gameProcessed)", "    if gameProcessed then return end"])
        for k in keys:
            cg.emit_node(k, "    ", lines)
        lines.append("end)")
    return "\n".join(lines)


def transpile_love2d(graph: dict[str, Any]) -> str:
    cg = _Codegen(graph, "love2d")
    starts = [n for n in graph.get("nodes", []) if n.get("type") == "event.start"]
    keys = [n for n in graph.get("nodes", []) if n.get("type") == "event.key"]
    updates = [n for n in graph.get("nodes", []) if n.get("type") == "event.update"]

    lines = [
        f"-- Generated by GrapeVine Studio — {graph.get('name', 'Vineyard')}",
        "-- Target: LÖVE 2D (Lua)",
        "local entity = { x = 0, y = 0, angle = 0 }",
    ]
    for p in cg.props:
        lines.append(f"local {p['field']} = {cg.lit(p['grape'].get('dataType', 'any'), p['grape'].get('value'))}")
    for v in graph.get("variables", []):
        lines.append(f"local {cg.var_ref(v['name'])} = {cg.lit(v.get('dataType', 'any'), v.get('defaultValue'))}")
    lines.extend(["", "function love.load()"])
    for s in starts:
        cg.emit_node(s, "    ", lines)
    lines.extend(["end", ""])
    if updates:
        lines.append("function love.update(dt)")
        for u in updates:
            cg.emit_node(u, "    ", lines)
        lines.extend(["end", ""])
    if keys:
        lines.append("function love.keypressed(key)")
        for k in keys:
            cg.emit_node(k, "    ", lines)
        lines.append("end")
    return "\n".join(lines)


SUPPORTED_TARGETS: dict[str, tuple[str, Callable[[dict[str, Any]], str]]] = {
    "csharp": (".cs", transpile_csharp),
    "gdscript": (".gd", transpile_gdscript),
    "unreal_cpp": (".cpp", transpile_unreal_cpp),
    "vscode_ext": (".ts", transpile_vscode_ext),
    "roblox_luau": (".luau", transpile_roblox_luau),
    "love2d": (".lua", transpile_love2d),
    "c": (".c", transpile_c),
    "python": (".py", transpile_python),
    "typescript": (".ts", transpile_typescript),
    "javascript": (".js", transpile_javascript),
}


def transpile_graph(graph: dict[str, Any], target: str = "csharp") -> str:
    if target not in SUPPORTED_TARGETS:
        raise ValueError(f"Unsupported target `{target}`. Choose from: {', '.join(SUPPORTED_TARGETS)}")
    return SUPPORTED_TARGETS[target][1](graph)


def export_project_files(graph: dict[str, Any], target: str = "csharp") -> dict[str, str]:
    code = transpile_graph(graph, target)
    meta = graph.get("metadata") or {}
    cls = to_pascal_case(meta.get("className") or graph.get("name", "GrapeVineApp"))
    slug = sanitize_identifier(graph.get("name", "grapevine_app"), "grapevine_app").lower()

    if target == "vscode_ext":
        cmd_id = f"grapevine.{slug}"
        pkg = {
            "name": slug,
            "displayName": graph.get("name", "GrapeVine Extension"),
            "version": "0.1.0",
            "engines": {"vscode": "^1.85.0"},
            "activationEvents": [f"onCommand:{cmd_id}"],
            "main": "./out/extension.js",
            "contributes": {"commands": [{"command": cmd_id, "title": f"GrapeVine: Run {graph.get('name', 'Program')}"}]},
            "scripts": {"compile": "tsc -p ./"},
            "devDependencies": {"@types/vscode": "^1.85.0", "typescript": "^5.3.0"},
        }
        tsconfig = {
            "compilerOptions": {"module": "commonjs", "target": "ES2020", "outDir": "out", "rootDir": "src", "strict": True},
            "include": ["src"],
        }
        return {
            "package.json": json.dumps(pkg, indent=2),
            "tsconfig.json": json.dumps(tsconfig, indent=2),
            "src/extension.ts": code,
        }
    if target == "love2d":
        return {
            "conf.lua": f'function love.conf(t)\n  t.window.title = "{_esc_str(graph.get("name", "GrapeVine Game"))}"\n  t.window.width = 800\n  t.window.height = 600\nend\n',
            "main.lua": code,
        }
    if target == "gdscript":
        return {
            "project.godot": f'config_version=5\n\n[application]\nconfig/name="{_esc_str(graph.get("name", "GrapeVine Godot"))}"\n',
            "main.gd": code,
        }
    if target == "c":
        return {
            "main.c": code,
            "Makefile": f"all:\n\tgcc -std=c99 -Wall main.c -lm -o {slug}\n",
        }
    if target in {"typescript", "javascript"}:
        ext = "ts" if target == "typescript" else "js"
        return {
            "package.json": json.dumps({"name": slug, "version": "0.1.0", "type": "module", "main": f"index.{ext}"}, indent=2),
            f"index.{ext}": code,
        }
    ext, _ = SUPPORTED_TARGETS[target]
    return {
        f"{cls}{ext}": code,
        "README.txt": f"Generated by GrapeVine Studio\nTarget: {target}\nCopy {cls}{ext} into your project.\n",
    }
