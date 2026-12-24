/**
 * Core GrapeVine types, visual metadata, compatibility rules, and helpers.
 */

export const FORMAT_ID = "grapevine/1.0";

export const GRAPE_KINDS = ["flow", "data", "property", "action"];

export const GRAPE_DIRECTIONS = ["in", "out", "local"];

export const GRAPE_DATA_TYPES = [
  "flow",
  "any",
  "number",
  "int",
  "float",
  "string",
  "bool",
  "vec3",
];

export const VALUE_DATA_TYPES = [
  "any",
  "number",
  "int",
  "float",
  "string",
  "bool",
  "vec3",
];

export const TYPE_COLORS = {
  flow: "#f5e6c8",
  any: "#c084fc",
  number: "#4ade80",
  int: "#22c55e",
  float: "#86efac",
  string: "#fbbf24",
  bool: "#fb7185",
  vec3: "#38bdf8",
};

export const KIND_BADGES = {
  flow: "FLOW",
  data: "DATA",
  property: "PROP",
  action: "ACT",
};

export const TARGET_LANGUAGES = [
  { id: "csharp", label: "Unity (C#)", ext: ".cs", syntax: "csharp" },
  { id: "gdscript", label: "Godot 4 (GDScript)", ext: ".gd", syntax: "gd" },
  { id: "unreal_cpp", label: "Unreal Engine (C++)", ext: ".cpp", syntax: "cpp" },
  { id: "vscode_ext", label: "VS Code Extension (TS)", ext: ".ts", syntax: "ts" },
  { id: "roblox_luau", label: "Roblox (Luau)", ext: ".luau", syntax: "lua" },
  { id: "love2d", label: "LÖVE 2D (Lua)", ext: ".lua", syntax: "lua" },
  { id: "c", label: "C (C99)", ext: ".c", syntax: "c" },
  { id: "python", label: "Python 3", ext: ".py", syntax: "python" },
  { id: "typescript", label: "TypeScript", ext: ".ts", syntax: "ts" },
  { id: "javascript", label: "JavaScript (ES)", ext: ".js", syntax: "js" },
];

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now()
    .toString(36)
    .slice(-3)}`;
}

export function defaultValueForType(dataType) {
  switch (dataType) {
    case "number":
    case "int":
    case "float":
      return 0;
    case "string":
      return "";
    case "bool":
      return false;
    case "vec3":
      return { x: 0, y: 0, z: 0 };
    default:
      return null;
  }
}

export function getGrapeColor(grape) {
  if (grape?.properties?.color) return grape.properties.color;
  if (grape?.kind === "flow") return TYPE_COLORS.flow;
  return TYPE_COLORS[grape?.dataType] || TYPE_COLORS.any;
}

export function isNumericType(t) {
  return t === "number" || t === "int" || t === "float";
}

export function isPortVisible(grape) {
  if (!grape) return false;
  if (grape.kind === "flow" || grape.kind === "data" || grape.kind === "action") {
    return grape.direction === "in" || grape.direction === "out";
  }
  // Property grapes show ports only when explicitly exposed and directed
  if (grape.kind === "property") {
    return Boolean(grape.properties?.exposed) && (grape.direction === "in" || grape.direction === "out");
  }
  return false;
}

export function canConnectGrapes(fromGrape, toGrape) {
  if (!fromGrape || !toGrape) {
    return { ok: false, reason: "Missing connection point." };
  }
  if (fromGrape.direction !== "out" || toGrape.direction !== "in") {
    return { ok: false, reason: "Connect a right-side output to a left-side input." };
  }
  const fromFlow = fromGrape.kind === "flow" || fromGrape.dataType === "flow";
  const toFlow = toGrape.kind === "flow" || toGrape.dataType === "flow";
  if (fromFlow !== toFlow) {
    return { ok: false, reason: "Connect diamonds (flow) to diamonds, and circles (data) to circles." };
  }
  if (fromFlow) {
    return { ok: true, kind: "flow" };
  }
  const a = fromGrape.dataType;
  const b = toGrape.dataType;
  if (a === "any" || b === "any" || a === b) {
    return { ok: true, kind: "data" };
  }
  if (isNumericType(a) && isNumericType(b)) {
    return { ok: true, kind: "data" };
  }
  if (b === "string") {
    // Allow auto-conversion into string inputs
    return { ok: true, kind: "data" };
  }
  return { ok: false, reason: `Can't plug ${a} into ${b} — try a matching color or an 'any' port.` };
}

export function sanitizeIdentifier(name, fallback = "item") {
  const cleaned = String(name || "")
    .trim()
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function toPascalCase(name, fallback = "GrapeVineProgram") {
  const words = String(name || "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return fallback;
  const joined = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
  return /^[0-9]/.test(joined) ? `GV${joined}` : joined;
}

export function cloneGraph(graph) {
  return JSON.parse(JSON.stringify(graph));
}

export function findNode(graph, nodeId) {
  return graph.nodes.find((n) => n.id === nodeId) || null;
}

export function findGrape(node, grapeId) {
  if (!node) return null;
  return node.grapes.find((g) => g.id === grapeId) || null;
}

export function findGrapeByName(node, name) {
  if (!node) return null;
  return node.grapes.find((g) => g.name === name) || null;
}

export function formatValuePreview(grape) {
  const v = grape?.value;
  if (v === undefined || v === null) return "null";
  if (grape.dataType === "vec3" && typeof v === "object") {
    const x = Number(v.x ?? 0).toFixed(1).replace(/\.0$/, "");
    const y = Number(v.y ?? 0).toFixed(1).replace(/\.0$/, "");
    const z = Number(v.z ?? 0).toFixed(1).replace(/\.0$/, "");
    return `(${x}, ${y}, ${z})`;
  }
  if (grape.dataType === "string") {
    const s = String(v);
    return s.length > 18 ? `"${s.slice(0, 15)}..."` : `"${s}"`;
  }
  return String(v);
}

export function createEmptyGraph(name = "Untitled Vineyard") {
  return {
    format: FORMAT_ID,
    name,
    description: "",
    target: "csharp",
    metadata: {
      author: "",
      version: "0.1.0",
      tags: [],
      namespace: "GrapeVine.Generated",
      className: toPascalCase(name),
      baseClass: "MonoBehaviour",
    },
    variables: [],
    nodes: [],
    vines: [],
  };
}
