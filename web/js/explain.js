/**
 * Translates a GrapeVine graph into plain, beginner-friendly English sentences
 * so anyone can read what their program does before exporting to real code.
 */

import { findNode, findGrape, findGrapeByName, formatValuePreview } from "./types.js";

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

function describeValue(graph, node, grapeName, depth = 0) {
  if (depth > 8) return "...";
  const g = findGrapeByName(node, grapeName);
  if (!g) return "?";
  const v = incomingVine(graph, node.id, g.id);
  if (v) {
    const srcNode = findNode(graph, v.from.nodeId);
    const srcGrape = findGrape(srcNode, v.from.grapeId);
    if (srcNode && srcGrape) {
      return describeOutput(graph, srcNode, srcGrape, depth + 1);
    }
  }
  return formatValuePreview(g);
}

function describeOutput(graph, node, grape, depth = 0) {
  switch (node.type) {
    case "value.number":
    case "value.string":
    case "value.bool":
    case "value.vec3":
      return formatValuePreview(grape);
    case "var.get": {
      const vn = findGrapeByName(node, "varName")?.value || "variable";
      return `the value of '${vn}'`;
    }
    case "math.binary": {
      const op = findGrapeByName(node, "op")?.value || "+";
      return `(${describeValue(graph, node, "a", depth)} ${op} ${describeValue(graph, node, "b", depth)})`;
    }
    case "math.random":
      return `a random number from ${describeValue(graph, node, "min", depth)} to ${describeValue(graph, node, "max", depth)}`;
    case "math.clamp":
      return `${describeValue(graph, node, "value", depth)} kept between ${describeValue(graph, node, "min", depth)} and ${describeValue(graph, node, "max", depth)}`;
    case "math.round":
      return `rounded ${describeValue(graph, node, "value", depth)}`;
    case "logic.compare": {
      const op = findGrapeByName(node, "op")?.value || "==";
      const words = { "==": "equals", "!=": "does not equal", "<": "is less than", "<=": "is at most", ">": "is greater than", ">=": "is at least" }[op] || op;
      return `${describeValue(graph, node, "a", depth)} ${words} ${describeValue(graph, node, "b", depth)}`;
    }
    case "logic.gate": {
      const op = findGrapeByName(node, "op")?.value || "AND";
      if (op === "NOT") return `NOT (${describeValue(graph, node, "a", depth)})`;
      return `(${describeValue(graph, node, "a", depth)} ${op} ${describeValue(graph, node, "b", depth)})`;
    }
    case "string.format": {
      const tpl = findGrapeByName(node, "template")?.value || "";
      return `"${tpl}" (with ${describeValue(graph, node, "a", depth)})`;
    }
    case "string.concat":
      return `${describeValue(graph, node, "a", depth)} + ${describeValue(graph, node, "b", depth)}`;
    case "list.has":
      return `inventory '${findGrapeByName(node, "listName")?.value || "inventory"}' has ${describeValue(graph, node, "item", depth)}`;
    case "event.update":
      return "frame time";
    case "control.loop":
      return "current loop #";
    default:
      return `${node.title}.${grape.label || grape.name}`;
  }
}

export function explainGraphPlainEnglish(graph) {
  const nodes = graph.nodes || [];
  if (!nodes.length) {
    return ["Your workspace is empty. Add an Event block (like 'When Game Starts' or 'When Key Pressed') to begin!"];
  }

  const entryTypes = [
    "event.start",
    "event.key",
    "event.update",
    "game.on_touch",
    "ui.on_click",
    "control.every",
  ];
  const entries = nodes.filter((n) => entryTypes.includes(n.type));
  if (!entries.length) {
    return ["No starting block yet — add an Event block (like 'When Game Starts' or 'When Key Pressed') so GrapeVine knows when to run your blocks."];
  }

  const lines = [];

  function walkFlow(node, flowName, indent, visited) {
    const g = findGrapeByName(node, flowName);
    if (!g) return;
    for (const v of outgoingFlows(graph, node.id, g.id)) {
      const nxt = findNode(graph, v.to.nodeId);
      if (nxt) explainNode(nxt, indent, visited);
    }
  }

  function explainNode(node, indent, visited) {
    if (visited.has(node.id)) {
      lines.push(`${indent}• (Repeats back to ${node.title})`);
      return;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(node.id);

    switch (node.type) {
      case "event.start":
        lines.push(`${indent}▶ When the game or program starts:`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "event.update":
        lines.push(`${indent}▶ Every frame (60 times per second):`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "event.key":
        lines.push(`${indent}▶ When you press the '${findGrapeByName(node, "key")?.value || "Space"}' key:`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "game.on_touch":
        lines.push(`${indent}▶ When touching '${findGrapeByName(node, "tag")?.value || "Coin"}':`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "ui.on_click":
        lines.push(`${indent}▶ When button '${findGrapeByName(node, "buttonId")?.value || "PlayButton"}' is clicked:`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "control.every":
        lines.push(`${indent}▶ Every ${findGrapeByName(node, "interval")?.value || 2} seconds:`);
        walkFlow(node, "next", indent + "   ", nextVisited);
        break;
      case "var.set":
        lines.push(`${indent}• Set '${findGrapeByName(node, "varName")?.value || "variable"}' to ${describeValue(graph, node, "value")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "var.change":
        lines.push(`${indent}• Add ${describeValue(graph, node, "amount")} to '${findGrapeByName(node, "varName")?.value || "score"}'`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "control.branch":
        lines.push(`${indent}• Check if ${describeValue(graph, node, "condition")}:`);
        lines.push(`${indent}   ✓ If True:`);
        walkFlow(node, "then", indent + "      ", nextVisited);
        lines.push(`${indent}   ✗ If False:`);
        walkFlow(node, "else", indent + "      ", nextVisited);
        break;
      case "control.loop":
        lines.push(`${indent}• Repeat from ${describeValue(graph, node, "start")} up to ${describeValue(graph, node, "end")}:`);
        walkFlow(node, "body", indent + "   ", nextVisited);
        walkFlow(node, "completed", indent, nextVisited);
        break;
      case "control.wait":
        lines.push(`${indent}• Wait ${describeValue(graph, node, "seconds")} second(s)`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "unity.transform_move":
        lines.push(`${indent}• Move object at speed ${describeValue(graph, node, "speed")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "unity.transform_rotate":
        lines.push(`${indent}• Spin object by ${describeValue(graph, node, "axis")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "unity.set_position":
        lines.push(`${indent}• Teleport object to ${describeValue(graph, node, "position")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "game.damage":
        lines.push(`${indent}• Take ${describeValue(graph, node, "amount")} damage from '${findGrapeByName(node, "varName")?.value || "health"}'`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "game.heal":
        lines.push(`${indent}• Heal '${findGrapeByName(node, "varName")?.value || "health"}' by ${describeValue(graph, node, "amount")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "game.play_sound":
        lines.push(`${indent}• Play sound '${findGrapeByName(node, "soundName")?.value || "sound"}'`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "list.add":
        lines.push(`${indent}• Put ${describeValue(graph, node, "item")} into '${findGrapeByName(node, "listName")?.value || "inventory"}'`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      case "io.log":
        lines.push(`${indent}• Print ${describeValue(graph, node, "message")}`);
        walkFlow(node, "out", indent, nextVisited);
        break;
      default:
        lines.push(`${indent}• Run ${node.title}`);
        walkFlow(node, "out", indent, nextVisited);
    }
  }

  for (const e of entries) {
    explainNode(e, "", new Set());
    lines.push("");
  }
  return lines;
}
