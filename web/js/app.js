/**
 * GrapeVine Studio — Interactive Node & Grape Editor
 */

import {
  uid,
  GRAPE_KINDS,
  GRAPE_DIRECTIONS,
  GRAPE_DATA_TYPES,
  VALUE_DATA_TYPES,
  TYPE_COLORS,
  KIND_BADGES,
  TARGET_LANGUAGES,
  getGrapeColor,
  isPortVisible,
  canConnectGrapes,
  defaultValueForType,
  cloneGraph,
  findNode,
  findGrape,
  formatValuePreview,
  createEmptyGraph,
  toPascalCase,
} from "./types.js";
import {
  CATEGORY_ORDER,
  CATEGORY_ACCENTS,
  getAllTemplates,
  findTemplate,
  instantiateBunch,
  registerNodePack,
} from "./nodes.js";
import { runGraph } from "./interpreter.js";
import { transpileGraph, getTranspilerMeta, exportProjectFiles } from "./transpilers.js";
import { explainGraphPlainEnglish } from "./explain.js";
import { EXAMPLES } from "./examples.js";
import { BEGINNER_DOCS_HTML, ADVANCED_DOCS_HTML, TUTORIALS } from "./docs.js";

const state = {
  graph: cloneGraph(EXAMPLES.coin_collector),
  selectedNodeId: "c2",
  selectedGrapeId: "cg2a",
  view: { x: 240, y: 30, zoom: 0.92 },
  target: "csharp",
  simpleMode: true,
  tutorial: null, // { idx: 0, step: 0 }
  history: [],
  future: [],
  lastRun: null,
  drawerTab: "english",
  drawerCollapsed: false,
  connecting: null, // { nodeId, grapeId, portEl, kind, color, x1, y1, x2, y2 }
  draggingNode: null,
  panning: null,
  desktopApi: false,
};

// DOM references
const $ = (id) => document.getElementById(id);
const viewport = $("canvas-viewport");
const stage = $("canvas-stage");
const nodesLayer = $("nodes-layer");
const vinesLayer = $("vines-layer");
const contextMenu = $("context-menu");
const toastEl = $("toast");

let toastTimer = null;
function showToast(msg, kind = "") {
  toastEl.textContent = msg;
  toastEl.className = `toast ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2600);
}

function pushHistory() {
  state.history.push(cloneGraph(state.graph));
  if (state.history.length > 60) state.history.shift();
  state.future = [];
}

function undo() {
  if (!state.history.length) return;
  state.future.push(cloneGraph(state.graph));
  state.graph = state.history.pop();
  state.selectedNodeId = null;
  state.selectedGrapeId = null;
  state.lastRun = null;
  renderAll();
  showToast("Undone");
}

function redo() {
  if (!state.future.length) return;
  state.history.push(cloneGraph(state.graph));
  state.graph = state.future.pop();
  state.lastRun = null;
  renderAll();
  showToast("Redone");
}

function hasIncomingVine(nodeId, grapeId) {
  return state.graph.vines.some(
    (v) => v.to.nodeId === nodeId && v.to.grapeId === grapeId
  );
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightCode(code, lang) {
  const esc = escapeHtml(code);
  const kwByLang = {
    csharp: /\b(using|namespace|public|private|protected|class|void|int|float|string|bool|new|if|else|for|return|true|false|null)\b/g,
    cpp: /\b(include|pragma|public|private|protected|class|void|int|float|bool|auto|const|if|else|for|return|true|false|nullptr|UCLASS|UPROPERTY|UFUNCTION|GENERATED_BODY)\b/g,
    c: /\b(typedef|struct|static|void|int|float|double|const|char|if|else|for|return)\b/g,
    python: /\b(from|import|class|def|return|if|else|for|in|range|True|False|None|and|or|not|pass|self)\b/g,
    typescript: /\b(export|import|from|as|function|class|public|private|protected|void|number|string|boolean|unknown|let|const|if|else|for|return|true|false|null|this)\b/g,
    javascript: /\b(export|import|from|class|constructor|let|const|if|else|for|return|true|false|null|this)\b/g,
    gdscript: /\b(extends|var|func|void|int|float|String|bool|Variant|if|else|for|in|range|pass|true|false|and|or|not|await)\b/g,
    lua: /\b(local|function|end|if|then|else|elseif|for|do|in|return|true|false|nil|and|or|not)\b/g,
  };
  const kwRe = kwByLang[lang] || kwByLang.csharp;
  const commentRe =
    lang === "python" || lang === "gdscript" || lang === "gd"
      ? /(#[^\n]*)/g
      : lang === "lua"
      ? /(--[^\n]*)/g
      : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g;

  // Tokenize strings/comments first to avoid breaking highlighting
  const tokens = [];
  const mask = (re, cls) => (str) =>
    str.replace(re, (m) => {
      const idx = tokens.push(`<span class="${cls}">${m}</span>`) - 1;
      return `\x00TOK${idx}\x00`;
    });

  let out = esc;
  out = mask(commentRe, "tok-cmt")(out);
  out = mask(/(&quot;(?:\\.|[^&]|&(?!quot;))*&quot;|`[^`]*`)/g, "tok-str")(out);
  out = out.replace(/(\[[A-Za-z_][A-Za-z0-9_]*(\([^\]]*\))?\]|@export(?:_range\([^)]*\))?)/g, '<span class="tok-attr">$1</span>');
  out = out.replace(kwRe, '<span class="tok-kw">$1</span>');
  out = out.replace(/\b(\d+(?:\.\d+)?f?)\b/g, '<span class="tok-num">$1</span>');
  out = out.replace(/\x00TOK(\d+)\x00/g, (_, i) => tokens[Number(i)]);
  return out;
}

/* ---------- View Transform ---------- */
function applyView() {
  stage.style.transform = `translate(${state.view.x}px, ${state.view.y}px) scale(${state.view.zoom})`;
  $("hud-zoom").textContent = `${Math.round(state.view.zoom * 100)}%`;
}

function clientToWorld(cx, cy) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (cx - rect.left - state.view.x) / state.view.zoom,
    y: (cy - rect.top - state.view.y) / state.view.zoom,
  };
}

function fitView() {
  if (!state.graph.nodes.length) {
    state.view = { x: 120, y: 100, zoom: 1 };
    applyView();
    return;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of state.graph.nodes) {
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + 250);
    maxY = Math.max(maxY, n.position.y + 150);
  }
  const rect = viewport.getBoundingClientRect();
  const pad = 60;
  const w = Math.max(200, maxX - minX);
  const h = Math.max(150, maxY - minY);
  const zoom = Math.min(1.15, Math.max(0.35, Math.min((rect.width - pad * 2) / w, (rect.height - pad * 2) / h)));
  state.view.zoom = zoom;
  state.view.x = (rect.width - w * zoom) / 2 - minX * zoom;
  state.view.y = (rect.height - h * zoom) / 2 - minY * zoom;
  applyView();
}

/* ---------- Rendering ---------- */
function renderTargets() {
  const sel = $("target-select");
  sel.innerHTML = TARGET_LANGUAGES.map(
    (t) => `<option value="${t.id}">${escapeHtml(t.label)}</option>`
  ).join("");
  sel.value = state.target;
}

function renderPalette() {
  const query = $("palette-search").value.trim().toLowerCase();
  const templates = getAllTemplates().filter((t) => {
    if (!query) return true;
    return (
      t.title.toLowerCase().includes(query) ||
      t.description.toLowerCase().includes(query) ||
      t.category.toLowerCase().includes(query) ||
      t.grapes.some((g) => g.name.toLowerCase().includes(query))
    );
  });

  const grouped = new Map();
  for (const tpl of templates) {
    if (!grouped.has(tpl.category)) grouped.set(tpl.category, []);
    grouped.get(tpl.category).push(tpl);
  }

  const orderedCats = [
    ...CATEGORY_ORDER.filter((c) => grouped.has(c)),
    ...[...grouped.keys()].filter((c) => !CATEGORY_ORDER.includes(c)),
  ];

  const list = $("palette-list");
  list.innerHTML = orderedCats
    .map((cat) => {
      const color = CATEGORY_ACCENTS[cat] || "#c084fc";
      const items = grouped
        .get(cat)
        .map(
          (t) => `
          <div class="palette-item" data-type="${escapeHtml(t.type)}" draggable="true" title="${escapeHtml(t.description)}">
            <div class="palette-item-top">
              <span>${escapeHtml(t.title)}</span>
              <span class="palette-item-count">${t.grapes.length}g</span>
            </div>
            <div class="palette-item-desc">${escapeHtml(t.description)}</div>
          </div>`
        )
        .join("");
      return `
        <div class="palette-cat">
          <div class="palette-cat-title">
            <span class="palette-cat-dot" style="background:${color}"></span>
            ${escapeHtml(cat)}
          </div>
          ${items}
        </div>`;
    })
    .join("");

  list.querySelectorAll(".palette-item").forEach((el) => {
    el.addEventListener("click", () => {
      const rect = viewport.getBoundingClientRect();
      const center = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const jitter = (Math.random() - 0.5) * 60;
      addBunch(el.dataset.type, { x: center.x - 110 + jitter, y: center.y - 60 + jitter });
    });
    el.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/gv-template", el.dataset.type);
    });
  });
}

function renderLegend() {
  const legend = $("type-legend");
  legend.innerHTML = Object.entries(TYPE_COLORS)
    .map(
      ([type, color]) =>
        `<div class="legend-row"><span class="legend-orb" style="background:${color}; color:${color}"></span><span>${type}</span></div>`
    )
    .join("");
}

function renderVariables() {
  const list = $("variables-list");
  if (!state.graph.variables.length) {
    list.innerHTML = `<div class="empty-state" style="padding:20px 8px">No graph variables yet.<br/>Click <strong>+ Add</strong> to create one.</div>`;
    return;
  }
  list.innerHTML = state.graph.variables
    .map(
      (v, idx) => `
      <div class="var-card" data-idx="${idx}">
        <div class="var-card-row">
          <input class="var-name" type="text" value="${escapeHtml(v.name)}" placeholder="name" />
          <button class="mini-btn danger var-del" title="Delete variable">×</button>
        </div>
        <div class="var-card-row">
          <select class="var-type">
            ${VALUE_DATA_TYPES.map((t) => `<option value="${t}" ${t === v.dataType ? "selected" : ""}>${t}</option>`).join("")}
          </select>
          <input class="var-val" type="text" value="${escapeHtml(
            v.dataType === "vec3" && v.defaultValue
              ? `${v.defaultValue.x},${v.defaultValue.y},${v.defaultValue.z}`
              : String(v.defaultValue ?? "")
          )}" placeholder="default" />
        </div>
        <label class="checkbox-row">
          <span>Exposed / Serialize</span>
          <input class="var-exp" type="checkbox" ${v.exposed ? "checked" : ""} />
        </label>
      </div>`
    )
    .join("");

  list.querySelectorAll(".var-card").forEach((card) => {
    const idx = Number(card.dataset.idx);
    const v = state.graph.variables[idx];
    card.querySelector(".var-name").addEventListener("change", (e) => {
      pushHistory();
      v.name = e.target.value.trim() || `var${idx}`;
      renderCodeAndIR();
    });
    card.querySelector(".var-type").addEventListener("change", (e) => {
      pushHistory();
      v.dataType = e.target.value;
      v.defaultValue = defaultValueForType(v.dataType);
      renderVariables();
      renderCodeAndIR();
    });
    card.querySelector(".var-val").addEventListener("change", (e) => {
      pushHistory();
      v.defaultValue = parseTypedValue(v.dataType, e.target.value);
      renderCodeAndIR();
    });
    card.querySelector(".var-exp").addEventListener("change", (e) => {
      pushHistory();
      v.exposed = e.target.checked;
      renderCodeAndIR();
    });
    card.querySelector(".var-del").addEventListener("click", () => {
      pushHistory();
      state.graph.variables.splice(idx, 1);
      renderVariables();
      renderCodeAndIR();
    });
  });
}

function parseTypedValue(dataType, raw) {
  if (dataType === "int") return Math.trunc(Number(raw) || 0);
  if (dataType === "float" || dataType === "number") return Number(raw) || 0;
  if (dataType === "bool") return raw === true || raw === "true" || raw === "1";
  if (dataType === "vec3") {
    const parts = String(raw).split(",").map((p) => Number(p.trim()) || 0);
    return { x: parts[0] ?? 0, y: parts[1] ?? 0, z: parts[2] ?? 0 };
  }
  return String(raw ?? "");
}

function renderMetadataFields() {
  const m = state.graph.metadata || {};
  $("graph-name").value = state.graph.name || "Untitled Vineyard";
  $("meta-desc").value = state.graph.description || "";
  $("meta-class").value = m.className || toPascalCase(state.graph.name);
  $("meta-namespace").value = m.namespace || "GrapeVine.Generated";
  $("meta-base").value = m.baseClass || "MonoBehaviour";
}

function renderNodes() {
  const visitedSet = new Set(state.lastRun?.visitedNodes || []);
  const stepMap = new Map();
  for (const t of state.lastRun?.trace || []) {
    if (!stepMap.has(t.nodeId)) stepMap.set(t.nodeId, t.step);
  }

  nodesLayer.innerHTML = "";
  for (const node of state.graph.nodes) {
    const accent = CATEGORY_ACCENTS[node.category] || "#c084fc";
    const card = document.createElement("div");
    card.className = "bunch-node";
    if (node.id === state.selectedNodeId) card.classList.add("selected");
    if (visitedSet.has(node.id)) card.classList.add("visited");
    card.dataset.nodeId = node.id;
    card.style.left = `${node.position.x}px`;
    card.style.top = `${node.position.y}px`;
    card.style.setProperty("--bunch-accent", accent);
    card.style.setProperty("--bunch-accent-bg", `${accent}2b`);

    if (stepMap.has(node.id)) {
      const badge = document.createElement("div");
      badge.className = "bunch-step-badge";
      badge.textContent = `#${stepMap.get(node.id)}`;
      card.appendChild(badge);
    }

    const header = document.createElement("div");
    header.className = "bunch-header";
    header.innerHTML = `
      <div class="bunch-title-wrap">
        <span class="bunch-cluster-dot"></span>
        <span class="bunch-title">${escapeHtml(node.title)}</span>
      </div>
      <span class="bunch-cat">${escapeHtml(node.category)}</span>
    `;
    header.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      selectNode(node.id, null);
      state.draggingNode = {
        nodeId: node.id,
        startX: e.clientX,
        startY: e.clientY,
        origX: node.position.x,
        origY: node.position.y,
        moved: false,
      };
      pushHistory();
      window.addEventListener("pointermove", onNodeDrag);
      window.addEventListener("pointerup", onNodeDragEnd);
    });
    header.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      selectNode(node.id, null);
      openContextMenu(e.clientX, e.clientY, "node", node.id);
    });
    card.appendChild(header);

    const grapesWrap = document.createElement("div");
    grapesWrap.className = "bunch-grapes";

    for (const grape of node.grapes) {
      const row = document.createElement("div");
      row.className = `grape-row dir-${grape.direction}`;
      if (node.id === state.selectedNodeId && grape.id === state.selectedGrapeId) {
        row.classList.add("selected-grape");
      }
      row.dataset.grapeId = grape.id;
      const color = getGrapeColor(grape);
      const connected = grape.direction === "in" && hasIncomingVine(node.id, grape.id);

      const main = document.createElement("div");
      main.className = "grape-main";

      const displayLabel = grape.label || grape.properties?.label || grape.name;
      const nameSpan = `<span class="grape-name" title="${escapeHtml(grape.properties?.description || `${grape.name} (${grape.dataType})`)}">${escapeHtml(displayLabel)}</span>`;

      if (grape.direction === "out") {
        const valPreview =
          grape.kind === "property" && grape.value !== undefined
            ? `<span class="grape-inline-val">${escapeHtml(formatValuePreview(grape))}</span>`
            : "";
        main.innerHTML = `${valPreview}${nameSpan}`;
      } else {
        main.innerHTML = `${nameSpan}`;
      }

      row.appendChild(main);

      // Inline value widget for unconnected input/local property grapes
      if (
        (grape.direction === "local" || (grape.direction === "in" && !connected)) &&
        grape.kind !== "flow" &&
        grape.dataType !== "flow"
      ) {
        const ctrl = buildInlineControl(node, grape);
        if (ctrl) row.appendChild(ctrl);
      }

      // Port orb
      if (isPortVisible(grape)) {
        const port = document.createElement("div");
        port.className = `grape-port ${grape.direction} ${grape.kind === "flow" ? "flow" : ""}`;
        port.style.setProperty("--port-color", color);
        port.dataset.nodeId = node.id;
        port.dataset.grapeId = grape.id;
        port.dataset.direction = grape.direction;
        port.title = `${grape.name} (${grape.dataType}) — drag to wire`;
        port.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          startConnect(node, grape, e);
        });
        row.appendChild(port);
      }

      row.addEventListener("click", (e) => {
        if (e.target.closest(".grape-inline-control") || e.target.closest(".grape-port")) return;
        e.stopPropagation();
        selectNode(node.id, grape.id);
      });

      grapesWrap.appendChild(row);
    }

    card.appendChild(grapesWrap);
    card.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!e.target.closest(".grape-row")) selectNode(node.id, null);
    });
    nodesLayer.appendChild(card);
  }

  $("hud-stats").textContent = `${state.graph.nodes.length} bunches · ${state.graph.vines.length} vines`;
  $("empty-canvas-overlay")?.classList.toggle("hidden", state.graph.nodes.length > 0);
  renderVines();
}

function buildInlineControl(node, grape) {
  const props = grape.properties || {};
  if (props.readonly) {
    const span = document.createElement("span");
    span.className = "grape-inline-val";
    span.textContent = formatValuePreview(grape);
    return span;
  }
  if (Array.isArray(props.enum) && props.enum.length) {
    const sel = document.createElement("select");
    sel.className = "grape-inline-control";
    sel.innerHTML = props.enum
      .map((opt) => `<option value="${escapeHtml(opt)}" ${String(grape.value) === String(opt) ? "selected" : ""}>${escapeHtml(opt)}</option>`)
      .join("");
    sel.addEventListener("change", (e) => {
      pushHistory();
      grape.value = e.target.value;
      renderCodeAndIR();
      if (state.selectedGrapeId === grape.id) renderInspector();
    });
    return sel;
  }
  if (grape.dataType === "bool") {
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.className = "grape-inline-control";
    chk.checked = Boolean(grape.value);
    chk.addEventListener("change", (e) => {
      pushHistory();
      grape.value = e.target.checked;
      renderCodeAndIR();
      if (state.selectedGrapeId === grape.id) renderInspector();
    });
    return chk;
  }
  if (grape.dataType === "vec3") {
    const span = document.createElement("span");
    span.className = "grape-inline-val";
    span.textContent = formatValuePreview(grape);
    return span;
  }
  if (grape.dataType === "number" || grape.dataType === "int" || grape.dataType === "float") {
    const inp = document.createElement("input");
    inp.type = "number";
    inp.className = "grape-inline-control";
    inp.style.width = "64px";
    if (props.min !== undefined) inp.min = props.min;
    if (props.max !== undefined) inp.max = props.max;
    inp.step = props.step ?? (grape.dataType === "int" ? 1 : 0.1);
    inp.value = grape.value ?? 0;
    inp.addEventListener("change", (e) => {
      pushHistory();
      grape.value = parseTypedValue(grape.dataType, e.target.value);
      renderCodeAndIR();
      if (state.selectedGrapeId === grape.id) renderInspector();
    });
    return inp;
  }
  if (grape.dataType === "string" && grape.direction === "local") {
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "grape-inline-control";
    inp.style.width = "96px";
    inp.value = grape.value ?? "";
    inp.addEventListener("change", (e) => {
      pushHistory();
      grape.value = e.target.value;
      renderCodeAndIR();
      if (state.selectedGrapeId === grape.id) renderInspector();
    });
    return inp;
  }
  const span = document.createElement("span");
  span.className = "grape-inline-val";
  span.textContent = formatValuePreview(grape);
  return span;
}

function getPortCenter(nodeId, grapeId) {
  const port = nodesLayer.querySelector(
    `.grape-port[data-node-id="${CSS.escape(nodeId)}"][data-grape-id="${CSS.escape(grapeId)}"]`
  );
  if (!port) return null;
  const stageRect = stage.getBoundingClientRect();
  const rect = port.getBoundingClientRect();
  return {
    x: (rect.left + rect.width / 2 - stageRect.left) / state.view.zoom,
    y: (rect.top + rect.height / 2 - stageRect.top) / state.view.zoom,
  };
}

function vinePathD(x1, y1, x2, y2) {
  const dx = Math.max(48, Math.abs(x2 - x1) * 0.48);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function renderVines() {
  const visited = new Set(state.lastRun?.visitedVines || []);
  const vineValues = state.lastRun?.vineValues || {};
  const ns = "http://www.w3.org/2000/svg";
  vinesLayer.innerHTML = "";
  const valuesLayer = $("vine-values-layer");
  if (valuesLayer) valuesLayer.innerHTML = "";

  for (const vine of state.graph.vines) {
    const p1 = getPortCenter(vine.from.nodeId, vine.from.grapeId);
    const p2 = getPortCenter(vine.to.nodeId, vine.to.grapeId);
    if (!p1 || !p2) continue;

    const srcNode = findNode(state.graph, vine.from.nodeId);
    const srcGrape = findGrape(srcNode, vine.from.grapeId);
    const color = getGrapeColor(srcGrape);

    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", vinePathD(p1.x, p1.y, p2.x, p2.y));
    path.setAttribute("stroke", color);
    path.style.color = color;
    path.classList.add("vine-path", vine.kind);
    if (visited.has(vine.id)) path.classList.add("active-run");
    path.dataset.vineId = vine.id;

    const title = document.createElementNS(ns, "title");
    title.textContent = "Click or right-click to delete vine";
    path.appendChild(title);

    path.addEventListener("click", (e) => {
      e.stopPropagation();
      openContextMenu(e.clientX, e.clientY, "vine", vine.id);
    });
    path.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openContextMenu(e.clientX, e.clientY, "vine", vine.id);
    });

    vinesLayer.appendChild(path);

    if (valuesLayer && vine.id in vineValues) {
      const pill = document.createElement("div");
      pill.className = "vine-value-pill";
      pill.style.left = `${(p1.x + p2.x) / 2}px`;
      pill.style.top = `${(p1.y + p2.y) / 2}px`;
      pill.textContent = vineValues[vine.id];
      valuesLayer.appendChild(pill);
    }
  }

  if (state.connecting) {
    const c = state.connecting;
    const temp = document.createElementNS(ns, "path");
    const d =
      c.direction === "out"
        ? vinePathD(c.x1, c.y1, c.x2, c.y2)
        : vinePathD(c.x2, c.y2, c.x1, c.y1);
    temp.setAttribute("d", d);
    temp.setAttribute("stroke", c.color);
    temp.classList.add("vine-path", "temp");
    vinesLayer.appendChild(temp);
  }
}

/* ---------- Inspector ---------- */
function renderInspector() {
  const container = $("inspector-content");
  const pill = $("inspector-kind");
  const node = findNode(state.graph, state.selectedNodeId);
  if (!node) {
    pill.textContent = "Empty";
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🍇</div>
        <p>Select a <strong>Bunch</strong> or click any <strong>Grape</strong> inside a bunch to view and edit its properties.</p>
      </div>`;
    return;
  }

  const grape = state.selectedGrapeId ? findGrape(node, state.selectedGrapeId) : null;
  pill.textContent = grape ? "Grape" : "Bunch";
  const tplDesc = findTemplate(node.type)?.description;

  let html = `
    ${tplDesc ? `<div class="inspector-explain-box">${escapeHtml(tplDesc)}</div>` : ""}
    <div class="inspector-section">
      <div class="panel-label">Bunch (Node)</div>
      <label class="field-label">Title
        <input id="ins-node-title" type="text" value="${escapeHtml(node.title)}" />
      </label>
      <div class="field-row-2">
        <label class="field-label">Category
          <input id="ins-node-cat" type="text" value="${escapeHtml(node.category)}" />
        </label>
        <label class="field-label">Type ID
          <input type="text" value="${escapeHtml(node.type)}" disabled />
        </label>
      </div>
      <div class="btn-row">
        <button id="ins-dup-node" class="mini-btn">Duplicate</button>
        <button id="ins-del-node" class="mini-btn danger">Delete Bunch</button>
      </div>
    </div>

    <div class="inspector-section">
      <div class="panel-header-row" style="padding:0">
        <span class="panel-label">Grapes (${node.grapes.length})</span>
        <button id="ins-add-grape" class="mini-btn">+ Add Grape</button>
      </div>
      <div style="display:flex; flex-direction:column; gap:4px">
        ${node.grapes
          .map((g) => {
            const c = getGrapeColor(g);
            const lbl = g.label || g.properties?.label || g.name;
            return `
              <div class="grape-list-item ${g.id === state.selectedGrapeId ? "active" : ""}" data-gid="${g.id}">
                <span class="grape-list-orb" style="background:${c}"></span>
                <span class="grape-list-name">${escapeHtml(lbl)}</span>
                <span class="grape-list-meta">${g.direction}·${g.dataType}</span>
              </div>`;
          })
          .join("")}
      </div>
    </div>
  `;

  if (grape) {
    const props = grape.properties || {};
    const reserved = new Set([
      "color",
      "description",
      "min",
      "max",
      "step",
      "unit",
      "enum",
      "exposed",
      "readonly",
      "required",
    ]);
    const customKeys = Object.keys(props).filter((k) => !reserved.has(k));

    html += `
      <div class="inspector-section">
        <div class="panel-header-row" style="padding:0">
          <span class="panel-label">Grape Properties</span>
          <button id="ins-del-grape" class="mini-btn danger">Remove</button>
        </div>
        <div class="field-row-2">
          <label class="field-label">Display Label
            <input id="gp-label" type="text" value="${escapeHtml(grape.label || "")}" placeholder="${escapeHtml(grape.name)}" />
          </label>
          <label class="field-label ${state.simpleMode ? "hidden" : ""}">Code Name
            <input id="gp-name" type="text" value="${escapeHtml(grape.name)}" />
          </label>
        </div>
        <div class="field-row-3 ${state.simpleMode ? "hidden" : ""}">
          <label class="field-label">Kind
            <select id="gp-kind">${GRAPE_KINDS.map((k) => `<option ${k === grape.kind ? "selected" : ""}>${k}</option>`).join("")}</select>
          </label>
          <label class="field-label">Direction
            <select id="gp-dir">${GRAPE_DIRECTIONS.map((d) => `<option ${d === grape.direction ? "selected" : ""}>${d}</option>`).join("")}</select>
          </label>
          <label class="field-label">Type
            <select id="gp-type">${GRAPE_DATA_TYPES.map((t) => `<option ${t === grape.dataType ? "selected" : ""}>${t}</option>`).join("")}</select>
          </label>
        </div>

        ${renderDefaultValueEditor(grape)}

        <label class="field-label">Description / Tooltip
          <input id="gp-desc" type="text" value="${escapeHtml(props.description || "")}" placeholder="Shown as tooltip &amp; C# [Tooltip]" />
        </label>

        <div class="field-row-2 ${state.simpleMode ? "hidden" : ""}">
          <label class="field-label">Color Override
            <input id="gp-color" type="text" value="${escapeHtml(props.color || "")}" placeholder="auto (${getGrapeColor(grape)})" />
          </label>
          <label class="field-label">Unit
            <input id="gp-unit" type="text" value="${escapeHtml(props.unit || "")}" placeholder="e.g. m/s, deg" />
          </label>
        </div>

        <div class="field-row-3">
          <label class="field-label">Min
            <input id="gp-min" type="number" step="any" value="${props.min ?? ""}" placeholder="none" />
          </label>
          <label class="field-label">Max
            <input id="gp-max" type="number" step="any" value="${props.max ?? ""}" placeholder="none" />
          </label>
          <label class="field-label">Step
            <input id="gp-step" type="number" step="any" value="${props.step ?? ""}" placeholder="0.1" />
          </label>
        </div>

        <label class="field-label ${state.simpleMode ? "hidden" : ""}">Enum Options (comma-separated)
          <input id="gp-enum" type="text" value="${escapeHtml((props.enum || []).join(", "))}" placeholder="e.g. low, medium, high" />
        </label>

        <label class="checkbox-row ${state.simpleMode ? "hidden" : ""}">
          <span>Exposed (port &amp; Unity [SerializeField])</span>
          <input id="gp-exposed" type="checkbox" ${props.exposed ? "checked" : ""} />
        </label>
        <label class="checkbox-row ${state.simpleMode ? "hidden" : ""}">
          <span>Read-only</span>
          <input id="gp-readonly" type="checkbox" ${props.readonly ? "checked" : ""} />
        </label>
        <label class="checkbox-row ${state.simpleMode ? "hidden" : ""}">
          <span>Required</span>
          <input id="gp-required" type="checkbox" ${props.required ? "checked" : ""} />
        </label>
      </div>

      <div class="inspector-section ${state.simpleMode ? "hidden" : ""}">
        <div class="panel-header-row" style="padding:0">
          <span class="panel-label">Custom Properties</span>
          <button id="gp-add-prop" class="mini-btn">+ Property</button>
        </div>
        ${
          customKeys.length
            ? customKeys
                .map(
                  (k) => `
                  <div class="custom-prop-row" data-key="${escapeHtml(k)}">
                    <input class="cp-key" type="text" value="${escapeHtml(k)}" />
                    <input class="cp-val" type="text" value="${escapeHtml(String(props[k] ?? ""))}" />
                    <button class="mini-btn danger cp-del">×</button>
                  </div>`
                )
                .join("")
            : `<div style="font-size:11px; color:var(--text-dim)">Attach custom metadata (e.g. <code>tag</code>, <code>weight</code>, <code>shaderSlot</code>).</div>`
        }
      </div>
    `;
  }

  container.innerHTML = html;
  bindInspectorEvents(node, grape);
}

function renderDefaultValueEditor(grape) {
  if (grape.kind === "flow" || grape.dataType === "flow") return "";
  if (grape.dataType === "vec3") {
    const v = grape.value || { x: 0, y: 0, z: 0 };
    return `
      <div class="field-label">Default Value (Vector3)
        <div class="field-row-3">
          <input id="gp-vx" type="number" step="0.1" value="${v.x ?? 0}" />
          <input id="gp-vy" type="number" step="0.1" value="${v.y ?? 0}" />
          <input id="gp-vz" type="number" step="0.1" value="${v.z ?? 0}" />
        </div>
      </div>`;
  }
  if (grape.dataType === "bool") {
    return `
      <label class="checkbox-row">
        <span>Default Value</span>
        <input id="gp-val-bool" type="checkbox" ${grape.value ? "checked" : ""} />
      </label>`;
  }
  return `
    <label class="field-label">Default Value
      <input id="gp-val" type="${grape.dataType === "number" || grape.dataType === "int" || grape.dataType === "float" ? "number" : "text"}" step="any" value="${escapeHtml(grape.value ?? "")}" />
    </label>`;
}

function bindInspectorEvents(node, grape) {
  $("ins-node-title").addEventListener("change", (e) => {
    pushHistory();
    node.title = e.target.value || "Bunch";
    renderNodes();
    renderCodeAndIR();
  });
  $("ins-node-cat").addEventListener("change", (e) => {
    pushHistory();
    node.category = e.target.value || "Custom";
    renderNodes();
    renderCodeAndIR();
  });
  $("ins-dup-node").addEventListener("click", () => duplicateNode(node.id));
  $("ins-del-node").addEventListener("click", () => deleteNode(node.id));

  $("ins-add-grape").addEventListener("click", () => {
    pushHistory();
    const g = {
      id: uid("g"),
      name: `grape_${node.grapes.length + 1}`,
      kind: "property",
      direction: "in",
      dataType: "float",
      value: 0,
      properties: { exposed: true, description: "Custom grape property" },
    };
    node.grapes.push(g);
    state.selectedGrapeId = g.id;
    renderAll();
    showToast("Added grape to bunch", "success");
  });

  $("inspector-content").querySelectorAll(".grape-list-item").forEach((el) => {
    el.addEventListener("click", () => {
      state.selectedGrapeId = el.dataset.gid;
      renderNodes();
      renderInspector();
    });
  });

  if (!grape) return;
  if (!grape.properties) grape.properties = {};

  $("ins-del-grape").addEventListener("click", () => {
    pushHistory();
    node.grapes = node.grapes.filter((g) => g.id !== grape.id);
    state.graph.vines = state.graph.vines.filter(
      (v) =>
        !(v.from.nodeId === node.id && v.from.grapeId === grape.id) &&
        !(v.to.nodeId === node.id && v.to.grapeId === grape.id)
    );
    state.selectedGrapeId = node.grapes[0]?.id || null;
    renderAll();
  });

  $("gp-label").addEventListener("change", (e) => {
    pushHistory();
    const val = e.target.value.trim();
    if (val) grape.label = val;
    else delete grape.label;
    renderNodes();
    renderInspector();
  });
  $("gp-name").addEventListener("change", (e) => {
    pushHistory();
    grape.name = e.target.value.trim() || "grape";
    renderNodes();
    renderInspector();
    renderCodeAndIR();
  });
  $("gp-kind").addEventListener("change", (e) => {
    pushHistory();
    grape.kind = e.target.value;
    if (grape.kind === "flow") grape.dataType = "flow";
    else if (grape.dataType === "flow") grape.dataType = "any";
    renderAll();
  });
  $("gp-dir").addEventListener("change", (e) => {
    pushHistory();
    grape.direction = e.target.value;
    renderAll();
  });
  $("gp-type").addEventListener("change", (e) => {
    pushHistory();
    grape.dataType = e.target.value;
    if (grape.dataType === "flow") grape.kind = "flow";
    else if (grape.kind === "flow") grape.kind = "data";
    grape.value = defaultValueForType(grape.dataType);
    renderAll();
  });

  $("gp-val")?.addEventListener("change", (e) => {
    pushHistory();
    grape.value = parseTypedValue(grape.dataType, e.target.value);
    renderNodes();
    renderCodeAndIR();
  });
  $("gp-val-bool")?.addEventListener("change", (e) => {
    pushHistory();
    grape.value = e.target.checked;
    renderNodes();
    renderCodeAndIR();
  });
  for (const axis of ["x", "y", "z"]) {
    $(`gp-v${axis}`)?.addEventListener("change", (e) => {
      pushHistory();
      if (!grape.value || typeof grape.value !== "object") grape.value = { x: 0, y: 0, z: 0 };
      grape.value[axis] = Number(e.target.value) || 0;
      renderNodes();
      renderCodeAndIR();
    });
  }

  $("gp-desc").addEventListener("change", (e) => {
    pushHistory();
    grape.properties.description = e.target.value;
    renderCodeAndIR();
  });
  $("gp-color").addEventListener("change", (e) => {
    pushHistory();
    const val = e.target.value.trim();
    if (val) grape.properties.color = val;
    else delete grape.properties.color;
    renderNodes();
    renderInspector();
    renderCodeAndIR();
  });
  $("gp-unit").addEventListener("change", (e) => {
    pushHistory();
    const val = e.target.value.trim();
    if (val) grape.properties.unit = val;
    else delete grape.properties.unit;
    renderCodeAndIR();
  });
  for (const numKey of ["min", "max", "step"]) {
    $(`gp-${numKey}`).addEventListener("change", (e) => {
      pushHistory();
      const val = e.target.value.trim();
      if (val === "") delete grape.properties[numKey];
      else grape.properties[numKey] = Number(val);
      renderNodes();
      renderCodeAndIR();
    });
  }
  $("gp-enum").addEventListener("change", (e) => {
    pushHistory();
    const arr = e.target.value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (arr.length) grape.properties.enum = arr;
    else delete grape.properties.enum;
    renderNodes();
    renderCodeAndIR();
  });

  for (const flag of ["exposed", "readonly", "required"]) {
    $(`gp-${flag}`).addEventListener("change", (e) => {
      pushHistory();
      grape.properties[flag] = e.target.checked;
      renderNodes();
      renderCodeAndIR();
    });
  }

  $("gp-add-prop").addEventListener("click", () => {
    pushHistory();
    let k = "customProp";
    let n = 1;
    while (k in grape.properties) k = `customProp${n++}`;
    grape.properties[k] = "value";
    renderInspector();
    renderCodeAndIR();
  });

  $("inspector-content").querySelectorAll(".custom-prop-row").forEach((row) => {
    const oldKey = row.dataset.key;
    row.querySelector(".cp-key").addEventListener("change", (e) => {
      const newKey = e.target.value.trim();
      if (!newKey || newKey === oldKey) return;
      pushHistory();
      grape.properties[newKey] = grape.properties[oldKey];
      delete grape.properties[oldKey];
      renderInspector();
      renderCodeAndIR();
    });
    row.querySelector(".cp-val").addEventListener("change", (e) => {
      pushHistory();
      const raw = e.target.value;
      grape.properties[oldKey] = raw === "true" ? true : raw === "false" ? false : raw !== "" && !isNaN(Number(raw)) ? Number(raw) : raw;
      renderCodeAndIR();
    });
    row.querySelector(".cp-del").addEventListener("click", () => {
      pushHistory();
      delete grape.properties[oldKey];
      renderInspector();
      renderCodeAndIR();
    });
  });
}

/* ---------- Code, Console & IR ---------- */
function renderCodeAndIR() {
  const code = transpileGraph(state.graph, state.target);
  const meta = getTranspilerMeta(state.target);
  const syntax = TARGET_LANGUAGES.find((t) => t.id === meta.id)?.syntax || "csharp";
  $("code-output").innerHTML = highlightCode(code, syntax);
  $("ir-editor").value = JSON.stringify(state.graph, null, 2);
  const engEl = $("english-output");
  if (engEl) engEl.textContent = explainGraphPlainEnglish(state.graph).join("\n");
}

function renderConsole(result) {
  const el = $("console-output");
  const badge = $("console-badge");
  if (!result) {
    el.innerHTML = `<div class="log-line trace">Click <strong>▶ Run</strong> (F5) to execute this Vineyard.</div>`;
    badge.classList.add("hidden");
    return;
  }
  const count = result.logs.length + result.errors.length;
  badge.textContent = count;
  badge.classList.toggle("hidden", count === 0);

  const lines = [];
  for (const err of result.errors) {
    lines.push(`<div class="log-line error"><span class="log-tick">[error]</span><span>${escapeHtml(err)}</span></div>`);
  }
  for (const l of result.logs) {
    const tickLabel = l.tick ? `[tick ${l.tick}]` : "[start]";
    lines.push(`<div class="log-line ${l.level}"><span class="log-tick">${tickLabel}</span><span>${escapeHtml(l.message)}</span></div>`);
  }
  if (!result.logs.length && !result.errors.length) {
    lines.push(`<div class="log-line trace">Program ran cleanly (${result.trace.length} steps, no console output).</div>`);
  }
  if (result.trace.length) {
    lines.push(`<div class="log-line trace" style="margin-top:8px; color:var(--accent-bright)">── Trace (${result.trace.length} steps) ──</div>`);
    for (const t of result.trace.slice(0, 30)) {
      lines.push(`<div class="log-line trace"><span class="log-tick">#${t.step}</span><span>${escapeHtml(t.nodeTitle)}${t.detail ? ` — ${escapeHtml(t.detail)}` : ""}</span></div>`);
    }
  }
  el.innerHTML = lines.join("");
}

function renderAll() {
  renderMetadataFields();
  renderVariables();
  renderNodes();
  renderInspector();
  renderCodeAndIR();
}

/* ---------- Mutations ---------- */
function selectNode(nodeId, grapeId) {
  state.selectedNodeId = nodeId;
  state.selectedGrapeId = grapeId;
  renderNodes();
  renderInspector();
}

function addBunch(type, position) {
  pushHistory();
  const node = instantiateBunch(type, position);
  state.graph.nodes.push(node);
  state.selectedNodeId = node.id;
  state.selectedGrapeId = node.grapes[0]?.id || null;
  state.lastRun = null;
  renderAll();
  showToast(`Added ${node.title}`, "success");
}

function duplicateNode(nodeId) {
  const src = findNode(state.graph, nodeId);
  if (!src) return;
  pushHistory();
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = uid("bunch");
  copy.position.x += 40;
  copy.position.y += 40;
  for (const g of copy.grapes) g.id = uid("g");
  state.graph.nodes.push(copy);
  state.selectedNodeId = copy.id;
  state.selectedGrapeId = null;
  renderAll();
}

function deleteNode(nodeId) {
  pushHistory();
  state.graph.nodes = state.graph.nodes.filter((n) => n.id !== nodeId);
  state.graph.vines = state.graph.vines.filter(
    (v) => v.from.nodeId !== nodeId && v.to.nodeId !== nodeId
  );
  if (state.selectedNodeId === nodeId) {
    state.selectedNodeId = null;
    state.selectedGrapeId = null;
  }
  state.lastRun = null;
  renderAll();
}

function deleteVine(vineId) {
  pushHistory();
  state.graph.vines = state.graph.vines.filter((v) => v.id !== vineId);
  renderAll();
}

/* ---------- Dragging & Connecting ---------- */
function onNodeDrag(e) {
  if (!state.draggingNode) return;
  const node = findNode(state.graph, state.draggingNode.nodeId);
  if (!node) return;
  const dx = (e.clientX - state.draggingNode.startX) / state.view.zoom;
  const dy = (e.clientY - state.draggingNode.startY) / state.view.zoom;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) state.draggingNode.moved = true;
  node.position.x = Math.round(state.draggingNode.origX + dx);
  node.position.y = Math.round(state.draggingNode.origY + dy);
  const el = nodesLayer.querySelector(`.bunch-node[data-node-id="${CSS.escape(node.id)}"]`);
  if (el) {
    el.style.left = `${node.position.x}px`;
    el.style.top = `${node.position.y}px`;
  }
  renderVines();
}

function onNodeDragEnd() {
  if (state.draggingNode && !state.draggingNode.moved) {
    state.history.pop();
  }
  state.draggingNode = null;
  window.removeEventListener("pointermove", onNodeDrag);
  window.removeEventListener("pointerup", onNodeDragEnd);
  renderCodeAndIR();
}

function startConnect(node, grape, e) {
  const center = getPortCenter(node.id, grape.id);
  if (!center) return;
  state.connecting = {
    nodeId: node.id,
    grapeId: grape.id,
    direction: grape.direction,
    color: getGrapeColor(grape),
    x1: center.x,
    y1: center.y,
    x2: center.x,
    y2: center.y,
  };
  window.addEventListener("pointermove", onConnectMove);
  window.addEventListener("pointerup", onConnectEnd);
}

function onConnectMove(e) {
  if (!state.connecting) return;
  const pt = clientToWorld(e.clientX, e.clientY);
  state.connecting.x2 = pt.x;
  state.connecting.y2 = pt.y;
  renderVines();
}

function onConnectEnd(e) {
  if (!state.connecting) return;
  const start = state.connecting;
  state.connecting = null;
  window.removeEventListener("pointermove", onConnectMove);
  window.removeEventListener("pointerup", onConnectEnd);

  const targetEl = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".grape-port");
  if (targetEl) {
    const tNodeId = targetEl.dataset.nodeId;
    const tGrapeId = targetEl.dataset.grapeId;
    if (tNodeId !== start.nodeId) {
      let fromNodeId = start.nodeId, fromGrapeId = start.grapeId;
      let toNodeId = tNodeId, toGrapeId = tGrapeId;
      if (start.direction === "in") {
        [fromNodeId, toNodeId] = [toNodeId, fromNodeId];
        [fromGrapeId, toGrapeId] = [toGrapeId, fromGrapeId];
      }
      const fromGrape = findGrape(findNode(state.graph, fromNodeId), fromGrapeId);
      const toGrape = findGrape(findNode(state.graph, toNodeId), toGrapeId);
      const check = canConnectGrapes(fromGrape, toGrape);
      if (!check.ok) {
        showToast(check.reason, "error");
      } else {
        pushHistory();
        // Single incoming vine for data ports
        if (check.kind === "data") {
          state.graph.vines = state.graph.vines.filter(
            (v) => !(v.to.nodeId === toNodeId && v.to.grapeId === toGrapeId)
          );
        }
        const dup = state.graph.vines.some(
          (v) =>
            v.from.nodeId === fromNodeId &&
            v.from.grapeId === fromGrapeId &&
            v.to.nodeId === toNodeId &&
            v.to.grapeId === toGrapeId
        );
        if (!dup) {
          state.graph.vines.push({
            id: uid("vine"),
            from: { nodeId: fromNodeId, grapeId: fromGrapeId },
            to: { nodeId: toNodeId, grapeId: toGrapeId },
            kind: check.kind,
          });
          showToast(`Connected ${fromGrape.name} → ${toGrape.name}`, "success");
        }
        renderAll();
        return;
      }
    }
  } else if (!e.target.closest(".bunch-node")) {
    const srcNode = findNode(state.graph, start.nodeId);
    const srcGrape = findGrape(srcNode, start.grapeId);
    if (srcGrape) openSuggestMenu(e.clientX, e.clientY, start, srcGrape);
  }
  renderVines();
}

function openSuggestMenu(clientX, clientY, start, srcGrape) {
  const menu = $("suggest-menu");
  const rect = viewport.getBoundingClientRect();
  const world = clientToWorld(clientX, clientY);
  menu.style.left = `${Math.min(rect.width - 230, Math.max(8, clientX - rect.left))}px`;
  menu.style.top = `${Math.min(rect.height - 220, Math.max(8, clientY - rect.top))}px`;

  const isFlow = srcGrape.kind === "flow" || srcGrape.dataType === "flow";
  const wantedDir = start.direction === "out" ? "in" : "out";
  const matches = [];
  for (const tpl of getAllTemplates()) {
    const matchGrape = tpl.grapes.find((g) => {
      if (g.direction !== wantedDir) return false;
      if (isFlow) return g.kind === "flow" || g.dataType === "flow";
      return g.kind !== "flow" && g.dataType !== "flow";
    });
    if (matchGrape) matches.push({ tpl, matchGrape });
  }

  const prioritized = matches.slice(0, 7);
  menu.innerHTML = `
    <div class="suggest-title">Connect to...</div>
    ${prioritized
      .map(
        ({ tpl }) => `
        <div class="suggest-item" data-type="${escapeHtml(tpl.type)}">
          <span class="suggest-item-name">${escapeHtml(tpl.title)}</span>
          <span class="suggest-item-desc">${escapeHtml(tpl.description)}</span>
        </div>`
      )
      .join("")}
  `;
  menu.classList.remove("hidden");
  menu.querySelectorAll(".suggest-item").forEach((el) => {
    el.addEventListener("click", () => {
      const tplType = el.dataset.type;
      closeSuggestMenu();
      pushHistory();
      const newNode = instantiateBunch(tplType, { x: world.x, y: world.y - 24 });
      state.graph.nodes.push(newNode);
      const targetGrape = newNode.grapes.find((g) => {
        if (g.direction !== wantedDir) return false;
        if (isFlow) return g.kind === "flow" || g.dataType === "flow";
        return g.kind !== "flow" && g.dataType !== "flow";
      });
      if (targetGrape) {
        const from =
          start.direction === "out"
            ? { nodeId: start.nodeId, grapeId: start.grapeId }
            : { nodeId: newNode.id, grapeId: targetGrape.id };
        const to =
          start.direction === "out"
            ? { nodeId: newNode.id, grapeId: targetGrape.id }
            : { nodeId: start.nodeId, grapeId: start.grapeId };
        state.graph.vines.push({
          id: uid("vine"),
          from,
          to,
          kind: isFlow ? "flow" : "data",
        });
      }
      state.selectedNodeId = newNode.id;
      state.selectedGrapeId = targetGrape?.id || null;
      renderAll();
      showToast(`Added & connected ${newNode.title}`, "success");
    });
  });
}

function closeSuggestMenu() {
  $("suggest-menu")?.classList.add("hidden");
}

/* ---------- Context Menu ---------- */
function openContextMenu(clientX, clientY, kind, id) {
  const rect = viewport.getBoundingClientRect();
  contextMenu.style.left = `${Math.min(rect.width - 190, Math.max(8, clientX - rect.left))}px`;
  contextMenu.style.top = `${Math.min(rect.height - 140, Math.max(8, clientY - rect.top))}px`;

  if (kind === "node") {
    contextMenu.innerHTML = `
      <div class="context-item" data-act="add-grape">+ Add Grape to Bunch</div>
      <div class="context-item" data-act="dup">Duplicate Bunch</div>
      <div class="context-sep"></div>
      <div class="context-item danger" data-act="del">Delete Bunch</div>`;
  } else if (kind === "vine") {
    contextMenu.innerHTML = `
      <div class="context-item danger" data-act="del-vine">Delete Vine</div>`;
  } else {
    const world = clientToWorld(clientX, clientY);
    contextMenu.dataset.wx = world.x;
    contextMenu.dataset.wy = world.y;
    contextMenu.innerHTML = `
      <div class="context-item" data-act="new-custom">+ Add Custom Bunch</div>
      <div class="context-item" data-act="new-log">+ Add Log Output</div>
      <div class="context-item" data-act="new-math">+ Add Math Op</div>
      <div class="context-sep"></div>
      <div class="context-item" data-act="fit">Fit View</div>`;
  }

  contextMenu.classList.remove("hidden");
  contextMenu.querySelectorAll(".context-item").forEach((item) => {
    item.addEventListener("click", () => {
      const act = item.dataset.act;
      closeContextMenu();
      if (act === "dup") duplicateNode(id);
      else if (act === "del") deleteNode(id);
      else if (act === "del-vine") deleteVine(id);
      else if (act === "add-grape") {
        const n = findNode(state.graph, id);
        if (n) {
          selectNode(id, null);
          $("ins-add-grape")?.click();
        }
      } else if (act === "new-custom") {
        addBunch("custom.bunch", { x: Number(contextMenu.dataset.wx), y: Number(contextMenu.dataset.wy) });
      } else if (act === "new-log") {
        addBunch("io.log", { x: Number(contextMenu.dataset.wx), y: Number(contextMenu.dataset.wy) });
      } else if (act === "new-math") {
        addBunch("math.binary", { x: Number(contextMenu.dataset.wx), y: Number(contextMenu.dataset.wy) });
      } else if (act === "fit") fitView();
    });
  });
}

function closeContextMenu() {
  contextMenu.classList.add("hidden");
}

/* ---------- Run & File I/O ---------- */
function executeGraph() {
  const ticks = Number($("tick-count").value || 0);
  const res = runGraph(state.graph, { ticks });
  state.lastRun = res;
  renderNodes();
  renderConsole(res);
  switchDrawerTab("console");
  if (state.drawerCollapsed) toggleDrawer();
  showToast(
    res.errors.length ? `Finished with ${res.errors.length} error(s)` : `Executed ${res.trace.length} steps`,
    res.errors.length ? "error" : "success"
  );
}

function downloadFile(filename, content, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

async function detectDesktopApi() {
  try {
    const r = await fetch("/api/ping");
    if (r.ok) {
      const data = await r.json();
      state.desktopApi = Boolean(data.nativeDialogs);
    }
  } catch {
    state.desktopApi = false;
  }
}

async function saveGraphFile() {
  const filename = `${toPascalCase(state.graph.name || "vineyard")}.gv`;
  const content = JSON.stringify(state.graph, null, 2);
  if (state.desktopApi) {
    const r = await fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, content }),
    });
    const d = await r.json();
    if (d.saved) showToast(`Saved ${d.path}`, "success");
    return;
  }
  downloadFile(filename, content, "application/json");
  showToast(`Downloaded ${filename}`, "success");
}

async function openGraphFile() {
  if (state.desktopApi) {
    const r = await fetch("/api/open", { method: "POST" });
    const d = await r.json();
    if (d.content) {
      loadGraphJson(d.content, d.path);
    }
    return;
  }
  $("file-open-input").click();
}

function loadGraphJson(text, label = "file") {
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.vines)) {
      throw new Error("Missing `nodes` or `vines` arrays.");
    }
    pushHistory();
    state.graph = parsed;
    if (!state.graph.variables) state.graph.variables = [];
    if (!state.graph.metadata) state.graph.metadata = {};
    if (state.graph.target) {
      state.target = state.graph.target;
      $("target-select").value = state.target;
    }
    state.selectedNodeId = state.graph.nodes[0]?.id || null;
    state.selectedGrapeId = null;
    state.lastRun = null;
    renderAll();
    fitView();
    showToast(`Loaded ${label}`, "success");
  } catch (err) {
    showToast(`Load failed: ${err.message}`, "error");
  }
}

async function exportCodeFile() {
  const meta = getTranspilerMeta(state.target);
  const cls = toPascalCase(state.graph.metadata?.className || state.graph.name);
  const filename = `${cls}${meta.ext}`;
  const content = transpileGraph(state.graph, state.target);
  if (state.desktopApi) {
    const r = await fetch("/api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, content }),
    });
    const d = await r.json();
    if (d.saved) showToast(`Exported ${d.path}`, "success");
    return;
  }
  downloadFile(filename, content, "text/plain");
  showToast(`Exported ${filename}`, "success");
}

async function exportProjectFolder() {
  const files = exportProjectFiles(state.graph, state.target);
  if (state.desktopApi) {
    const r = await fetch("/api/export-project", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files }),
    });
    const d = await r.json();
    if (d.saved) showToast(`Exported project to ${d.path}`, "success");
    return;
  }
  for (const [rel, content] of Object.entries(files)) {
    downloadFile(rel.replace(/\//g, "_"), content, "text/plain");
  }
  showToast(`Downloaded ${Object.keys(files).length} project file(s)`, "success");
}

function openDocs(tab = "beginner") {
  $("docs-modal").classList.remove("hidden");
  document.querySelectorAll(".modal-tab").forEach((b) => b.classList.toggle("active", b.dataset.doc === tab));
  $("docs-body").innerHTML = tab === "advanced" ? ADVANCED_DOCS_HTML : BEGINNER_DOCS_HTML;
}

function renderTutorialBar() {
  const bar = $("tutorial-bar");
  if (!state.tutorial) {
    bar.classList.add("hidden");
    return;
  }
  const tut = TUTORIALS[state.tutorial.idx];
  const stepIdx = state.tutorial.step;
  const isLast = stepIdx >= tut.steps.length - 1;
  bar.classList.remove("hidden");
  bar.innerHTML = `
    <span class="tutorial-step-pill">${escapeHtml(tut.title)} · ${stepIdx + 1}/${tut.steps.length}</span>
    <span class="tutorial-text">${escapeHtml(tut.steps[stepIdx])}</span>
    <button id="tut-next" class="mini-btn">${isLast ? "Finish" : "Next →"}</button>
    <button id="tut-close" class="mini-btn">×</button>
  `;
  $("tut-next").addEventListener("click", () => {
    if (isLast) state.tutorial = null;
    else state.tutorial.step++;
    renderTutorialBar();
  });
  $("tut-close").addEventListener("click", () => {
    state.tutorial = null;
    renderTutorialBar();
  });
}

/* ---------- Tabs & Drawer ---------- */
function switchDrawerTab(tab) {
  state.drawerTab = tab;
  document.querySelectorAll(".drawer-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".drawer-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
  $("btn-apply-ir").classList.toggle("hidden", tab !== "ir");
  $("btn-clear-console").classList.toggle("hidden", tab !== "console");
  $("btn-copy-code").classList.toggle("hidden", tab === "console");
}

function toggleDrawer() {
  state.drawerCollapsed = !state.drawerCollapsed;
  $("bottom-drawer").classList.toggle("collapsed", state.drawerCollapsed);
  $("btn-toggle-drawer").textContent = state.drawerCollapsed ? "▴" : "▾";
}

/* ---------- Event Wiring ---------- */
function bindEvents() {
  // Side tabs
  document.querySelectorAll(".side-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".side-tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".side-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(`side-${btn.dataset.side}`).classList.add("active");
    });
  });

  // Drawer tabs
  document.querySelectorAll(".drawer-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.drawerCollapsed) toggleDrawer();
      switchDrawerTab(btn.dataset.tab);
    });
  });
  $("btn-toggle-drawer").addEventListener("click", toggleDrawer);

  $("btn-copy-code").addEventListener("click", async () => {
    const text =
      state.drawerTab === "ir"
        ? $("ir-editor").value
        : transpileGraph(state.graph, state.target);
    try {
      await navigator.clipboard.writeText(text);
      showToast("Copied to clipboard", "success");
    } catch {
      showToast("Clipboard unavailable", "error");
    }
  });

  $("btn-apply-ir").addEventListener("click", () => {
    loadGraphJson($("ir-editor").value, "IR editor");
  });

  $("btn-clear-console").addEventListener("click", () => {
    state.lastRun = null;
    renderConsole(null);
    renderNodes();
  });

  // Toolbar
  $("graph-name").addEventListener("change", (e) => {
    pushHistory();
    state.graph.name = e.target.value.trim() || "Untitled Vineyard";
    if (!state.graph.metadata) state.graph.metadata = {};
    state.graph.metadata.className = toPascalCase(state.graph.name);
    renderMetadataFields();
    renderCodeAndIR();
  });

  $("example-select").addEventListener("change", (e) => {
    const key = e.target.value;
    if (!key || !EXAMPLES[key]) return;
    pushHistory();
    state.graph = cloneGraph(EXAMPLES[key]);
    state.target = state.graph.target || "csharp";
    $("target-select").value = state.target;
    state.selectedNodeId = state.graph.nodes[0]?.id || null;
    state.selectedGrapeId = null;
    state.lastRun = null;
    renderAll();
    renderConsole(null);
    fitView();
    e.target.value = "";
    showToast(`Loaded "${state.graph.name}"`, "success");
  });

  $("btn-new").addEventListener("click", () => {
    pushHistory();
    state.graph = createEmptyGraph("New Vineyard");
    state.selectedNodeId = null;
    state.selectedGrapeId = null;
    state.lastRun = null;
    renderAll();
    renderConsole(null);
    showToast("Created new Vineyard");
  });

  $("btn-open").addEventListener("click", openGraphFile);
  $("btn-save").addEventListener("click", saveGraphFile);
  $("btn-export").addEventListener("click", exportCodeFile);
  $("btn-export-project").addEventListener("click", exportProjectFolder);
  $("btn-run").addEventListener("click", executeGraph);
  $("btn-undo").addEventListener("click", undo);
  $("btn-redo").addEventListener("click", redo);
  $("btn-fit").addEventListener("click", fitView);

  $("btn-mode").addEventListener("click", () => {
    state.simpleMode = !state.simpleMode;
    $("btn-mode").textContent = state.simpleMode ? "Simple Mode" : "Pro Mode";
    renderInspector();
    showToast(state.simpleMode ? "Switched to Simple (Beginner) Mode" : "Switched to Pro Mode");
  });

  $("btn-tutorial").addEventListener("click", () => {
    if (!state.tutorial) state.tutorial = { idx: 0, step: 0 };
    else state.tutorial = { idx: (state.tutorial.idx + 1) % TUTORIALS.length, step: 0 };
    renderTutorialBar();
  });

  $("btn-docs").addEventListener("click", () => openDocs("beginner"));
  $("qs-docs")?.addEventListener("click", () => openDocs("beginner"));
  $("qs-coin")?.addEventListener("click", () => {
    const sel = $("example-select");
    sel.value = "coin_collector";
    sel.dispatchEvent(new Event("change"));
  });
  $("qs-hello")?.addEventListener("click", () => {
    const sel = $("example-select");
    sel.value = "hello_world";
    sel.dispatchEvent(new Event("change"));
  });
  $("qs-move")?.addEventListener("click", () => {
    pushHistory();
    const k = instantiateBunch("event.key", { x: 100, y: 160 });
    const m = instantiateBunch("unity.transform_move", { x: 380, y: 140 });
    state.graph.nodes.push(k, m);
    const outG = k.grapes.find((g) => g.direction === "out");
    const inG = m.grapes.find((g) => g.kind === "flow" && g.direction === "in");
    if (outG && inG) {
      state.graph.vines.push({ id: uid("vine"), from: { nodeId: k.id, grapeId: outG.id }, to: { nodeId: m.id, grapeId: inG.id }, kind: "flow" });
    }
    state.selectedNodeId = m.id;
    renderAll();
    fitView();
  });
  $("btn-close-docs").addEventListener("click", () => $("docs-modal").classList.add("hidden"));
  $("docs-modal").addEventListener("click", (e) => {
    if (e.target === $("docs-modal")) $("docs-modal").classList.add("hidden");
  });
  document.querySelectorAll(".modal-tab").forEach((btn) => {
    btn.addEventListener("click", () => openDocs(btn.dataset.doc));
  });

  $("btn-custom-bunch").addEventListener("click", () => {
    const rect = viewport.getBoundingClientRect();
    const c = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
    addBunch("custom.bunch", { x: c.x - 110, y: c.y - 60 });
  });

  $("target-select").addEventListener("change", (e) => {
    state.target = e.target.value;
    state.graph.target = state.target;
    renderCodeAndIR();
    switchDrawerTab("code");
  });

  $("palette-search").addEventListener("input", renderPalette);

  $("btn-add-var").addEventListener("click", () => {
    pushHistory();
    state.graph.variables.push({
      id: uid("var"),
      name: `var${state.graph.variables.length + 1}`,
      dataType: "float",
      defaultValue: 0,
      exposed: true,
    });
    renderVariables();
    renderCodeAndIR();
  });

  // Metadata fields
  $("meta-desc").addEventListener("change", (e) => {
    state.graph.description = e.target.value;
    renderCodeAndIR();
  });
  $("meta-class").addEventListener("change", (e) => {
    state.graph.metadata.className = e.target.value;
    renderCodeAndIR();
  });
  $("meta-namespace").addEventListener("change", (e) => {
    state.graph.metadata.namespace = e.target.value;
    renderCodeAndIR();
  });
  $("meta-base").addEventListener("change", (e) => {
    state.graph.metadata.baseClass = e.target.value;
    renderCodeAndIR();
  });

  // File fallbacks
  $("file-open-input").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    loadGraphJson(await f.text(), f.name);
    e.target.value = "";
  });

  $("btn-load-pack").addEventListener("click", () => $("pack-open-input").click());
  $("pack-open-input").addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const pack = JSON.parse(await f.text());
      const count = registerNodePack(pack);
      renderPalette();
      showToast(`Imported ${count} node(s) from ${f.name}`, "success");
    } catch (err) {
      showToast(`Pack error: ${err.message}`, "error");
    }
    e.target.value = "";
  });

  // Canvas drag-drop from palette
  viewport.addEventListener("dragover", (e) => e.preventDefault());
  viewport.addEventListener("drop", (e) => {
    e.preventDefault();
    const type = e.dataTransfer.getData("text/gv-template");
    if (!type) return;
    const pt = clientToWorld(e.clientX, e.clientY);
    addBunch(type, { x: pt.x - 100, y: pt.y - 24 });
  });

  // Panning
  viewport.addEventListener("pointerdown", (e) => {
    closeContextMenu();
    if (e.target.closest(".bunch-node") || e.target.closest(".vine-path")) return;
    if (e.button === 0 || e.button === 1) {
      state.panning = { startX: e.clientX, startY: e.clientY, origX: state.view.x, origY: state.view.y };
      viewport.classList.add("panning");
    }
  });
  window.addEventListener("pointermove", (e) => {
    if (!state.panning) return;
    state.view.x = state.panning.origX + (e.clientX - state.panning.startX);
    state.view.y = state.panning.origY + (e.clientY - state.panning.startY);
    applyView();
  });
  window.addEventListener("pointerup", () => {
    if (!state.panning) return;
    state.panning = null;
    viewport.classList.remove("panning");
  });

  // Zoom around cursor
  viewport.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const newZoom = Math.min(2.2, Math.max(0.28, state.view.zoom * factor));
      const rect = viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - state.view.x) / state.view.zoom;
      const wy = (my - state.view.y) / state.view.zoom;
      state.view.zoom = newZoom;
      state.view.x = mx - wx * newZoom;
      state.view.y = my - wy * newZoom;
      applyView();
    },
    { passive: false }
  );

  // Background context menu
  viewport.addEventListener("contextmenu", (e) => {
    if (e.target.closest(".bunch-node") || e.target.closest(".vine-path")) return;
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY, "canvas", null);
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveGraphFile();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !typing) {
      e.preventDefault();
      redo();
    } else if (e.key === "F5") {
      e.preventDefault();
      executeGraph();
    } else if ((e.key === "Delete" || e.key === "Backspace") && !typing && state.selectedNodeId) {
      deleteNode(state.selectedNodeId);
    }
  });

  window.addEventListener("click", (e) => {
    if (!e.target.closest("#context-menu")) closeContextMenu();
    if (!e.target.closest("#suggest-menu") && !e.target.closest(".grape-port")) closeSuggestMenu();
  });
}

/* ---------- Boot ---------- */
async function init() {
  renderTargets();
  renderPalette();
  renderLegend();
  bindEvents();
  renderAll();
  renderConsole(null);
  requestAnimationFrame(() => {
    fitView();
    renderVines();
  });
  await detectDesktopApi();
}

init();
