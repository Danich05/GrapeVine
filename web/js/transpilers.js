/**
 * GrapeVine Multi-Language Transpiler Plugin Registry.
 * Converts any Vineyard graph into:
 *   - C# (Unity MonoBehaviour)
 *   - C (C99)
 *   - Python 3
 *   - TypeScript
 *   - JavaScript (ES Module)
 *   - GDScript (Godot 4)
 */

import {
  findNode,
  findGrape,
  findGrapeByName,
  sanitizeIdentifier,
  toPascalCase,
} from "./types.js";

function incomingVine(graph, nodeId, grapeId) {
  return (graph.vines || []).find(
    (v) => v.to.nodeId === nodeId && v.to.grapeId === grapeId
  );
}

function outgoingFlows(graph, nodeId, grapeId) {
  return (graph.vines || []).filter(
    (v) => v.from.nodeId === nodeId && v.from.grapeId === grapeId
  );
}

function collectExposedProps(graph) {
  const props = [];
  for (const node of graph.nodes || []) {
    if (
      node.type === "value.number" ||
      node.type === "value.string" ||
      node.type === "value.bool" ||
      node.type === "value.vec3"
    ) {
      continue;
    }
    for (const g of node.grapes || []) {
      if (g.kind === "property" && g.properties?.exposed) {
        if (g.direction === "in" && incomingVine(graph, node.id, g.id)) continue;
        const base = sanitizeIdentifier(g.name, "prop");
        const unique = `${base}_${sanitizeIdentifier(node.id.slice(-4), "0")}`;
        props.push({ node, grape: g, fieldName: unique });
      }
    }
  }
  return props;
}

function escStr(s) {
  return String(s ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "");
}

function fmtNum(v) {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? String(n) : "0";
}

function fmtFloatCS(v) {
  const s = fmtNum(v);
  return s.includes(".") ? `${s}f` : `${s}.0f`;
}

function createCodegen(graph, lang) {
  const props = collectExposedProps(graph);
  const propMap = new Map(props.map((p) => [`${p.node.id}:${p.grape.id}`, p.fieldName]));
  const loopIndexMap = new Map();
  const varSet = new Set((graph.variables || []).map((v) => v.name));
  const usedDelta = { value: false };

  function varRef(name) {
    return sanitizeIdentifier(name, "var0");
  }

  function lit(type, val) {
    const isLua = lang === "roblox_luau" || lang === "love2d";
    if (val === null || val === undefined) {
      if (lang === "python") return "None";
      if (lang === "c") return "0";
      if (lang === "unreal_cpp") return "nullptr";
      if (isLua) return "nil";
      return "null";
    }
    if (type === "vec3" || (typeof val === "object" && "x" in val)) {
      const x = val?.x ?? 0;
      const y = val?.y ?? 0;
      const z = val?.z ?? 0;
      if (lang === "csharp") return `new Vector3(${fmtFloatCS(x)}, ${fmtFloatCS(y)}, ${fmtFloatCS(z)})`;
      if (lang === "gdscript") return `Vector3(${fmtNum(x)}, ${fmtNum(y)}, ${fmtNum(z)})`;
      if (lang === "unreal_cpp") return `FVector(${fmtFloatCS(x)}, ${fmtFloatCS(y)}, ${fmtFloatCS(z)})`;
      if (lang === "roblox_luau") return `Vector3.new(${fmtNum(x)}, ${fmtNum(y)}, ${fmtNum(z)})`;
      if (lang === "c") return `(GVVec3){ ${fmtFloatCS(x)}, ${fmtFloatCS(y)}, ${fmtFloatCS(z)} }`;
      if (lang === "python") return `(${fmtNum(x)}, ${fmtNum(y)}, ${fmtNum(z)})`;
      return `{ x: ${fmtNum(x)}, y: ${fmtNum(y)}, z: ${fmtNum(z)} }`;
    }
    if (type === "bool" || typeof val === "boolean") {
      if (lang === "python") return val ? "True" : "False";
      if (lang === "c") return val ? "1" : "0";
      return val ? "true" : "false";
    }
    if (type === "string" || typeof val === "string") {
      if (lang === "unreal_cpp") return `FString(TEXT("${escStr(val)}"))`;
      return `"${escStr(val)}"`;
    }
    if (type === "int") {
      return String(Math.trunc(Number(val ?? 0)));
    }
    if (type === "float") {
      if (lang === "csharp" || lang === "c" || lang === "unreal_cpp") return fmtFloatCS(val);
      return fmtNum(val);
    }
    if (typeof val === "number") return fmtNum(val);
    return `"${escStr(val)}"`;
  }

  function exprInput(node, grapeName, visiting = new Set()) {
    const g = findGrapeByName(node, grapeName);
    if (!g) return lit("number", 0);
    const key = `${node.id}:${g.id}`;
    const v = incomingVine(graph, node.id, g.id);
    if (v) {
      const srcNode = findNode(graph, v.from.nodeId);
      const srcGrape = findGrape(srcNode, v.from.grapeId);
      if (srcNode && srcGrape) {
        return exprOutput(srcNode, srcGrape, visiting);
      }
    }
    if (propMap.has(key)) {
      const field = propMap.get(key);
      if (lang === "python") return `self.${field}`;
      if (lang === "typescript" || lang === "javascript") return `this.${field}`;
      return field;
    }
    return lit(g.dataType, g.value);
  }

  function exprOutput(node, grape, visiting = new Set()) {
    const key = `${node.id}:${grape.id}`;
    if (loopIndexMap.has(node.id) && grape.name === "index") {
      return loopIndexMap.get(node.id);
    }
    if (node.type === "event.update" && grape.name === "delta") {
      usedDelta.value = true;
      if (lang === "csharp") return "Time.deltaTime";
      if (lang === "unreal_cpp") return "DeltaTime";
      if (lang === "love2d") return "dt";
      return "delta";
    }
    if (visiting.has(key)) return lit(grape.dataType, grape.value);
    visiting.add(key);

    let out = lit(grape.dataType, grape.value);
    switch (node.type) {
      case "value.number":
      case "value.string":
      case "value.bool":
      case "value.vec3":
        out = lit(grape.dataType, grape.value);
        break;
      case "var.get": {
        const name = String(findGrapeByName(node, "varName")?.value ?? "value");
        const id = varRef(name);
        if (lang === "python") out = `self.${id}`;
        else if (lang === "typescript" || lang === "javascript") out = `this.${id}`;
        else out = id;
        break;
      }
      case "math.binary": {
        const op = String(findGrapeByName(node, "op")?.value ?? "+");
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        if (op === "^") {
          if (lang === "python" || lang === "javascript" || lang === "typescript" || lang === "vscode_ext" || lang === "gdscript") {
            out = lang === "gdscript" ? `pow(${a}, ${b})` : `(${a} ** ${b})`;
          } else if (lang === "roblox_luau" || lang === "love2d") {
            out = `(${a} ^ ${b})`;
          } else if (lang === "csharp") {
            out = `Mathf.Pow(${a}, ${b})`;
          } else if (lang === "unreal_cpp") {
            out = `FMath::Pow(${a}, ${b})`;
          } else {
            out = `powf(${a}, ${b})`;
          }
        } else {
          out = `(${a} ${op} ${b})`;
        }
        break;
      }
      case "math.clamp": {
        const val = exprInput(node, "value", visiting);
        const min = exprInput(node, "min", visiting);
        const max = exprInput(node, "max", visiting);
        if (lang === "csharp") out = `Mathf.Clamp(${val}, ${min}, ${max})`;
        else if (lang === "gdscript") out = `clamp(${val}, ${min}, ${max})`;
        else if (lang === "unreal_cpp") out = `FMath::Clamp(${val}, ${min}, ${max})`;
        else if (lang === "roblox_luau") out = `math.clamp(${val}, ${min}, ${max})`;
        else if (lang === "love2d") out = `math.max(${min}, math.min(${max}, ${val}))`;
        else if (lang === "python") out = `max(${min}, min(${max}, ${val}))`;
        else if (lang === "c") out = `gv_clamp(${val}, ${min}, ${max})`;
        else out = `Math.min(Math.max(${val}, ${min}), ${max})`;
        break;
      }
      case "math.lerp": {
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        const t = exprInput(node, "t", visiting);
        if (lang === "csharp") out = `Mathf.Lerp(${a}, ${b}, ${t})`;
        else if (lang === "gdscript") out = `lerp(${a}, ${b}, ${t})`;
        else if (lang === "unreal_cpp") out = `FMath::Lerp(${a}, ${b}, ${t})`;
        else out = `(${a} + (${b} - ${a}) * ${t})`;
        break;
      }
      case "math.random": {
        const lo = exprInput(node, "min", visiting);
        const hi = exprInput(node, "max", visiting);
        const whole = Boolean(findGrapeByName(node, "whole")?.value);
        if (lang === "csharp") {
          out = whole ? `Random.Range((int)${lo}, (int)${hi} + 1)` : `Random.Range(${lo}, ${hi})`;
        } else if (lang === "unreal_cpp") {
          out = whole ? `FMath::RandRange((int32)${lo}, (int32)${hi})` : `FMath::FRandRange(${lo}, ${hi})`;
        } else if (lang === "gdscript") {
          out = whole ? `randi_range(int(${lo}), int(${hi}))` : `randf_range(${lo}, ${hi})`;
        } else if (lang === "roblox_luau") {
          out = whole ? `math.random(${lo}, ${hi})` : `(${lo} + math.random() * (${hi} - ${lo}))`;
        } else if (lang === "love2d") {
          out = whole ? `love.math.random(${lo}, ${hi})` : `(${lo} + love.math.random() * (${hi} - ${lo}))`;
        } else if (lang === "python") {
          out = whole ? `random.randint(int(${lo}), int(${hi}))` : `random.uniform(${lo}, ${hi})`;
        } else if (lang === "c") {
          out = whole ? `((int)(${lo}) + rand() % ((int)(${hi}) - (int)(${lo}) + 1))` : `(${lo} + ((float)rand() / RAND_MAX) * (${hi} - ${lo}))`;
        } else {
          out = whole
            ? `Math.floor(Math.random() * (${hi} - ${lo} + 1) + ${lo})`
            : `(Math.random() * (${hi} - ${lo}) + ${lo})`;
        }
        break;
      }
      case "math.round": {
        const val = exprInput(node, "value", visiting);
        if (lang === "csharp") out = `Mathf.RoundToInt(${val})`;
        else if (lang === "unreal_cpp") out = `FMath::RoundToInt(${val})`;
        else if (lang === "gdscript") out = `roundi(${val})`;
        else if (lang === "roblox_luau") out = `math.round(${val})`;
        else if (lang === "love2d") out = `math.floor(${val} + 0.5)`;
        else if (lang === "python") out = `round(${val})`;
        else if (lang === "c") out = `(int)roundf(${val})`;
        else out = `Math.round(${val})`;
        break;
      }
      case "logic.compare": {
        const op = String(findGrapeByName(node, "op")?.value ?? "==");
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        const luaOp = op === "!=" && (lang === "roblox_luau" || lang === "love2d") ? "~=" : op;
        out = `(${a} ${luaOp} ${b})`;
        break;
      }
      case "logic.gate": {
        const op = String(findGrapeByName(node, "op")?.value ?? "AND");
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        const wordBool = lang === "python" || lang === "gdscript" || lang === "roblox_luau" || lang === "love2d";
        if (op === "NOT") {
          out = wordBool ? `(not ${a})` : `(!${a})`;
        } else if (op === "OR") {
          out = wordBool ? `(${a} or ${b})` : `(${a} || ${b})`;
        } else {
          out = wordBool ? `(${a} and ${b})` : `(${a} && ${b})`;
        }
        break;
      }
      case "string.concat": {
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        const sep = String(findGrapeByName(node, "separator")?.value ?? "");
        const mid = sep ? ` + "${escStr(sep)}" + ` : " + ";
        if (lang === "python") {
          out = sep ? `f"{${a}}${escStr(sep)}{${b}}"` : `f"{${a}}{${b}}"`;
        } else if (lang === "gdscript") {
          out = `str(${a})${sep ? ` + "${escStr(sep)}" + ` : " + "}str(${b})`;
        } else if (lang === "roblox_luau" || lang === "love2d") {
          out = `tostring(${a})${sep ? ` .. "${escStr(sep)}" .. ` : " .. "}tostring(${b})`;
        } else if (lang === "unreal_cpp") {
          out = `(${a} + FString(TEXT("${escStr(sep)}")) + ${b})`;
        } else if (lang === "c") {
          out = `gv_concat_str(${a}, ${b})`;
        } else if (lang === "csharp") {
          out = sep ? `$"{${a}}${escStr(sep)}{${b}}"` : `$"{${a}}{${b}}"`;
        } else {
          out = `String(${a})${mid}String(${b})`;
        }
        break;
      }
      case "string.format": {
        const tpl = String(findGrapeByName(node, "template")?.value ?? "");
        const a = exprInput(node, "a", visiting);
        const b = exprInput(node, "b", visiting);
        if (lang === "csharp") {
          out = `$"${escStr(tpl).replace(/\{a\}/g, `{${a}}`).replace(/\{b\}/g, `{${b}}`)}"`;
        } else if (lang === "python") {
          out = `f"${escStr(tpl).replace(/\{a\}/g, `{${a}}`).replace(/\{b\}/g, `{${b}}`)}"`;
        } else if (lang === "javascript" || lang === "typescript" || lang === "vscode_ext") {
          const jsTpl = escStr(tpl)
            .replace(/`/g, "\\`")
            .replace(/\{a\}/g, `\${${a}}`)
            .replace(/\{b\}/g, `\${${b}}`);
          out = `\`${jsTpl}\``;
        } else if (lang === "gdscript") {
          const gdTpl = escStr(tpl).replace(/\{a\}/g, "%s").replace(/\{b\}/g, "%s");
          const args = [];
          if (tpl.includes("{a}")) args.push(`str(${a})`);
          if (tpl.includes("{b}")) args.push(`str(${b})`);
          out = args.length ? `"${gdTpl}" % [${args.join(", ")}]` : `"${gdTpl}"`;
        } else if (lang === "roblox_luau" || lang === "love2d") {
          const lTpl = escStr(tpl).replace(/\{a\}/g, "%s").replace(/\{b\}/g, "%s");
          const args = [];
          if (tpl.includes("{a}")) args.push(`tostring(${a})`);
          if (tpl.includes("{b}")) args.push(`tostring(${b})`);
          out = args.length ? `string.format("${lTpl}", ${args.join(", ")})` : `"${lTpl}"`;
        } else if (lang === "unreal_cpp") {
          out = `FString(TEXT("${escStr(tpl)}"))`;
        } else {
          out = `"${escStr(tpl)}" /* a=${a}, b=${b} */`;
        }
        break;
      }
      case "list.has": {
        const ln = sanitizeIdentifier(findGrapeByName(node, "listName")?.value || "inventory");
        const item = exprInput(node, "item", visiting);
        if (lang === "python") out = `(${item} in ${ln})`;
        else if (lang === "gdscript") out = `${ln}.has(${item})`;
        else if (lang === "csharp") out = `${ln}.Contains(${item})`;
        else if (lang === "unreal_cpp") out = `${ln}.Contains(${item})`;
        else if (lang === "roblox_luau" || lang === "love2d") out = `(table.find(${ln}, ${item}) ~= nil)`;
        else if (lang === "c") out = `0 /* has(${ln}, ${item}) */`;
        else out = `${ln}.includes(${item})`;
        break;
      }
      case "data.load": {
        const k = escStr(findGrapeByName(node, "key")?.value || "data");
        const fb = exprInput(node, "fallback", visiting);
        if (lang === "csharp") out = `PlayerPrefs.GetString("${k}", String.valueOf(${fb}))`;
        else if (lang === "javascript" || lang === "typescript") out = `(localStorage.getItem("${k}") ?? ${fb})`;
        else out = `${fb} /* load("${k}") */`;
        break;
      }
      case "game.on_touch": {
        const tag = String(findGrapeByName(node, "tag")?.value || "Coin");
        out = lit("string", tag);
        break;
      }
      case "net.fetch": {
        const url = escStr(findGrapeByName(node, "url")?.value || "");
        out = `"response_from_${url}"`;
        break;
      }
      default:
        out = lit(grape.dataType, grape.value);
    }

    visiting.delete(key);
    return out;
  }

  function emitFlowFrom(node, flowName, indent, lines, depth) {
    const g = findGrapeByName(node, flowName);
    if (!g) return;
    for (const v of outgoingFlows(graph, node.id, g.id)) {
      const next = findNode(graph, v.to.nodeId);
      if (next) emitNode(next, indent, lines, depth + 1);
    }
  }

  function emitNode(node, indent, lines, depth = 0) {
    if (depth > 64) {
      lines.push(`${indent}// Max recursion depth reached at ${node.title}`);
      return;
    }
    const isLua = lang === "roblox_luau" || lang === "love2d";
    const pad = "    ";
    const semi = lang === "python" || lang === "gdscript" || isLua ? "" : ";";

    switch (node.type) {
      case "event.start":
        emitFlowFrom(node, "next", indent, lines, depth);
        break;
      case "event.update":
        emitFlowFrom(node, "next", indent, lines, depth);
        break;
      case "event.key": {
        const keyName = String(findGrapeByName(node, "key")?.value || "Space");
        const body = [];
        emitFlowFrom(node, "next", indent + pad, body, depth);
        if (lang === "csharp") {
          lines.push(`${indent}if (Input.GetKeyDown(KeyCode.${keyName})) {`);
          lines.push(...body);
          lines.push(`${indent}}`);
        } else if (lang === "unreal_cpp") {
          const ueKey = keyName === "Space" ? "SpaceBar" : keyName;
          lines.push(`${indent}if (APlayerController* PC = GetWorld() ? GetWorld()->GetFirstPlayerController() : nullptr) {`);
          lines.push(`${indent}    if (PC->WasInputKeyJustPressed(EKeys::${ueKey})) {`);
          emitFlowFrom(node, "next", indent + pad + pad, lines, depth);
          lines.push(`${indent}    }`);
          lines.push(`${indent}}`);
        } else if (lang === "gdscript") {
          lines.push(`${indent}if Input.is_action_just_pressed("${escStr(keyName)}"):`);
          lines.push(...(body.length ? body : [`${indent}${pad}pass`]));
        } else if (lang === "roblox_luau") {
          lines.push(`${indent}if input.KeyCode == Enum.KeyCode.${keyName} then`);
          lines.push(...body);
          lines.push(`${indent}end`);
        } else if (lang === "love2d") {
          lines.push(`${indent}if key == "${escStr(keyName.toLowerCase())}" then`);
          lines.push(...body);
          lines.push(`${indent}end`);
        } else if (lang === "python") {
          lines.push(`${indent}# When key '${keyName}' pressed`);
          emitFlowFrom(node, "next", indent, lines, depth);
        } else {
          lines.push(`${indent}// When key '${keyName}' pressed`);
          emitFlowFrom(node, "next", indent, lines, depth);
        }
        break;
      }
      case "var.set": {
        const name = String(findGrapeByName(node, "varName")?.value ?? "value");
        const id = varRef(name);
        const val = exprInput(node, "value");
        const target =
          lang === "python" || lang === "typescript" || lang === "javascript"
            ? `self.${id}`.replace("self.", lang === "python" ? "self." : "this.")
            : id;
        if (!varSet.has(name) && lang === "c") {
          lines.push(`${indent}float ${target} = ${val};`);
        } else {
          lines.push(`${indent}${target} = ${val}${semi}`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "var.change": {
        const name = String(findGrapeByName(node, "varName")?.value ?? "value");
        const id = varRef(name);
        const amt = exprInput(node, "amount");
        const target =
          lang === "python"
            ? `self.${id}`
            : lang === "typescript" || lang === "javascript"
            ? `this.${id}`
            : id;
        lines.push(`${indent}${target} += ${amt}${semi}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "control.branch": {
        const cond = exprInput(node, "condition");
        const thenLines = [];
        const elseLines = [];
        emitFlowFrom(node, "then", indent + pad, thenLines, depth);
        emitFlowFrom(node, "else", indent + pad, elseLines, depth);
        if (lang === "python" || lang === "gdscript") {
          lines.push(`${indent}if ${cond}:`);
          lines.push(...(thenLines.length ? thenLines : [`${indent}${pad}pass`]));
          if (elseLines.length) {
            lines.push(`${indent}else:`);
            lines.push(...elseLines);
          }
        } else if (isLua) {
          lines.push(`${indent}if ${cond} then`);
          lines.push(...thenLines);
          if (elseLines.length) {
            lines.push(`${indent}else`);
            lines.push(...elseLines);
          }
          lines.push(`${indent}end`);
        } else {
          lines.push(`${indent}if (${cond}) {`);
          lines.push(...thenLines);
          if (elseLines.length) {
            lines.push(`${indent}} else {`);
            lines.push(...elseLines);
          }
          lines.push(`${indent}}`);
        }
        break;
      }
      case "control.loop": {
        const start = exprInput(node, "start");
        const end = exprInput(node, "end");
        const step = exprInput(node, "step");
        const idxVar = `i_${sanitizeIdentifier(node.id.slice(-3), "0")}`;
        loopIndexMap.set(node.id, idxVar);
        const bodyLines = [];
        emitFlowFrom(node, "body", indent + pad, bodyLines, depth);
        if (lang === "python") {
          lines.push(`${indent}for ${idxVar} in range(int(${start}), int(${end}), int(${step})):`);
          lines.push(...(bodyLines.length ? bodyLines : [`${indent}${pad}pass`]));
        } else if (lang === "gdscript") {
          lines.push(`${indent}for ${idxVar} in range(int(${start}), int(${end}), int(${step})):`);
          lines.push(...(bodyLines.length ? bodyLines : [`${indent}${pad}pass`]));
        } else if (isLua) {
          lines.push(`${indent}for ${idxVar} = ${start}, (${end}) - 1, ${step} do`);
          lines.push(...bodyLines);
          lines.push(`${indent}end`);
        } else if (lang === "c" || lang === "csharp" || lang === "unreal_cpp") {
          lines.push(`${indent}for (int ${idxVar} = (int)(${start}); ${idxVar} < (int)(${end}); ${idxVar} += (int)(${step})) {`);
          lines.push(...bodyLines);
          lines.push(`${indent}}`);
        } else {
          lines.push(`${indent}for (let ${idxVar} = ${start}; ${idxVar} < ${end}; ${idxVar} += ${step}) {`);
          lines.push(...bodyLines);
          lines.push(`${indent}}`);
        }
        emitFlowFrom(node, "completed", indent, lines, depth);
        break;
      }
      case "control.sequence":
        emitFlowFrom(node, "then_1", indent, lines, depth);
        emitFlowFrom(node, "then_2", indent, lines, depth);
        break;
      case "control.wait": {
        const secs = exprInput(node, "seconds");
        if (lang === "roblox_luau") {
          lines.push(`${indent}task.wait(${secs})`);
        } else if (lang === "gdscript") {
          lines.push(`${indent}await get_tree().create_timer(${secs}).timeout`);
        } else {
          const cmt = lang === "python" ? "#" : isLua ? "--" : "//";
          lines.push(`${indent}${cmt} Wait ${secs} second(s)`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "unity.set_position": {
        const pos = exprInput(node, "position");
        if (lang === "csharp") lines.push(`${indent}transform.position = ${pos};`);
        else if (lang === "gdscript") lines.push(`${indent}position = ${pos}`);
        else if (lang === "unreal_cpp") lines.push(`${indent}if (GetOwner()) { GetOwner()->SetActorLocation(${pos}); }`);
        else if (lang === "roblox_luau") lines.push(`${indent}targetPart.Position = ${pos}`);
        else if (lang === "love2d") lines.push(`${indent}entity.x, entity.y = (${pos}).x, (${pos}).y`);
        else if (lang === "python") lines.push(`${indent}# set position = ${pos}`);
        else lines.push(`${indent}// set position = ${pos}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "unity.transform_move": {
        const dir = exprInput(node, "direction");
        const speed = exprInput(node, "speed");
        const dt = exprInput(node, "delta");
        if (lang === "csharp") {
          lines.push(`${indent}transform.Translate(${dir} * (${speed} * ${dt}));`);
        } else if (lang === "gdscript") {
          lines.push(`${indent}translate(${dir} * (${speed} * ${dt}))`);
        } else if (lang === "unreal_cpp") {
          lines.push(`${indent}if (GetOwner()) { GetOwner()->AddActorLocalOffset(${dir} * (${speed} * ${dt})); }`);
        } else if (lang === "roblox_luau") {
          lines.push(`${indent}targetPart.CFrame = targetPart.CFrame + (${dir} * (${speed} * ${dt}))`);
        } else if (lang === "love2d") {
          lines.push(`${indent}entity.x = entity.x + (${dir}).x * ${speed} * ${dt}`);
          lines.push(`${indent}entity.y = entity.y + (${dir}).y * ${speed} * ${dt}`);
        } else if (lang === "c") {
          lines.push(`${indent}gv_translate(${dir}, ${speed}, ${dt});`);
        } else if (lang === "python") {
          lines.push(`${indent}self.translate(${dir}, ${speed}, ${dt})`);
        } else {
          lines.push(`${indent}this.translate(${dir}, ${speed}, ${dt});`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "unity.transform_rotate": {
        const axis = exprInput(node, "axis");
        const dt = exprInput(node, "delta");
        if (lang === "csharp") {
          lines.push(`${indent}transform.Rotate(${axis} * ${dt});`);
        } else if (lang === "gdscript") {
          lines.push(`${indent}rotation_degrees += ${axis} * ${dt}`);
        } else if (lang === "unreal_cpp") {
          lines.push(`${indent}if (GetOwner()) { GetOwner()->AddActorLocalRotation(FRotator((${axis}).Y * ${dt}, (${axis}).Z * ${dt}, (${axis}).X * ${dt})); }`);
        } else if (lang === "roblox_luau") {
          lines.push(`${indent}targetPart.CFrame = targetPart.CFrame * CFrame.Angles(math.rad((${axis}).X * ${dt}), math.rad((${axis}).Y * ${dt}), math.rad((${axis}).Z * ${dt}))`);
        } else if (lang === "love2d") {
          lines.push(`${indent}entity.angle = entity.angle + (${axis}).z * ${dt}`);
        } else if (lang === "c") {
          lines.push(`${indent}gv_rotate(${axis}, ${dt});`);
        } else if (lang === "python") {
          lines.push(`${indent}self.rotate(${axis}, ${dt})`);
        } else {
          lines.push(`${indent}this.rotate(${axis}, ${dt});`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "io.log": {
        const msg = exprInput(node, "message");
        const level = String(findGrapeByName(node, "level")?.value || "info");
        if (lang === "csharp") {
          const fn = level === "error" ? "LogError" : level === "warn" ? "LogWarning" : "Log";
          lines.push(`${indent}Debug.${fn}(${msg});`);
        } else if (lang === "unreal_cpp") {
          const verb = level === "error" ? "Error" : level === "warn" ? "Warning" : "Log";
          lines.push(`${indent}UE_LOG(LogTemp, ${verb}, TEXT("%s"), *FString(${msg}));`);
        } else if (lang === "vscode_ext") {
          const fn = level === "error" ? "showErrorMessage" : level === "warn" ? "showWarningMessage" : "showInformationMessage";
          lines.push(`${indent}vscode.window.${fn}(String(${msg}));`);
        } else if (lang === "gdscript") {
          const fn = level === "error" ? "push_error" : level === "warn" ? "push_warning" : "print";
          lines.push(`${indent}${fn}(${msg})`);
        } else if (isLua) {
          const fn = level === "warn" && lang === "roblox_luau" ? "warn" : "print";
          lines.push(`${indent}${fn}(${msg})`);
        } else if (lang === "python") {
          const prefix = level === "info" ? "" : `"[${level.toUpperCase()}]", `;
          lines.push(`${indent}print(${prefix}${msg})`);
        } else if (lang === "c") {
          const g = findGrapeByName(node, "message");
          const isStr = g?.dataType === "string" || typeof msg === "string" && msg.startsWith('"');
          lines.push(
            isStr
              ? `${indent}printf("%s\\n", ${msg});`
              : `${indent}printf("%g\\n", (double)(${msg}));`
          );
        } else {
          const fn = level === "error" ? "error" : level === "warn" ? "warn" : "log";
          lines.push(`${indent}console.${fn}(${msg});`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "game.damage":
      case "game.heal": {
        const vname = varRef(findGrapeByName(node, "varName")?.value || "health");
        const amt = exprInput(node, "amount");
        const target = lang === "python" ? `self.${vname}` : lang === "typescript" || lang === "javascript" ? `this.${vname}` : vname;
        if (node.type === "game.damage") {
          if (lang === "python") lines.push(`${indent}${target} = max(0, ${target} - ${amt})`);
          else if (lang === "csharp") lines.push(`${indent}${target} = Mathf.Max(0, ${target} - ${amt});`);
          else if (lang === "gdscript" || isLua) lines.push(`${indent}${target} = max(0, ${target} - ${amt})`);
          else lines.push(`${indent}${target} = Math.max(0, ${target} - ${amt})${semi}`);
        } else {
          const maxHp = exprInput(node, "maxHealth");
          if (lang === "python") lines.push(`${indent}${target} = min(${maxHp}, ${target} + ${amt})`);
          else if (lang === "csharp") lines.push(`${indent}${target} = Mathf.Min(${maxHp}, ${target} + ${amt});`);
          else if (lang === "gdscript" || isLua) lines.push(`${indent}${target} = min(${maxHp}, ${target} + ${amt})`);
          else lines.push(`${indent}${target} = Math.min(${maxHp}, ${target} + ${amt})${semi}`);
        }
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "game.play_sound": {
        const snd = escStr(findGrapeByName(node, "soundName")?.value || "sound");
        const cmt = lang === "python" || lang === "gdscript" ? "#" : isLua ? "--" : "//";
        lines.push(`${indent}${cmt} Play sound: ${snd}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "game.spawn_fx": {
        const fx = escStr(findGrapeByName(node, "effectName")?.value || "Sparkles");
        const pos = exprInput(node, "position");
        const cmt = lang === "python" || lang === "gdscript" ? "#" : isLua ? "--" : "//";
        lines.push(`${indent}${cmt} Spawn effect '${fx}' at ${pos}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "list.add": {
        const ln = sanitizeIdentifier(findGrapeByName(node, "listName")?.value || "inventory");
        const item = exprInput(node, "item");
        if (lang === "python" || lang === "gdscript") lines.push(`${indent}${ln}.append(${item})`);
        else if (lang === "csharp") lines.push(`${indent}${ln}.Add(${item});`);
        else if (lang === "unreal_cpp") lines.push(`${indent}${ln}.Add(${item});`);
        else if (isLua) lines.push(`${indent}table.insert(${ln}, ${item})`);
        else if (lang === "c") lines.push(`${indent}/* add ${item} to ${ln} */`);
        else lines.push(`${indent}${ln}.push(${item});`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "list.remove": {
        const ln = sanitizeIdentifier(findGrapeByName(node, "listName")?.value || "inventory");
        const item = exprInput(node, "item");
        if (lang === "python") lines.push(`${indent}if ${item} in ${ln}: ${ln}.remove(${item})`);
        else if (lang === "gdscript") lines.push(`${indent}${ln}.erase(${item})`);
        else if (lang === "csharp" || lang === "unreal_cpp") lines.push(`${indent}${ln}.Remove(${item});`);
        else lines.push(`${indent}${lang === "c" ? "/*" : isLua ? "--" : "//"} remove ${item} from ${ln}${lang === "c" ? " */" : ""}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "ui.set_text": {
        const lbl = sanitizeIdentifier(findGrapeByName(node, "labelId")?.value || "Label");
        const txt = exprInput(node, "text");
        if (lang === "csharp" || lang === "gdscript") lines.push(`${indent}${lbl}.text = String(${txt})${semi}`.replace("String(", lang === "gdscript" ? "str(" : "System.Convert.ToString("));
        else if (lang === "roblox_luau") lines.push(`${indent}${lbl}.Text = tostring(${txt})`);
        else lines.push(`${indent}${lang === "python" ? "#" : isLua ? "--" : "//"} UI ${lbl} = ${txt}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "ui.popup": {
        const title = escStr(findGrapeByName(node, "title")?.value || "Notice");
        const msg = exprInput(node, "message");
        if (lang === "vscode_ext") lines.push(`${indent}vscode.window.showInformationMessage(\`${title}: \${${msg}}\`);`);
        else if (lang === "javascript" || lang === "typescript") lines.push(`${indent}alert(\`${title}: \${${msg}}\`);`);
        else lines.push(`${indent}${lang === "python" || lang === "gdscript" ? "#" : isLua ? "--" : "//"} Popup [${title}]: ${msg}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "data.save": {
        const k = escStr(findGrapeByName(node, "key")?.value || "data");
        const val = exprInput(node, "value");
        if (lang === "csharp") lines.push(`${indent}PlayerPrefs.SetString("${k}", System.Convert.ToString(${val}));`);
        else if (lang === "javascript" || lang === "typescript") lines.push(`${indent}localStorage.setItem("${k}", String(${val}));`);
        else lines.push(`${indent}${lang === "python" || lang === "gdscript" ? "#" : isLua ? "--" : "//"} Save ${k} = ${val}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "net.fetch": {
        const url = escStr(findGrapeByName(node, "url")?.value || "");
        lines.push(`${indent}${lang === "python" || lang === "gdscript" ? "#" : isLua ? "--" : "//"} Fetch ${url}`);
        emitFlowFrom(node, "out", indent, lines, depth);
        break;
      }
      case "control.every":
      case "game.on_touch":
      case "ui.on_click":
        emitFlowFrom(node, "next", indent, lines, depth);
        break;
      default: {
        const label = findGrapeByName(node, "label")?.value || node.title;
        lines.push(`${indent}${lang === "python" || lang === "gdscript" ? "#" : "//"} Custom bunch: ${label}`);
        emitFlowFrom(node, "out", indent, lines, depth);
      }
    }
  }

  return { props, varRef, lit, emitNode, usedDelta };
}

function csType(t) {
  switch (t) {
    case "int": return "int";
    case "float":
    case "number": return "float";
    case "string": return "string";
    case "bool": return "bool";
    case "vec3": return "Vector3";
    default: return "object";
  }
}

function cType(t) {
  switch (t) {
    case "int": return "int";
    case "float":
    case "number": return "float";
    case "string": return "const char*";
    case "bool": return "int";
    case "vec3": return "GVVec3";
    default: return "double";
  }
}

function tsType(t) {
  switch (t) {
    case "int":
    case "float":
    case "number": return "number";
    case "string": return "string";
    case "bool": return "boolean";
    case "vec3": return "{ x: number; y: number; z: number }";
    default: return "unknown";
  }
}

function pyType(t) {
  switch (t) {
    case "int": return "int";
    case "float":
    case "number": return "float";
    case "string": return "str";
    case "bool": return "bool";
    case "vec3": return "tuple[float, float, float]";
    default: return "object";
  }
}

function gdType(t) {
  switch (t) {
    case "int": return "int";
    case "float":
    case "number": return "float";
    case "string": return "String";
    case "bool": return "bool";
    case "vec3": return "Vector3";
    default: return "Variant";
  }
}

export function transpileCSharp(graph) {
  const cg = createCodegen(graph, "csharp");
  const cls = toPascalCase(graph.metadata?.className || graph.name);
  const ns = graph.metadata?.namespace || "GrapeVine.Generated";
  const base = graph.metadata?.baseClass || "MonoBehaviour";
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `// Generated by GrapeVine Studio — ${graph.name}`,
    `// Target: Unity C# (${base})`,
    `using UnityEngine;`,
    ``,
    `namespace ${ns}`,
    `{`,
    `    public class ${cls} : ${base}`,
    `    {`,
  ];

  // Exposed grape properties
  for (const p of cg.props) {
    const gp = p.grape.properties || {};
    if (gp.description) lines.push(`        [Tooltip("${escStr(gp.description)}")]`);
    if (gp.min !== undefined && gp.max !== undefined) {
      lines.push(`        [Range(${fmtFloatCS(gp.min)}, ${fmtFloatCS(gp.max)})]`);
    }
    lines.push(
      `        [SerializeField] private ${csType(p.grape.dataType)} ${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)};`
    );
  }
  // Graph variables
  for (const v of graph.variables || []) {
    const attr = v.exposed ? "[SerializeField] public" : "private";
    lines.push(`        ${attr} ${csType(v.dataType)} ${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)};`);
  }
  if (cg.props.length || (graph.variables || []).length) lines.push(``);

  if (startNodes.length) {
    lines.push(`        private void Start()`);
    lines.push(`        {`);
    for (const s of startNodes) cg.emitNode(s, "            ", lines);
    lines.push(`        }`);
    lines.push(``);
  }
  if (updateNodes.length || keyNodes.length) {
    lines.push(`        private void Update()`);
    lines.push(`        {`);
    for (const u of updateNodes) cg.emitNode(u, "            ", lines);
    for (const k of keyNodes) cg.emitNode(k, "            ", lines);
    lines.push(`        }`);
  }
  if (!startNodes.length && !updateNodes.length && !keyNodes.length) {
    lines.push(`        // Add an On Start or On Update bunch to generate lifecycle methods.`);
  }

  lines.push(`    }`, `}`);
  return lines.join("\n");
}

export function transpileC(graph) {
  const cg = createCodegen(graph, "c");
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");
  const lines = [
    `/* Generated by GrapeVine Studio — ${graph.name} */`,
    `/* Target: C99 */`,
    `#include <stdio.h>`,
    `#include <stdlib.h>`,
    `#include <math.h>`,
    ``,
    `typedef struct { float x, y, z; } GVVec3;`,
    `static float gv_clamp(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }`,
    `static void gv_translate(GVVec3 d, float s, float dt) {`,
    `    printf("[Transform] move (%g, %g, %g)\\n", d.x * s * dt, d.y * s * dt, d.z * s * dt);`,
    `}`,
    `static void gv_rotate(GVVec3 a, float dt) {`,
    `    printf("[Transform] rotate (%g, %g, %g)\\n", a.x * dt, a.y * dt, a.z * dt);`,
    `}`,
    ``,
  ];

  for (const p of cg.props) {
    lines.push(`static ${cType(p.grape.dataType)} ${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)};`);
  }
  for (const v of graph.variables || []) {
    lines.push(`static ${cType(v.dataType)} ${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)};`);
  }
  if (cg.props.length || (graph.variables || []).length) lines.push(``);

  lines.push(`void gv_start(void) {`);
  for (const s of startNodes) cg.emitNode(s, "    ", lines);
  for (const k of keyNodes) cg.emitNode(k, "    ", lines);
  lines.push(`}`, ``);

  if (updateNodes.length) {
    lines.push(`void gv_update(float delta) {`);
    for (const u of updateNodes) cg.emitNode(u, "    ", lines);
    lines.push(`}`, ``);
  }

  lines.push(`int main(void) {`);
  lines.push(`    gv_start();`);
  if (updateNodes.length) {
    lines.push(`    for (int tick = 0; tick < 3; tick++) { gv_update(0.016f); }`);
  }
  lines.push(`    return 0;`, `}`);
  return lines.join("\n");
}

export function transpilePython(graph) {
  const cg = createCodegen(graph, "python");
  const cls = toPascalCase(graph.metadata?.className || graph.name);
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `# Generated by GrapeVine Studio — ${graph.name}`,
    `# Target: Python 3`,
    `from __future__ import annotations`,
    `import random`,
    ``,
    ``,
    `class ${cls}:`,
    `    def __init__(self) -> None:`,
  ];

  const initLines = [];
  for (const p of cg.props) {
    initLines.push(`        self.${p.fieldName}: ${pyType(p.grape.dataType)} = ${cg.lit(p.grape.dataType, p.grape.value)}`);
  }
  for (const v of graph.variables || []) {
    initLines.push(`        self.${cg.varRef(v.name)}: ${pyType(v.dataType)} = ${cg.lit(v.dataType, v.defaultValue)}`);
  }
  lines.push(...(initLines.length ? initLines : [`        pass`]));
  lines.push(``);

  lines.push(`    def translate(self, direction, speed: float, delta: float) -> None:`);
  lines.push(`        dx, dy, dz = (direction[0] * speed * delta, direction[1] * speed * delta, direction[2] * speed * delta)`);
  lines.push(`        print(f"[Transform] move ({dx:.3f}, {dy:.3f}, {dz:.3f})")`);
  lines.push(``);
  lines.push(`    def rotate(self, axis, delta: float) -> None:`);
  lines.push(`        print(f"[Transform] rotate ({axis[0]*delta:.2f}, {axis[1]*delta:.2f}, {axis[2]*delta:.2f})")`);
  lines.push(``);

  lines.push(`    def start(self) -> None:`);
  const sLines = [];
  for (const s of startNodes) cg.emitNode(s, "        ", sLines);
  for (const k of keyNodes) cg.emitNode(k, "        ", sLines);
  lines.push(...(sLines.length ? sLines : [`        pass`]));
  lines.push(``);

  if (updateNodes.length) {
    lines.push(`    def update(self, delta: float = 0.016) -> None:`);
    const uLines = [];
    for (const u of updateNodes) cg.emitNode(u, "        ", uLines);
    lines.push(...(uLines.length ? uLines : [`        pass`]));
    lines.push(``);
  }

  lines.push(``);
  lines.push(`if __name__ == "__main__":`);
  lines.push(`    app = ${cls}()`);
  lines.push(`    app.start()`);
  if (updateNodes.length) {
    lines.push(`    for _ in range(3):`);
    lines.push(`        app.update(0.016)`);
  }
  return lines.join("\n");
}

export function transpileTypeScript(graph) {
  const cg = createCodegen(graph, "typescript");
  const cls = toPascalCase(graph.metadata?.className || graph.name);
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `// Generated by GrapeVine Studio — ${graph.name}`,
    `// Target: TypeScript`,
    ``,
    `export class ${cls} {`,
  ];

  for (const p of cg.props) {
    lines.push(`    public ${p.fieldName}: ${tsType(p.grape.dataType)} = ${cg.lit(p.grape.dataType, p.grape.value)};`);
  }
  for (const v of graph.variables || []) {
    const mod = v.exposed ? "public" : "private";
    lines.push(`    ${mod} ${cg.varRef(v.name)}: ${tsType(v.dataType)} = ${cg.lit(v.dataType, v.defaultValue)};`);
  }
  if (cg.props.length || (graph.variables || []).length) lines.push(``);

  lines.push(`    protected translate(dir: { x: number; y: number; z: number }, speed: number, delta: number): void {`);
  lines.push(`        console.log(\`[Transform] move (\${(dir.x * speed * delta).toFixed(3)}, \${(dir.y * speed * delta).toFixed(3)}, \${(dir.z * speed * delta).toFixed(3)})\`);`);
  lines.push(`    }`);
  lines.push(`    protected rotate(axis: { x: number; y: number; z: number }, delta: number): void {`);
  lines.push(`        console.log(\`[Transform] rotate (\${(axis.x * delta).toFixed(2)}, \${(axis.y * delta).toFixed(2)}, \${(axis.z * delta).toFixed(2)})\`);`);
  lines.push(`    }`);
  lines.push(``);

  lines.push(`    public start(): void {`);
  for (const s of startNodes) cg.emitNode(s, "        ", lines);
  lines.push(`    }`);
  if (updateNodes.length) {
    lines.push(``);
    lines.push(`    public update(delta = 0.016): void {`);
    for (const u of updateNodes) cg.emitNode(u, "        ", lines);
    lines.push(`    }`);
  }
  lines.push(`}`);
  return lines.join("\n");
}

export function transpileJavaScript(graph) {
  const cg = createCodegen(graph, "javascript");
  const cls = toPascalCase(graph.metadata?.className || graph.name);
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `// Generated by GrapeVine Studio — ${graph.name}`,
    `// Target: JavaScript (ES Module)`,
    ``,
    `export class ${cls} {`,
    `    constructor() {`,
  ];
  for (const p of cg.props) {
    lines.push(`        this.${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)};`);
  }
  for (const v of graph.variables || []) {
    lines.push(`        this.${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)};`);
  }
  lines.push(`    }`, ``);
  lines.push(`    translate(dir, speed, delta) {`);
  lines.push(`        console.log("[Transform] move", dir.x * speed * delta, dir.y * speed * delta, dir.z * speed * delta);`);
  lines.push(`    }`);
  lines.push(`    rotate(axis, delta) {`);
  lines.push(`        console.log("[Transform] rotate", axis.x * delta, axis.y * delta, axis.z * delta);`);
  lines.push(`    }`, ``);

  lines.push(`    start() {`);
  for (const s of startNodes) cg.emitNode(s, "        ", lines);
  lines.push(`    }`);
  if (updateNodes.length) {
    lines.push(``);
    lines.push(`    update(delta = 0.016) {`);
    for (const u of updateNodes) cg.emitNode(u, "        ", lines);
    lines.push(`    }`);
  }
  lines.push(`}`);
  return lines.join("\n");
}

export function transpileGDScript(graph) {
  const cg = createCodegen(graph, "gdscript");
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `# Generated by GrapeVine Studio — ${graph.name}`,
    `# Target: Godot 4 GDScript`,
    `extends Node3D`,
    ``,
  ];
  for (const p of cg.props) {
    const gp = p.grape.properties || {};
    const exp =
      gp.min !== undefined && gp.max !== undefined
        ? `@export_range(${gp.min}, ${gp.max})`
        : `@export`;
    lines.push(`${exp} var ${p.fieldName}: ${gdType(p.grape.dataType)} = ${cg.lit(p.grape.dataType, p.grape.value)}`);
  }
  for (const v of graph.variables || []) {
    const exp = v.exposed ? "@export " : "";
    lines.push(`${exp}var ${cg.varRef(v.name)}: ${gdType(v.dataType)} = ${cg.lit(v.dataType, v.defaultValue)}`);
  }
  if (cg.props.length || (graph.variables || []).length) lines.push(``);

  if (startNodes.length) {
    lines.push(`func _ready() -> void:`);
    const sLines = [];
    for (const s of startNodes) cg.emitNode(s, "    ", sLines);
    lines.push(...(sLines.length ? sLines : [`    pass`]));
    lines.push(``);
  }
  if (updateNodes.length || keyNodes.length) {
    lines.push(`func _process(delta: float) -> void:`);
    const uLines = [];
    for (const u of updateNodes) cg.emitNode(u, "    ", uLines);
    for (const k of keyNodes) cg.emitNode(k, "    ", uLines);
    lines.push(...(uLines.length ? uLines : [`    pass`]));
  }
  return lines.join("\n");
}

function ueType(t) {
  switch (t) {
    case "int": return "int32";
    case "float":
    case "number": return "float";
    case "string": return "FString";
    case "bool": return "bool";
    case "vec3": return "FVector";
    default: return "FString";
  }
}

export function transpileUnrealCpp(graph) {
  const cg = createCodegen(graph, "unreal_cpp");
  const cls = `U${toPascalCase(graph.metadata?.className || graph.name)}Component`;
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `// Generated by GrapeVine Studio — ${graph.name}`,
    `// Target: Unreal Engine 5 C++ (ActorComponent)`,
    `#pragma once`,
    `#include "CoreMinimal.h"`,
    `#include "Components/ActorComponent.h"`,
    `#include "GameFramework/PlayerController.h"`,
    `#include "InputCoreTypes.h"`,
    ``,
    `UCLASS(ClassGroup=(GrapeVine), meta=(BlueprintSpawnableComponent))`,
    `class ${cls} : public UActorComponent`,
    `{`,
    `    GENERATED_BODY()`,
    ``,
    `public:`,
    `    ${cls}() { PrimaryComponentTick.bCanEverTick = true; }`,
    ``,
  ];

  for (const p of cg.props) {
    lines.push(`    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GrapeVine")`);
    lines.push(`    ${ueType(p.grape.dataType)} ${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)};`);
  }
  for (const v of graph.variables || []) {
    if (v.exposed) lines.push(`    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GrapeVine")`);
    lines.push(`    ${ueType(v.dataType)} ${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)};`);
  }
  lines.push(``);

  lines.push(`    virtual void BeginPlay() override`);
  lines.push(`    {`);
  lines.push(`        Super::BeginPlay();`);
  for (const s of startNodes) cg.emitNode(s, "        ", lines);
  lines.push(`    }`);
  lines.push(``);

  lines.push(`    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction) override`);
  lines.push(`    {`);
  lines.push(`        Super::TickComponent(DeltaTime, TickType, ThisTickFunction);`);
  for (const u of updateNodes) cg.emitNode(u, "        ", lines);
  for (const k of keyNodes) cg.emitNode(k, "        ", lines);
  lines.push(`    }`);
  lines.push(`};`);
  return lines.join("\n");
}

export function transpileVSCodeExt(graph) {
  const cg = createCodegen(graph, "vscode_ext");
  const cls = toPascalCase(graph.metadata?.className || graph.name);
  const cmdId = `grapevine.${sanitizeIdentifier(graph.name, "run").toLowerCase()}`;
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `// Generated by GrapeVine Studio — ${graph.name}`,
    `// Target: VS Code Extension (TypeScript)`,
    `import * as vscode from "vscode";`,
    ``,
    `export function activate(context: vscode.ExtensionContext): void {`,
    `    const config = vscode.workspace.getConfiguration("grapevine");`,
  ];

  for (const p of cg.props) {
    lines.push(
      `    let ${p.fieldName}: ${tsType(p.grape.dataType)} = config.get("${p.fieldName}", ${cg.lit(p.grape.dataType, p.grape.value)});`
    );
  }
  for (const v of graph.variables || []) {
    lines.push(
      `    let ${cg.varRef(v.name)}: ${tsType(v.dataType)} = ${cg.lit(v.dataType, v.defaultValue)};`
    );
  }
  lines.push(``);
  lines.push(`    const disposable = vscode.commands.registerCommand("${cmdId}", () => {`);
  lines.push(`        const delta = 0.016;`);
  for (const s of startNodes) cg.emitNode(s, "        ", lines);
  for (const k of keyNodes) cg.emitNode(k, "        ", lines);
  for (const u of updateNodes) cg.emitNode(u, "        ", lines);
  lines.push(`    });`);
  lines.push(``);
  lines.push(`    context.subscriptions.push(disposable);`);
  lines.push(`}`);
  lines.push(``);
  lines.push(`export function deactivate(): void {}`);
  return lines.join("\n");
}

export function transpileRobloxLuau(graph) {
  const cg = createCodegen(graph, "roblox_luau");
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `-- Generated by GrapeVine Studio — ${graph.name}`,
    `-- Target: Roblox (Luau)`,
    `local RunService = game:GetService("RunService")`,
    `local UserInputService = game:GetService("UserInputService")`,
    `local targetPart = script.Parent`,
    ``,
  ];

  for (const p of cg.props) {
    lines.push(`local ${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)}`);
  }
  for (const v of graph.variables || []) {
    lines.push(`local ${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)}`);
  }
  if (cg.props.length || (graph.variables || []).length) lines.push(``);

  for (const s of startNodes) cg.emitNode(s, "", lines);
  if (updateNodes.length) {
    lines.push(``);
    lines.push(`RunService.Heartbeat:Connect(function(delta)`);
    for (const u of updateNodes) cg.emitNode(u, "    ", lines);
    lines.push(`end)`);
  }
  if (keyNodes.length) {
    lines.push(``);
    lines.push(`UserInputService.InputBegan:Connect(function(input, gameProcessed)`);
    lines.push(`    if gameProcessed then return end`);
    for (const k of keyNodes) cg.emitNode(k, "    ", lines);
    lines.push(`end)`);
  }
  return lines.join("\n");
}

export function transpileLove2D(graph) {
  const cg = createCodegen(graph, "love2d");
  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const keyNodes = (graph.nodes || []).filter((n) => n.type === "event.key");
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  const lines = [
    `-- Generated by GrapeVine Studio — ${graph.name}`,
    `-- Target: LÖVE 2D (Lua)`,
    `local entity = { x = 0, y = 0, angle = 0 }`,
  ];

  for (const p of cg.props) {
    lines.push(`local ${p.fieldName} = ${cg.lit(p.grape.dataType, p.grape.value)}`);
  }
  for (const v of graph.variables || []) {
    lines.push(`local ${cg.varRef(v.name)} = ${cg.lit(v.dataType, v.defaultValue)}`);
  }
  lines.push(``);

  lines.push(`function love.load()`);
  for (const s of startNodes) cg.emitNode(s, "    ", lines);
  lines.push(`end`, ``);

  if (updateNodes.length) {
    lines.push(`function love.update(dt)`);
    for (const u of updateNodes) cg.emitNode(u, "    ", lines);
    lines.push(`end`, ``);
  }
  if (keyNodes.length) {
    lines.push(`function love.keypressed(key)`);
    for (const k of keyNodes) cg.emitNode(k, "    ", lines);
    lines.push(`end`);
  }
  return lines.join("\n");
}

const TRANSPILER_REGISTRY = {
  csharp: { id: "csharp", label: "Unity (C#)", ext: ".cs", transpile: transpileCSharp },
  gdscript: { id: "gdscript", label: "Godot 4 (GDScript)", ext: ".gd", transpile: transpileGDScript },
  unreal_cpp: { id: "unreal_cpp", label: "Unreal Engine (C++)", ext: ".cpp", transpile: transpileUnrealCpp },
  vscode_ext: { id: "vscode_ext", label: "VS Code Extension (TS)", ext: ".ts", transpile: transpileVSCodeExt },
  roblox_luau: { id: "roblox_luau", label: "Roblox (Luau)", ext: ".luau", transpile: transpileRobloxLuau },
  love2d: { id: "love2d", label: "LÖVE 2D (Lua)", ext: ".lua", transpile: transpileLove2D },
  c: { id: "c", label: "C (C99)", ext: ".c", transpile: transpileC },
  python: { id: "python", label: "Python 3", ext: ".py", transpile: transpilePython },
  typescript: { id: "typescript", label: "TypeScript", ext: ".ts", transpile: transpileTypeScript },
  javascript: { id: "javascript", label: "JavaScript (ES)", ext: ".js", transpile: transpileJavaScript },
};

export function registerTranspiler(plugin) {
  if (!plugin?.id || typeof plugin.transpile !== "function") {
    throw new Error("Transpiler plugin must define `id` and `transpile(graph)`.");
  }
  TRANSPILER_REGISTRY[plugin.id] = plugin;
}

export function transpileGraph(graph, target = "csharp") {
  const entry = TRANSPILER_REGISTRY[target] || TRANSPILER_REGISTRY.csharp;
  return entry.transpile(graph);
}

export function getTranspilerMeta(target) {
  return TRANSPILER_REGISTRY[target] || TRANSPILER_REGISTRY.csharp;
}

export function exportProjectFiles(graph, target = "csharp") {
  const code = transpileGraph(graph, target);
  const cls = toPascalCase(graph.metadata?.className || graph.name || "GrapeVineApp");
  const slug = sanitizeIdentifier(graph.name || "grapevine_app", "grapevine_app").toLowerCase();

  if (target === "vscode_ext") {
    const cmdId = `grapevine.${slug}`;
    return {
      "package.json": JSON.stringify(
        {
          name: slug,
          displayName: graph.name || "GrapeVine Extension",
          version: "0.1.0",
          engines: { vscode: "^1.85.0" },
          activationEvents: [`onCommand:${cmdId}`],
          main: "./out/extension.js",
          contributes: { commands: [{ command: cmdId, title: `GrapeVine: Run ${graph.name || "Program"}` }] },
          scripts: { compile: "tsc -p ./" },
          devDependencies: { "@types/vscode": "^1.85.0", typescript: "^5.3.0" },
        },
        null,
        2
      ),
      "tsconfig.json": JSON.stringify(
        {
          compilerOptions: { module: "commonjs", target: "ES2020", outDir: "out", rootDir: "src", strict: true },
          include: ["src"],
        },
        null,
        2
      ),
      "src/extension.ts": code,
    };
  }
  if (target === "love2d") {
    return {
      "conf.lua": `function love.conf(t)\n  t.window.title = "${escStr(graph.name || "GrapeVine Game")}"\n  t.window.width = 800\n  t.window.height = 600\nend\n`,
      "main.lua": code,
    };
  }
  if (target === "gdscript") {
    return {
      "project.godot": `config_version=5\n\n[application]\nconfig/name="${escStr(graph.name || "GrapeVine Godot")}"\n`,
      "main.gd": code,
    };
  }
  if (target === "c") {
    return {
      "main.c": code,
      "Makefile": `all:\n\tgcc -std=c99 -Wall main.c -lm -o ${slug}\n`,
    };
  }
  if (target === "typescript" || target === "javascript") {
    const ext = target === "typescript" ? "ts" : "js";
    return {
      "package.json": JSON.stringify({ name: slug, version: "0.1.0", type: "module", main: `index.${ext}` }, null, 2),
      [`index.${ext}`]: code,
    };
  }
  const meta = getTranspilerMeta(target);
  return {
    [`${cls}${meta.ext}`]: code,
    "README.txt": `Generated by GrapeVine Studio\nTarget: ${meta.label}\nCopy ${cls}${meta.ext} into your project.\n`,
  };
}
