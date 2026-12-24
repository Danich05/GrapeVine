/**
 * Starter Vineyard examples demonstrating GrapeVine's bunch/grape/vine model
 * and multi-language transpilation (Unity C#, C, Python, TS, JS, GDScript).
 */

export const EXAMPLES = {
  coin_collector: {
    format: "grapevine/1.0",
    name: "Coin Collector Game",
    description: "Beginner game example: press Space to collect coins, add to score, and check if you win!",
    target: "csharp",
    metadata: {
      author: "GrapeVine",
      version: "1.0.0",
      tags: ["beginner", "game", "unity"],
      namespace: "Game.Coins",
      className: "CoinCollector",
      baseClass: "MonoBehaviour",
    },
    variables: [
      { id: "v_coins", name: "score", dataType: "int", defaultValue: 20, exposed: true, description: "Player score" },
    ],
    nodes: [
      {
        id: "c1", type: "event.key", title: "When Key Pressed", category: "Events", position: { x: 60, y: 110 },
        grapes: [
          { id: "cg1k", name: "key", label: "Key", kind: "property", direction: "local", dataType: "string", value: "Space", properties: { enum: ["Space", "W", "A", "S", "D", "Up", "Down", "Left", "Right", "Enter", "Escape"] } },
          { id: "cg1n", name: "next", label: "When pressed", kind: "flow", direction: "out", dataType: "flow", properties: {} },
        ],
      },
      {
        id: "c2", type: "var.change", title: "Add Coin (+10)", category: "Variables", position: { x: 320, y: 110 },
        grapes: [
          { id: "cg2in", name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "cg2out", name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "cg2v", name: "varName", label: "Variable", kind: "property", direction: "local", dataType: "string", value: "score", properties: {} },
          { id: "cg2a", name: "amount", label: "Add Amount", kind: "property", direction: "in", dataType: "float", value: 10, properties: { exposed: true } },
        ],
      },
      {
        id: "c3", type: "var.get", title: "Read Score", category: "Variables", position: { x: 320, y: 290 },
        grapes: [
          { id: "cg3n", name: "varName", label: "Variable", kind: "property", direction: "local", dataType: "string", value: "score", properties: {} },
          { id: "cg3v", name: "value", label: "Value", kind: "data", direction: "out", dataType: "any", properties: {} },
        ],
      },
      {
        id: "c4", type: "logic.compare", title: "Score >= 30?", category: "Logic", position: { x: 580, y: 280 },
        grapes: [
          { id: "cg4op", name: "op", label: "Check", kind: "property", direction: "local", dataType: "string", value: ">=", properties: { enum: ["==", "!=", "<", "<=", ">", ">="] } },
          { id: "cg4a", name: "a", label: "First", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
          { id: "cg4b", name: "b", label: "Second", kind: "data", direction: "in", dataType: "any", value: 30, properties: {} },
          { id: "cg4r", name: "result", label: "Is True?", kind: "data", direction: "out", dataType: "bool", properties: {} },
        ],
      },
      {
        id: "c5", type: "control.branch", title: "If / Else", category: "Control", position: { x: 600, y: 100 },
        grapes: [
          { id: "cg5in", name: "in", label: "Check", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "cg5c", name: "condition", label: "Condition", kind: "data", direction: "in", dataType: "bool", value: true, properties: {} },
          { id: "cg5t", name: "then", label: "If True", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#89d185" } },
          { id: "cg5e", name: "else", label: "If False", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#f14c4c" } },
        ],
      },
      {
        id: "c6", type: "io.log", title: "Win Message", category: "Output", position: { x: 880, y: 60 },
        grapes: [
          { id: "cg6in", name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "cg6out", name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "cg6m", name: "message", label: "Message", kind: "data", direction: "in", dataType: "any", value: "You Win! Enough coins collected!", properties: {} },
          { id: "cg6l", name: "level", label: "Type", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
      {
        id: "c7", type: "io.log", title: "Keep Going", category: "Output", position: { x: 880, y: 230 },
        grapes: [
          { id: "cg7in", name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "cg7out", name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "cg7m", name: "message", label: "Message", kind: "data", direction: "in", dataType: "any", value: "Collect more coins!", properties: {} },
          { id: "cg7l", name: "level", label: "Type", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
    ],
    vines: [
      { id: "cv1", from: { nodeId: "c1", grapeId: "cg1n" }, to: { nodeId: "c2", grapeId: "cg2in" }, kind: "flow" },
      { id: "cv2", from: { nodeId: "c2", grapeId: "cg2out" }, to: { nodeId: "c5", grapeId: "cg5in" }, kind: "flow" },
      { id: "cv3", from: { nodeId: "c3", grapeId: "cg3v" }, to: { nodeId: "c4", grapeId: "cg4a" }, kind: "data" },
      { id: "cv4", from: { nodeId: "c4", grapeId: "cg4r" }, to: { nodeId: "c5", grapeId: "cg5c" }, kind: "data" },
      { id: "cv5", from: { nodeId: "c5", grapeId: "cg5t" }, to: { nodeId: "c6", grapeId: "cg6in" }, kind: "flow" },
      { id: "cv6", from: { nodeId: "c5", grapeId: "cg5e" }, to: { nodeId: "c7", grapeId: "cg7in" }, kind: "flow" },
    ],
  },

  unity_player_move: {
    format: "grapevine/1.0",
    name: "Unity Player Mover",
    description: "Moves a Unity GameObject forward each frame using an exposed speed grape with Range(0, 20).",
    target: "csharp",
    metadata: {
      author: "GrapeVine",
      version: "1.0.0",
      tags: ["unity", "movement", "3d"],
      namespace: "Game.Player",
      className: "PlayerMover",
      baseClass: "MonoBehaviour",
    },
    variables: [
      {
        id: "var_name",
        name: "playerName",
        dataType: "string",
        defaultValue: "Vintner",
        exposed: true,
        description: "Display name logged on Start",
      },
    ],
    nodes: [
      {
        id: "n_start",
        type: "event.start",
        title: "On Start",
        category: "Events",
        position: { x: 80, y: 80 },
        grapes: [
          { id: "g_start_next", name: "next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
        ],
      },
      {
        id: "n_fmt",
        type: "string.format",
        title: "Format Welcome",
        category: "Strings",
        position: { x: 80, y: 200 },
        grapes: [
          { id: "g_fmt_tpl", name: "template", kind: "property", direction: "local", dataType: "string", value: "Ready, {a}!", properties: { description: "Greeting template" } },
          { id: "g_fmt_a", name: "a", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
          { id: "g_fmt_b", name: "b", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
          { id: "g_fmt_res", name: "result", kind: "data", direction: "out", dataType: "string", properties: {} },
        ],
      },
      {
        id: "n_get_name",
        type: "var.get",
        title: "Get Variable",
        category: "Values",
        position: { x: -180, y: 260 },
        grapes: [
          { id: "g_gn_name", name: "varName", kind: "property", direction: "local", dataType: "string", value: "playerName", properties: {} },
          { id: "g_gn_val", name: "value", kind: "data", direction: "out", dataType: "any", properties: {} },
        ],
      },
      {
        id: "n_log",
        type: "io.log",
        title: "Log Output",
        category: "I/O",
        position: { x: 390, y: 80 },
        grapes: [
          { id: "g_log_in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g_log_out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g_log_msg", name: "message", kind: "data", direction: "in", dataType: "any", value: "Ready!", properties: {} },
          { id: "g_log_lvl", name: "level", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
      {
        id: "n_update",
        type: "event.update",
        title: "On Update",
        category: "Events",
        position: { x: 80, y: 410 },
        grapes: [
          { id: "g_upd_next", name: "next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g_upd_delta", name: "delta", kind: "data", direction: "out", dataType: "float", value: 0.016, properties: { unit: "s" } },
        ],
      },
      {
        id: "n_dir",
        type: "value.vec3",
        title: "Forward Vector",
        category: "Values",
        position: { x: 80, y: 550 },
        grapes: [
          { id: "g_dir_val", name: "value", kind: "property", direction: "out", dataType: "vec3", value: { x: 0, y: 0, z: 1 }, properties: { exposed: true, description: "Forward axis" } },
        ],
      },
      {
        id: "n_move",
        type: "unity.transform_move",
        title: "Move Transform",
        category: "Unity",
        position: { x: 390, y: 410 },
        grapes: [
          { id: "g_mv_in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g_mv_out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g_mv_dir", name: "direction", kind: "data", direction: "in", dataType: "vec3", value: { x: 0, y: 0, z: 1 }, properties: {} },
          { id: "g_mv_speed", name: "speed", kind: "property", direction: "in", dataType: "float", value: 6.5, properties: { exposed: true, min: 0, max: 20, step: 0.5, unit: "m/s", description: "Player movement speed" } },
          { id: "g_mv_delta", name: "delta", kind: "data", direction: "in", dataType: "float", value: 0.016, properties: { unit: "s" } },
        ],
      },
    ],
    vines: [
      { id: "v1", from: { nodeId: "n_start", grapeId: "g_start_next" }, to: { nodeId: "n_log", grapeId: "g_log_in" }, kind: "flow" },
      { id: "v2", from: { nodeId: "n_get_name", grapeId: "g_gn_val" }, to: { nodeId: "n_fmt", grapeId: "g_fmt_a" }, kind: "data" },
      { id: "v3", from: { nodeId: "n_fmt", grapeId: "g_fmt_res" }, to: { nodeId: "n_log", grapeId: "g_log_msg" }, kind: "data" },
      { id: "v4", from: { nodeId: "n_update", grapeId: "g_upd_next" }, to: { nodeId: "n_move", grapeId: "g_mv_in" }, kind: "flow" },
      { id: "v5", from: { nodeId: "n_update", grapeId: "g_upd_delta" }, to: { nodeId: "n_move", grapeId: "g_mv_delta" }, kind: "data" },
      { id: "v6", from: { nodeId: "n_dir", grapeId: "g_dir_val" }, to: { nodeId: "n_move", grapeId: "g_mv_dir" }, kind: "data" },
    ],
  },

  score_branch: {
    format: "grapevine/1.0",
    name: "Score & Branch",
    description: "Adds bonus points to a score variable and branches based on threshold.",
    target: "python",
    metadata: { author: "GrapeVine", version: "1.0.0", className: "ScoreEvaluator", namespace: "Game.Logic", baseClass: "MonoBehaviour" },
    variables: [
      { id: "v_score", name: "score", dataType: "int", defaultValue: 85, exposed: true },
    ],
    nodes: [
      {
        id: "s1", type: "event.start", title: "On Start", category: "Events", position: { x: 60, y: 120 },
        grapes: [{ id: "g1", name: "next", kind: "flow", direction: "out", dataType: "flow", properties: {} }],
      },
      {
        id: "s2", type: "var.get", title: "Get score", category: "Values", position: { x: 40, y: 260 },
        grapes: [
          { id: "g2a", name: "varName", kind: "property", direction: "local", dataType: "string", value: "score", properties: {} },
          { id: "g2b", name: "value", kind: "data", direction: "out", dataType: "any", properties: {} },
        ],
      },
      {
        id: "s3", type: "math.binary", title: "Add Bonus", category: "Math", position: { x: 290, y: 260 },
        grapes: [
          { id: "g3op", name: "op", kind: "property", direction: "local", dataType: "string", value: "+", properties: { enum: ["+", "-", "*", "/", "%", "^"] } },
          { id: "g3a", name: "a", kind: "data", direction: "in", dataType: "float", value: 0, properties: {} },
          { id: "g3b", name: "b", kind: "data", direction: "in", dataType: "float", value: 20, properties: {} },
          { id: "g3r", name: "result", kind: "data", direction: "out", dataType: "float", properties: {} },
        ],
      },
      {
        id: "s4", type: "var.set", title: "Set score", category: "Values", position: { x: 300, y: 100 },
        grapes: [
          { id: "g4in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g4out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g4n", name: "varName", kind: "property", direction: "local", dataType: "string", value: "score", properties: {} },
          { id: "g4v", name: "value", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
        ],
      },
      {
        id: "s5", type: "logic.compare", title: "Is High Score?", category: "Logic", position: { x: 560, y: 290 },
        grapes: [
          { id: "g5op", name: "op", kind: "property", direction: "local", dataType: "string", value: ">=", properties: { enum: ["==", "!=", "<", "<=", ">", ">="] } },
          { id: "g5a", name: "a", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
          { id: "g5b", name: "b", kind: "data", direction: "in", dataType: "any", value: 100, properties: {} },
          { id: "g5r", name: "result", kind: "data", direction: "out", dataType: "bool", properties: {} },
        ],
      },
      {
        id: "s6", type: "control.branch", title: "Branch (If)", category: "Control", position: { x: 590, y: 100 },
        grapes: [
          { id: "g6in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g6c", name: "condition", kind: "data", direction: "in", dataType: "bool", value: true, properties: {} },
          { id: "g6t", name: "then", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#4ade80" } },
          { id: "g6e", name: "else", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#fb7185" } },
        ],
      },
      {
        id: "s7", type: "io.log", title: "Win Log", category: "I/O", position: { x: 870, y: 60 },
        grapes: [
          { id: "g7in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g7out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g7m", name: "message", kind: "data", direction: "in", dataType: "any", value: "New high score!", properties: {} },
          { id: "g7l", name: "level", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
      {
        id: "s8", type: "io.log", title: "Retry Log", category: "I/O", position: { x: 870, y: 240 },
        grapes: [
          { id: "g8in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "g8out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "g8m", name: "message", kind: "data", direction: "in", dataType: "any", value: "Keep trying!", properties: {} },
          { id: "g8l", name: "level", kind: "property", direction: "local", dataType: "string", value: "warn", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
    ],
    vines: [
      { id: "sv1", from: { nodeId: "s1", grapeId: "g1" }, to: { nodeId: "s4", grapeId: "g4in" }, kind: "flow" },
      { id: "sv2", from: { nodeId: "s2", grapeId: "g2b" }, to: { nodeId: "s3", grapeId: "g3a" }, kind: "data" },
      { id: "sv3", from: { nodeId: "s3", grapeId: "g3r" }, to: { nodeId: "s4", grapeId: "g4v" }, kind: "data" },
      { id: "sv4", from: { nodeId: "s4", grapeId: "g4out" }, to: { nodeId: "s6", grapeId: "g6in" }, kind: "flow" },
      { id: "sv5", from: { nodeId: "s2", grapeId: "g2b" }, to: { nodeId: "s5", grapeId: "g5a" }, kind: "data" },
      { id: "sv6", from: { nodeId: "s5", grapeId: "g5r" }, to: { nodeId: "s6", grapeId: "g6c" }, kind: "data" },
      { id: "sv7", from: { nodeId: "s6", grapeId: "g6t" }, to: { nodeId: "s7", grapeId: "g7in" }, kind: "flow" },
      { id: "sv8", from: { nodeId: "s6", grapeId: "g6e" }, to: { nodeId: "s8", grapeId: "g8in" }, kind: "flow" },
    ],
  },

  countdown_loop: {
    format: "grapevine/1.0",
    name: "Harvest Loop",
    description: "Loops through grape bunches and logs each harvest step.",
    target: "c",
    metadata: { author: "GrapeVine", version: "1.0.0", className: "HarvestLoop", namespace: "GrapeVine.Demo", baseClass: "MonoBehaviour" },
    variables: [],
    nodes: [
      {
        id: "l1", type: "event.start", title: "On Start", category: "Events", position: { x: 80, y: 120 },
        grapes: [{ id: "lg1", name: "next", kind: "flow", direction: "out", dataType: "flow", properties: {} }],
      },
      {
        id: "l2", type: "control.loop", title: "For Loop", category: "Control", position: { x: 320, y: 120 },
        grapes: [
          { id: "lg2in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "lg2s", name: "start", kind: "property", direction: "in", dataType: "int", value: 1, properties: { exposed: true } },
          { id: "lg2e", name: "end", kind: "property", direction: "in", dataType: "int", value: 5, properties: { exposed: true } },
          { id: "lg2st", name: "step", kind: "property", direction: "in", dataType: "int", value: 1, properties: { exposed: true } },
          { id: "lg2b", name: "body", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#fbbf24" } },
          { id: "lg2i", name: "index", kind: "data", direction: "out", dataType: "int", properties: {} },
          { id: "lg2c", name: "completed", kind: "flow", direction: "out", dataType: "flow", properties: {} },
        ],
      },
      {
        id: "l3", type: "string.format", title: "Format Step", category: "Strings", position: { x: 610, y: 260 },
        grapes: [
          { id: "lg3t", name: "template", kind: "property", direction: "local", dataType: "string", value: "Harvested bunch #{a}", properties: {} },
          { id: "lg3a", name: "a", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
          { id: "lg3b", name: "b", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
          { id: "lg3r", name: "result", kind: "data", direction: "out", dataType: "string", properties: {} },
        ],
      },
      {
        id: "l4", type: "io.log", title: "Log Step", category: "I/O", position: { x: 650, y: 80 },
        grapes: [
          { id: "lg4in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "lg4out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "lg4m", name: "message", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
          { id: "lg4l", name: "level", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
      {
        id: "l5", type: "io.log", title: "Done Log", category: "I/O", position: { x: 920, y: 180 },
        grapes: [
          { id: "lg5in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "lg5out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "lg5m", name: "message", kind: "data", direction: "in", dataType: "any", value: "Harvest complete!", properties: {} },
          { id: "lg5l", name: "level", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
    ],
    vines: [
      { id: "lv1", from: { nodeId: "l1", grapeId: "lg1" }, to: { nodeId: "l2", grapeId: "lg2in" }, kind: "flow" },
      { id: "lv2", from: { nodeId: "l2", grapeId: "lg2b" }, to: { nodeId: "l4", grapeId: "lg4in" }, kind: "flow" },
      { id: "lv3", from: { nodeId: "l2", grapeId: "lg2i" }, to: { nodeId: "l3", grapeId: "lg3a" }, kind: "data" },
      { id: "lv4", from: { nodeId: "l3", grapeId: "lg3r" }, to: { nodeId: "l4", grapeId: "lg4m" }, kind: "data" },
      { id: "lv5", from: { nodeId: "l2", grapeId: "lg2c" }, to: { nodeId: "l5", grapeId: "lg5in" }, kind: "flow" },
    ],
  },

  hello_world: {
    format: "grapevine/1.0",
    name: "Hello GrapeVine",
    description: "Minimal Vineyard connecting Start → Format → Log.",
    target: "csharp",
    metadata: { author: "GrapeVine", version: "1.0.0", className: "HelloGrapeVine", namespace: "GrapeVine.Demo", baseClass: "MonoBehaviour" },
    variables: [],
    nodes: [
      {
        id: "h1", type: "event.start", title: "On Start", category: "Events", position: { x: 100, y: 140 },
        grapes: [{ id: "hg1", name: "next", kind: "flow", direction: "out", dataType: "flow", properties: {} }],
      },
      {
        id: "h2", type: "value.string", title: "Greeting Grape", category: "Values", position: { x: 100, y: 280 },
        grapes: [{ id: "hg2", name: "value", kind: "property", direction: "out", dataType: "string", value: "Hello from GrapeVine!", properties: { exposed: true } }],
      },
      {
        id: "h3", type: "io.log", title: "Log Output", category: "I/O", position: { x: 430, y: 160 },
        grapes: [
          { id: "hg3in", name: "in", kind: "flow", direction: "in", dataType: "flow", properties: {} },
          { id: "hg3out", name: "out", kind: "flow", direction: "out", dataType: "flow", properties: {} },
          { id: "hg3m", name: "message", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
          { id: "hg3l", name: "level", kind: "property", direction: "local", dataType: "string", value: "info", properties: { enum: ["info", "warn", "error"] } },
        ],
      },
    ],
    vines: [
      { id: "hv1", from: { nodeId: "h1", grapeId: "hg1" }, to: { nodeId: "h3", grapeId: "hg3in" }, kind: "flow" },
      { id: "hv2", from: { nodeId: "h2", grapeId: "hg2" }, to: { nodeId: "h3", grapeId: "hg3m" }, kind: "data" },
    ],
  },
};
