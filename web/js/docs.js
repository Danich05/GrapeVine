/**
 * In-app Documentation (Beginner Guide + Advanced Coder Reference)
 * and Interactive Step-by-Step Tutorials.
 */

export const BEGINNER_DOCS_HTML = `
  <div class="doc-section">
    <h3>Welcome to GrapeVine</h3>
    <p><strong>GrapeVine</strong> lets you build games, apps, and tools by connecting visual blocks instead of typing code from scratch. When you're ready, GrapeVine turns your blocks into real code for <strong>Unity, Godot, Unreal, Roblox, LÖVE 2D, VS Code, Python, C, TypeScript, or JavaScript</strong>.</p>
  </div>

  <div class="doc-section">
    <h3>The 4 Simple Parts</h3>
    <ul>
      <li><strong>Vineyard</strong>: Your whole project file (saved as <code>.gv</code>).</li>
      <li><strong>Bunch (Node)</strong>: A box that does one job, like <em>Move Object</em>, <em>Add Coin</em>, or <em>Print Message</em>.</li>
      <li><strong>Grape (Port / Setting)</strong>: The little colored circles and settings inside a Bunch.
        <ul>
          <li><strong>Diamonds</strong> (◆) control <em>when</em> things happen (step 1 → step 2 → step 3).</li>
          <li><strong>Circles</strong> (●) carry <em>information</em> like numbers, text, True/False, or 3D positions.</li>
        </ul>
      </li>
      <li><strong>Vine (Wire)</strong>: A line you drag from one Grape to another to connect them.</li>
    </ul>
  </div>

  <div class="doc-section">
    <h3>Your First Project in 4 Steps</h3>
    <ol>
      <li><strong>Pick a Starter</strong>: Use the <em>Examples...</em> menu at the top (try <strong>Coin Collector</strong>) or click any Bunch in the left sidebar to add it.</li>
      <li><strong>Connect Vines</strong>: Drag from a diamond or circle on the right side of one Bunch to a matching shape on the left side of another Bunch. <em>Tip: drop a wire on empty space to get smart suggestions!</em></li>
      <li><strong>Change Settings</strong>: Click any Bunch or Grape to edit its numbers, text, or options in the right-hand Inspector.</li>
      <li><strong>Test &amp; Export</strong>: Press <strong>▶ Run</strong> (or <code>F5</code>) to test it right here and see live values on your wires! When it works, choose your engine (Godot, Unity, Unreal, Roblox, VS Code...) and click <strong>Export</strong> or <strong>Export Project</strong>.</li>
    </ol>
  </div>

  <div class="doc-section">
    <h3>What Do the Colors Mean?</h3>
    <div class="doc-grid">
      <div><span class="doc-dot" style="background:#f5e6c8"></span> <strong>Flow (Diamond)</strong> — Order of actions</div>
      <div><span class="doc-dot" style="background:#4ade80"></span> <strong>Number</strong> — Counts, scores, speeds</div>
      <div><span class="doc-dot" style="background:#fbbf24"></span> <strong>Text</strong> — Names, messages, tags</div>
      <div><span class="doc-dot" style="background:#fb7185"></span> <strong>True / False</strong> — Yes/No checks</div>
      <div><span class="doc-dot" style="background:#38bdf8"></span> <strong>3D Vector</strong> — X, Y, Z positions</div>
      <div><span class="doc-dot" style="background:#c084fc"></span> <strong>Any</strong> — Accepts any data</div>
    </div>
  </div>
`;

export const ADVANCED_DOCS_HTML = `
  <div class="doc-section">
    <h3>Architecture &amp; IR Specification (<code>grapevine/1.0</code>)</h3>
    <p>GrapeVine serializes graphs into a portable JSON Intermediate Representation (<code>.gv</code>). Every node is a <code>BunchNode</code> containing typed <code>Grape</code> subunits, connected by directed <code>VineEdge</code>s.</p>
    <pre class="doc-code">{
  "format": "grapevine/1.0",
  "name": "PlayerMover",
  "target": "csharp",
  "metadata": { "namespace": "Game.Player", "className": "PlayerMover", "baseClass": "MonoBehaviour" },
  "variables": [{ "id": "v1", "name": "score", "dataType": "int", "defaultValue": 0, "exposed": true }],
  "nodes": [{
    "id": "n1", "type": "unity.transform_move", "title": "Move Object", "category": "Game / Engine",
    "position": { "x": 300, "y": 200 },
    "grapes": [{
      "id": "g1", "name": "speed", "label": "Speed", "kind": "property",
      "direction": "in", "dataType": "float", "value": 6.5,
      "properties": { "exposed": true, "min": 0, "max": 20, "step": 0.5, "unit": "m/s" }
    }]
  }],
  "vines": [{ "id": "v1", "from": { "nodeId": "nA", "grapeId": "gOut" }, "to": { "nodeId": "nB", "grapeId": "gIn" }, "kind": "flow" }]
}</pre>
  </div>

  <div class="doc-section">
    <h3>Grape Schema &amp; Host Attribute Mapping</h3>
    <ul>
      <li><strong><code>kind</code></strong>: <code>"flow" | "data" | "property" | "action"</code></li>
      <li><strong><code>direction</code></strong>: <code>"in" | "out" | "local"</code></li>
      <li><strong><code>properties.exposed</code></strong>: Exposes a <code>property</code> grape as a connectable port AND emits host inspector attributes:
        <ul>
          <li><strong>Unity C#</strong>: <code>[Tooltip]</code>, <code>[Range(min, max)]</code>, <code>[SerializeField] private ...</code></li>
          <li><strong>Godot 4</strong>: <code>@export_range(min, max)</code> / <code>@export</code></li>
          <li><strong>Unreal C++</strong>: <code>UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="GrapeVine")</code></li>
          <li><strong>VS Code Ext</strong>: <code>vscode.workspace.getConfiguration("grapevine").get(...)</code></li>
        </ul>
      </li>
    </ul>
  </div>

  <div class="doc-section">
    <h3>Execution Model &amp; Transpiler Plugins</h3>
    <p><strong>Simulator</strong> (<code>web/js/interpreter.js</code> &amp; <code>engine/interpreter.py</code>): Traverses flow vines starting at <code>event.start</code>, <code>event.key</code>, <code>game.on_touch</code>, <code>ui.on_click</code>, <code>control.every</code>, and <code>N</code> ticks of <code>event.update</code>. Data inputs are lazily evaluated upstream with cycle detection and step-limit guards; evaluated values are stored in <code>vineValues</code> for live wire overlays.</p>
    <p><strong>Custom Node Packs</strong>: Load JSON packs via <em>+ Import Node Pack</em> or <code>registerNodePack(pack)</code>.</p>
    <p><strong>Custom Transpilers</strong>: Register via <code>registerTranspiler({ id, label, ext, transpile })</code> in <code>web/js/transpilers.js</code> or <code>SUPPORTED_TARGETS</code> in <code>engine/transpilers.py</code>. Full TypeScript interfaces are in <code>types/grapevine.d.ts</code>.</p>
  </div>

  <div class="doc-section">
    <h3>CLI &amp; Project Export</h3>
    <pre class="doc-code">python3 cli.py validate examples/coin_collector.gv
python3 cli.py run examples/coin_collector.gv --ticks 3 --trace
python3 cli.py transpile examples/coin_collector.gv --target unreal_cpp -o CoinCollector.cpp
python3 cli.py export-project examples/coin_collector.gv --target vscode_ext -o ./my-ext</pre>
  </div>
`;

export const TUTORIALS = [
  {
    id: "first_game",
    title: "Tutorial: 1-Minute Coin Game",
    steps: [
      "Click 'Examples...' and load 'Coin Collector (Game)' (or click + Bunch to start fresh).",
      "Click the 'Add Coin (+10)' bunch and change 'Add Amount' to 15 in the right Inspector.",
      "Press ▶ Run (F5) to test! Look at the green values on the wires and the Console output.",
      "Switch the target dropdown at top-right to Godot 4, Unreal Engine, or Roblox to see it convert!",
    ],
  },
  {
    id: "smart_wiring",
    title: "Tutorial: Build From Scratch",
    steps: [
      "Click 'New' in the top bar, then click 'When Game Starts' in the left palette.",
      "Drag a wire from its 'Do this' diamond onto empty canvas space to open Smart Suggestions.",
      "Pick 'Print Message' from the popup — it connects automatically!",
      "Click 'Export Project' to save a ready-to-run folder for your chosen engine.",
    ],
  },
];
