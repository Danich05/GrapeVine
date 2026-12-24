# GrapeVine 🍇

A visual, embeddable **node programming language** where every node (**Bunch**) is composed of configurable **Grapes** (flow ports, typed data ports, inline/exposed properties, and actions) wired together with **Vines**.

GrapeVine is designed to act as a **multi-purpose plugin language** for different hosts and engines—you design a graph once as a portable `.gv` file and **transpile** it directly to **Unity C#**, **C (C99)**, **Python**, **TypeScript**, **JavaScript**, or **Godot GDScript**.

---

## Core Concepts

| Concept | Meaning |
| --- | --- |
| **Vineyard** (`.gv`) | A complete GrapeVine program/graph file (`format: "grapevine/1.0"`). |
| **Bunch** (Node) | A container card on the canvas holding one or more Grapes. |
| **Grape** | A subunit inside a Bunch with its own `kind` (`flow`, `data`, `property`, `action`), `direction` (`in`, `out`, `local`), `dataType` (`flow`, `any`, `number`, `int`, `float`, `string`, `bool`, `vec3`), default `value`, and customizable `properties` (`min`, `max`, `step`, `unit`, `enum`, `color`, `description`, `exposed`, `readonly`, `required`, plus arbitrary custom key/value metadata). |
| **Vine** (Wire) | A directed edge connecting an output Grape to an input Grape. Flow grapes connect only to flow grapes; data grapes check type compatibility. |

Exposed `property` grapes automatically emit host-native inspector attributes—for example, `[Tooltip(...)]`, `[Range(min, max)]`, and `[SerializeField]` in **Unity C#**, or `@export_range(...)` in **Godot GDScript**.

---

## Launching the Desktop App

### Linux
Requires Python 3 with GTK3 + WebKit2 (`PyGObject`), which opens a native desktop window with native Open/Save/Export dialogs (falls back to your browser automatically if GTK3/WebKit2 are unavailable):

```bash
./grapevine
# or
python3 grapevine.py
```

### macOS
1. Make sure **Python 3** is installed (macOS will prompt for Command Line Tools if needed, or install from [python.org](https://www.python.org/downloads/)).
2. Double-click **`GrapeVine.command`** in Finder (if macOS warns about an unsigned file, right-click → **Open**), **or** run in Terminal:
   ```bash
   python3 grapevine.py
   ```
   It will start a local server and open GrapeVine Studio in Safari/Chrome.

### Any OS (Browser Mode)
```bash
python3 cli.py serve --port 8420
```

### Shortcuts Inside GrapeVine Studio
- **Drag from a Grape port** to another Bunch's compatible Grape port to connect a Vine.
- **Click any Grape row** inside a Bunch to inspect and edit all of its properties (and add custom metadata keys).
- **+ Bunch** (or right-click canvas) to create a blank **Custom Bunch** and add your own Grapes.
- **`F5`** — Run the built-in simulator and highlight visited Bunches & Vines.
- **`Ctrl+S`** — Save `.gv` file.
- **`Ctrl+Z` / `Ctrl+Y`** — Undo / Redo.
- **`Delete`** — Delete selected Bunch.

---

## CLI Usage

```bash
# Validate a .gv graph
python3 cli.py validate examples/unity_player_move.gv

# Run/simulate a .gv graph with 3 update ticks and trace output
python3 cli.py run examples/unity_player_move.gv --ticks 3 --trace

# Transpile to Unity C#
python3 cli.py transpile examples/unity_player_move.gv --target csharp -o PlayerMover.cs

# Transpile to C99, Python, TypeScript, JavaScript, or GDScript
python3 cli.py transpile examples/countdown_loop.gv --target c -o harvest.c
python3 cli.py transpile examples/score_branch.gv --target python -o score.py
python3 cli.py transpile examples/unity_player_move.gv --target gdscript -o player_mover.gd

# List supported targets
python3 cli.py list-targets
```

---

## Plugin & Extensibility

- **Custom Node Packs**: Click **+ Import Node Pack** in the left sidebar to load a JSON pack defining custom Bunch templates with custom Grapes and property schemas.
- **Custom Transpilers**: Register a new language target with `registerTranspiler({ id, label, extension, transpile })` in [`web/js/transpilers.js`](web/js/transpilers.js) or add a generator to `SUPPORTED_TARGETS` in [`engine/transpilers.py`](engine/transpilers.py).
- **TypeScript SDK Types**: Full type definitions for host/plugin integration live in [`types/grapevine.d.ts`](types/grapevine.d.ts).

---

## Running Tests

```bash
python3 -m unittest discover -s tests -v
```
