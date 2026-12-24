/**
 * Built-in GrapeVine Interpreter / Simulator.
 * Executes flow vines starting from `event.start` and optional `event.update` ticks,
 * lazily evaluating upstream data vines with loop & cycle safety.
 */

import { findNode, findGrape, findGrapeByName } from "./types.js";

function toStr(val) {
  if (val === null || val === undefined) return "null";
  if (typeof val === "object" && "x" in val && "y" in val && "z" in val) {
    return `(${Number(val.x).toFixed(2)}, ${Number(val.y).toFixed(2)}, ${Number(val.z).toFixed(2)})`;
  }
  return String(val);
}

function toNum(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "boolean") return val ? 1 : 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

export function runGraph(graph, options = {}) {
  const maxSteps = options.maxSteps ?? 500;
  const ticks = Math.max(0, Number(options.ticks ?? 3));
  const delta = Number(options.delta ?? 0.016);

  const logs = [];
  const trace = [];
  const visitedNodes = new Set();
  const visitedVines = new Set();
  const vineValues = {};
  const errors = [];

  const variables = {};
  for (const v of graph.variables || []) {
    variables[v.name] = v.defaultValue !== undefined ? JSON.parse(JSON.stringify(v.defaultValue)) : null;
  }

  // Runtime state for simulated game transforms, inventories, and saved data
  const transform = { pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0 } };
  const lists = {};
  const savedStore = {};
  const runtimeOutputs = new Map(); // `${nodeId}:${grapeId}` -> value
  let stepCounter = 0;

  function log(level, message, tick) {
    logs.push({ level, message: String(message), tick });
  }

  function record(node, detail, tick) {
    stepCounter++;
    visitedNodes.add(node.id);
    trace.push({
      step: stepCounter,
      nodeId: node.id,
      nodeTitle: node.title,
      nodeType: node.type,
      detail,
      tick,
    });
  }

  function getIncomingVine(nodeId, grapeId) {
    return (graph.vines || []).find(
      (v) => v.to.nodeId === nodeId && v.to.grapeId === grapeId
    );
  }

  function getOutgoingFlowVines(nodeId, grapeId) {
    return (graph.vines || []).filter(
      (v) => v.from.nodeId === nodeId && v.from.grapeId === grapeId
    );
  }

  function evalInput(node, grapeName, visiting = new Set()) {
    const grape = findGrapeByName(node, grapeName);
    if (!grape) return undefined;
    const vine = getIncomingVine(node.id, grape.id);
    if (vine) {
      visitedVines.add(vine.id);
      const srcNode = findNode(graph, vine.from.nodeId);
      const srcGrape = findGrape(srcNode, vine.from.grapeId);
      if (srcNode && srcGrape) {
        const val = evalOutput(srcNode, srcGrape, visiting);
        vineValues[vine.id] = toStr(val);
        return val;
      }
    }
    return grape.value;
  }

  function evalOutput(node, grape, visiting = new Set()) {
    const key = `${node.id}:${grape.id}`;
    if (runtimeOutputs.has(key)) return runtimeOutputs.get(key);
    if (visiting.has(key)) {
      errors.push(`Cycle detected evaluating ${node.title}.${grape.name}`);
      return grape.value;
    }
    visiting.add(key);
    visitedNodes.add(node.id);

    let result = grape.value;
    switch (node.type) {
      case "value.number":
      case "value.string":
      case "value.bool":
      case "value.vec3":
        result = grape.value;
        break;
      case "var.get": {
        const name = String(evalInput(node, "varName", visiting) ?? "");
        result = name in variables ? variables[name] : null;
        break;
      }
      case "math.binary": {
        const op = String(evalInput(node, "op", visiting) ?? "+");
        const a = toNum(evalInput(node, "a", visiting));
        const b = toNum(evalInput(node, "b", visiting));
        if (op === "+") result = a + b;
        else if (op === "-") result = a - b;
        else if (op === "*") result = a * b;
        else if (op === "/") result = b === 0 ? 0 : a / b;
        else if (op === "%") result = b === 0 ? 0 : a % b;
        else if (op === "^") result = Math.pow(a, b);
        else result = a + b;
        break;
      }
      case "math.clamp": {
        const val = toNum(evalInput(node, "value", visiting));
        const min = toNum(evalInput(node, "min", visiting));
        const max = toNum(evalInput(node, "max", visiting));
        result = Math.min(Math.max(val, min), max);
        break;
      }
      case "math.lerp": {
        const a = toNum(evalInput(node, "a", visiting));
        const b = toNum(evalInput(node, "b", visiting));
        const t = toNum(evalInput(node, "t", visiting));
        result = a + (b - a) * t;
        break;
      }
      case "math.random": {
        const min = toNum(evalInput(node, "min", visiting));
        const max = toNum(evalInput(node, "max", visiting));
        const whole = Boolean(evalInput(node, "whole", visiting));
        const lo = Math.min(min, max);
        const hi = Math.max(min, max);
        result = whole
          ? Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) + Math.ceil(lo)
          : lo + Math.random() * (hi - lo);
        break;
      }
      case "math.round": {
        result = Math.round(toNum(evalInput(node, "value", visiting)));
        break;
      }
      case "logic.compare": {
        const op = String(evalInput(node, "op", visiting) ?? "==");
        const a = evalInput(node, "a", visiting);
        const b = evalInput(node, "b", visiting);
        if (op === "==") result = a == b;
        else if (op === "!=") result = a != b;
        else if (op === "<") result = toNum(a) < toNum(b);
        else if (op === "<=") result = toNum(a) <= toNum(b);
        else if (op === ">") result = toNum(a) > toNum(b);
        else if (op === ">=") result = toNum(a) >= toNum(b);
        else result = false;
        break;
      }
      case "logic.gate": {
        const op = String(evalInput(node, "op", visiting) ?? "AND");
        const a = Boolean(evalInput(node, "a", visiting));
        const b = Boolean(evalInput(node, "b", visiting));
        if (op === "AND") result = a && b;
        else if (op === "OR") result = a || b;
        else if (op === "NOT") result = !a;
        else result = a && b;
        break;
      }
      case "string.concat": {
        const a = toStr(evalInput(node, "a", visiting));
        const b = toStr(evalInput(node, "b", visiting));
        const sep = String(evalInput(node, "separator", visiting) ?? "");
        result = `${a}${sep}${b}`;
        break;
      }
      case "string.format": {
        const tpl = String(evalInput(node, "template", visiting) ?? "");
        const a = toStr(evalInput(node, "a", visiting));
        const b = toStr(evalInput(node, "b", visiting));
        result = tpl.replace(/\{a\}/g, a).replace(/\{b\}/g, b);
        break;
      }
      case "list.has": {
        const listName = String(evalInput(node, "listName", visiting) || "inventory");
        const item = String(evalInput(node, "item", visiting) ?? "");
        result = (lists[listName] || []).includes(item);
        break;
      }
      case "data.load": {
        const keyName = String(evalInput(node, "key", visiting) || "");
        const fallback = evalInput(node, "fallback", visiting);
        result = keyName in savedStore ? savedStore[keyName] : fallback;
        break;
      }
      default:
        result = grape.value;
    }

    visiting.delete(key);
    return result;
  }

  function execFlowFrom(node, flowGrapeName, tick) {
    const outGrape = findGrapeByName(node, flowGrapeName);
    if (!outGrape) return;
    const vines = getOutgoingFlowVines(node.id, outGrape.id);
    for (const v of vines) {
      visitedVines.add(v.id);
      const nextNode = findNode(graph, v.to.nodeId);
      if (nextNode) {
        execNode(nextNode, tick);
      }
    }
  }

  function execNode(node, tick) {
    if (stepCounter >= maxSteps) {
      if (!errors.some((e) => e.includes("Step limit"))) {
        errors.push(`Step limit (${maxSteps}) reached — stopping execution.`);
      }
      return;
    }

    switch (node.type) {
      case "event.start":
        record(node, "Program started", tick);
        execFlowFrom(node, "next", tick);
        break;
      case "event.update": {
        const dg = findGrapeByName(node, "delta");
        if (dg) runtimeOutputs.set(`${node.id}:${dg.id}`, delta);
        record(node, `Tick ${tick} (delta=${delta.toFixed(3)}s)`, tick);
        execFlowFrom(node, "next", tick);
        break;
      }
      case "event.key": {
        const keyName = String(evalInput(node, "key") || "Space");
        record(node, `Key pressed: ${keyName}`, tick);
        execFlowFrom(node, "next", tick);
        break;
      }
      case "control.every": {
        const interval = toNum(evalInput(node, "interval") || 1);
        record(node, `Timer every ${interval}s`, tick);
        execFlowFrom(node, "next", tick);
        break;
      }
      case "game.on_touch": {
        const tag = String(evalInput(node, "tag") || "Coin");
        const og = findGrapeByName(node, "otherName");
        if (og) runtimeOutputs.set(`${node.id}:${og.id}`, tag);
        record(node, `Touched '${tag}'`, tick);
        execFlowFrom(node, "next", tick);
        break;
      }
      case "ui.on_click": {
        const btn = String(evalInput(node, "buttonId") || "PlayButton");
        record(node, `Button clicked: ${btn}`, tick);
        execFlowFrom(node, "next", tick);
        break;
      }
      case "game.damage": {
        const vname = String(evalInput(node, "varName") || "health");
        const amt = toNum(evalInput(node, "amount"));
        const cur = toNum(variables[vname] ?? 100);
        variables[vname] = Math.max(0, cur - amt);
        record(node, `${vname} -= ${amt} → ${variables[vname]}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "game.heal": {
        const vname = String(evalInput(node, "varName") || "health");
        const amt = toNum(evalInput(node, "amount"));
        const maxHp = toNum(evalInput(node, "maxHealth") || 100);
        const cur = toNum(variables[vname] ?? 100);
        variables[vname] = Math.min(maxHp, cur + amt);
        record(node, `${vname} += ${amt} → ${variables[vname]}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "game.play_sound": {
        const snd = String(evalInput(node, "soundName") || "sound");
        const vol = toNum(evalInput(node, "volume") ?? 1);
        record(node, `Play sound '${snd}'`, tick);
        log("info", `[Audio] Playing '${snd}' (vol ${vol.toFixed(1)})`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "game.spawn_fx": {
        const fx = String(evalInput(node, "effectName") || "Sparkles");
        const pos = evalInput(node, "position") || { x: 0, y: 0, z: 0 };
        record(node, `Spawn FX '${fx}'`, tick);
        log("info", `[FX] Spawned '${fx}' at ${toStr(pos)}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "list.add": {
        const ln = String(evalInput(node, "listName") || "inventory");
        const item = String(evalInput(node, "item") ?? "");
        if (!lists[ln]) lists[ln] = [];
        lists[ln].push(item);
        record(node, `Added '${item}' to ${ln}`, tick);
        log("info", `[Inventory] ${ln}: [${lists[ln].join(", ")}]`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "list.remove": {
        const ln = String(evalInput(node, "listName") || "inventory");
        const item = String(evalInput(node, "item") ?? "");
        if (lists[ln]) {
          const i = lists[ln].indexOf(item);
          if (i >= 0) lists[ln].splice(i, 1);
        }
        record(node, `Removed '${item}' from ${ln}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "ui.set_text": {
        const lbl = String(evalInput(node, "labelId") || "Label");
        const txt = toStr(evalInput(node, "text"));
        record(node, `${lbl}.text = "${txt}"`, tick);
        log("info", `[UI] ${lbl}: "${txt}"`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "ui.popup": {
        const title = String(evalInput(node, "title") || "Notice");
        const msg = toStr(evalInput(node, "message"));
        record(node, `Popup '${title}'`, tick);
        log("info", `[Popup: ${title}] ${msg}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "data.save": {
        const k = String(evalInput(node, "key") || "data");
        const val = evalInput(node, "value");
        savedStore[k] = val;
        record(node, `Saved '${k}' = ${toStr(val)}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "net.fetch": {
        const url = String(evalInput(node, "url") || "");
        const rg = findGrapeByName(node, "response");
        const sim = `{"ok":true,"url":"${url}"}`;
        if (rg) runtimeOutputs.set(`${node.id}:${rg.id}`, sim);
        record(node, `Fetch ${url}`, tick);
        log("info", `[Web] Simulated fetch from ${url}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "var.set": {
        const name = String(evalInput(node, "varName") ?? "");
        const val = evalInput(node, "value");
        if (name) variables[name] = val;
        record(node, `${name} = ${toStr(val)}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "var.change": {
        const name = String(evalInput(node, "varName") ?? "");
        const amt = toNum(evalInput(node, "amount"));
        if (name) variables[name] = toNum(variables[name] ?? 0) + amt;
        record(node, `${name} += ${amt} -> ${toStr(variables[name])}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "control.branch": {
        const cond = Boolean(evalInput(node, "condition"));
        record(node, `condition → ${cond ? "then" : "else"}`, tick);
        execFlowFrom(node, cond ? "then" : "else", tick);
        break;
      }
      case "control.loop": {
        const start = Math.trunc(toNum(evalInput(node, "start")));
        const end = Math.trunc(toNum(evalInput(node, "end")));
        const stepRaw = Math.trunc(toNum(evalInput(node, "step")));
        const step = stepRaw === 0 ? 1 : stepRaw;
        const idxGrape = findGrapeByName(node, "index");
        record(node, `for (${start}..${end}, step ${step})`, tick);
        let iter = 0;
        if (step > 0) {
          for (let i = start; i < end && iter < 100 && stepCounter < maxSteps; i += step, iter++) {
            if (idxGrape) runtimeOutputs.set(`${node.id}:${idxGrape.id}`, i);
            execFlowFrom(node, "body", tick);
          }
        } else {
          for (let i = start; i > end && iter < 100 && stepCounter < maxSteps; i += step, iter++) {
            if (idxGrape) runtimeOutputs.set(`${node.id}:${idxGrape.id}`, i);
            execFlowFrom(node, "body", tick);
          }
        }
        execFlowFrom(node, "completed", tick);
        break;
      }
      case "control.sequence":
        record(node, "Sequence", tick);
        execFlowFrom(node, "then_1", tick);
        execFlowFrom(node, "then_2", tick);
        break;
      case "control.wait": {
        const secs = toNum(evalInput(node, "seconds"));
        record(node, `Wait ${secs}s (simulated)`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "unity.set_position": {
        const pos = evalInput(node, "position") || { x: 0, y: 0, z: 0 };
        transform.pos = { x: toNum(pos.x), y: toNum(pos.y), z: toNum(pos.z) };
        record(node, `Set pos ${toStr(transform.pos)}`, tick);
        log("info", `[Transform] Position set to ${toStr(transform.pos)}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "unity.transform_move": {
        const dir = evalInput(node, "direction") || { x: 0, y: 0, z: 0 };
        const speed = toNum(evalInput(node, "speed"));
        const dt = toNum(evalInput(node, "delta"));
        const dx = toNum(dir.x) * speed * dt;
        const dy = toNum(dir.y) * speed * dt;
        const dz = toNum(dir.z) * speed * dt;
        transform.pos.x += dx;
        transform.pos.y += dy;
        transform.pos.z += dz;
        record(node, `Move Δ=(${dx.toFixed(3)}, ${dy.toFixed(3)}, ${dz.toFixed(3)})`, tick);
        log(
          "info",
          `[Transform] Moved by (${dx.toFixed(3)}, ${dy.toFixed(3)}, ${dz.toFixed(3)}) → pos ${toStr(transform.pos)}`,
          tick
        );
        execFlowFrom(node, "out", tick);
        break;
      }
      case "unity.transform_rotate": {
        const axis = evalInput(node, "axis") || { x: 0, y: 0, z: 0 };
        const dt = toNum(evalInput(node, "delta"));
        const rx = toNum(axis.x) * dt;
        const ry = toNum(axis.y) * dt;
        const rz = toNum(axis.z) * dt;
        transform.rot.x += rx;
        transform.rot.y += ry;
        transform.rot.z += rz;
        record(node, `Rotate Δ=(${rx.toFixed(2)}, ${ry.toFixed(2)}, ${rz.toFixed(2)})`, tick);
        log("info", `[Transform] Rotated → euler ${toStr(transform.rot)}`, tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      case "io.log": {
        const msg = evalInput(node, "message");
        const level = String(evalInput(node, "level") || "info");
        record(node, `log(${level}): ${toStr(msg)}`, tick);
        log(level === "warn" || level === "error" ? level : "info", toStr(msg), tick);
        execFlowFrom(node, "out", tick);
        break;
      }
      default: {
        const label = evalInput(node, "label");
        record(node, label ? `Custom(${label})` : "Custom Bunch", tick);
        execFlowFrom(node, "out", tick);
        break;
      }
    }
  }

  const startNodes = (graph.nodes || []).filter((n) => n.type === "event.start");
  const entryExtras = (graph.nodes || []).filter((n) =>
    ["event.key", "game.on_touch", "ui.on_click", "control.every"].includes(n.type)
  );
  const updateNodes = (graph.nodes || []).filter((n) => n.type === "event.update");

  if (!startNodes.length && !updateNodes.length && !entryExtras.length) {
    errors.push("No entry event found (add a 'When Game Starts', 'When Key Pressed', 'When Button Clicked', or 'Every Frame' bunch to run).");
  } else {
    for (const s of startNodes) execNode(s, 0);
    for (const k of entryExtras) execNode(k, 0);
    for (let t = 1; t <= ticks && updateNodes.length > 0; t++) {
      for (const u of updateNodes) execNode(u, t);
    }
  }

  return {
    logs,
    trace,
    visitedNodes: [...visitedNodes],
    visitedVines: [...visitedVines],
    vineValues,
    variables,
    errors,
  };
}
