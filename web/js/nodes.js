/**
 * Built-in Bunch (Node) templates and Node Pack plugin registry.
 * Designed to be beginner-friendly with plain-English titles, descriptions,
 * and friendly grape labels while keeping stable internal type/name IDs.
 */

import { uid, defaultValueForType } from "./types.js";

export const CATEGORY_ORDER = [
  "Events",
  "Values",
  "Variables",
  "Control",
  "Math",
  "Logic",
  "Text",
  "Game / Engine",
  "Inventory",
  "App / UI",
  "Data & Web",
  "Output",
  "Custom",
];

export const CATEGORY_ACCENTS = {
  Events: "#c586c0",
  Values: "#4ec9b0",
  Variables: "#4fc1ff",
  Control: "#cca700",
  Math: "#89d185",
  Logic: "#f14c4c",
  Text: "#ce9178",
  "Game / Engine": "#569cd6",
  Inventory: "#d7ba7d",
  "App / UI": "#9cdcfe",
  "Data & Web": "#b5cea8",
  Output: "#dcdcaa",
  Custom: "#9d9d9d",
};

export const BUILTIN_TEMPLATES = [
  // Events
  {
    type: "event.start",
    title: "When Game Starts",
    category: "Events",
    description: "Runs once right when your game or program starts.",
    grapes: [
      {
        name: "next",
        label: "Do this",
        kind: "flow",
        direction: "out",
        dataType: "flow",
        properties: { description: "Connect to the first action you want to run" },
      },
    ],
  },
  {
    type: "event.update",
    title: "Every Frame",
    category: "Events",
    description: "Runs repeatedly every frame (great for movement & animations).",
    grapes: [
      {
        name: "next",
        label: "Do this",
        kind: "flow",
        direction: "out",
        dataType: "flow",
        properties: { description: "Runs every frame" },
      },
      {
        name: "delta",
        label: "Frame Time",
        kind: "data",
        direction: "out",
        dataType: "float",
        value: 0.016,
        properties: { unit: "s", description: "Seconds since the last frame" },
      },
    ],
  },
  {
    type: "event.key",
    title: "When Key Pressed",
    category: "Events",
    description: "Runs when the player presses a keyboard key.",
    grapes: [
      {
        name: "key",
        label: "Key",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "Space",
        properties: {
          enum: ["Space", "W", "A", "S", "D", "Up", "Down", "Left", "Right", "Enter", "Escape"],
          description: "Keyboard key to listen for",
        },
      },
      {
        name: "next",
        label: "When pressed",
        kind: "flow",
        direction: "out",
        dataType: "flow",
        properties: { description: "Runs when the key is pressed" },
      },
    ],
  },

  // Values
  {
    type: "value.number",
    title: "Number",
    category: "Values",
    description: "A number you can wire into math, speed, or counters.",
    grapes: [
      {
        name: "value",
        label: "Number",
        kind: "property",
        direction: "out",
        dataType: "float",
        value: 10,
        properties: { exposed: true, step: 1, description: "Any number (e.g. 10 or 3.5)" },
      },
    ],
  },
  {
    type: "value.string",
    title: "Text",
    category: "Values",
    description: "A piece of text like a player name or message.",
    grapes: [
      {
        name: "value",
        label: "Text",
        kind: "property",
        direction: "out",
        dataType: "string",
        value: "Hello!",
        properties: { exposed: true, description: "Text value" },
      },
    ],
  },
  {
    type: "value.bool",
    title: "True / False",
    category: "Values",
    description: "A simple Yes (true) or No (false) switch.",
    grapes: [
      {
        name: "value",
        label: "Is True?",
        kind: "property",
        direction: "out",
        dataType: "bool",
        value: true,
        properties: { exposed: true, description: "Checked = true, Unchecked = false" },
      },
    ],
  },
  {
    type: "value.vec3",
    title: "3D Direction / Position",
    category: "Values",
    description: "An (X, Y, Z) coordinate or direction in 3D space.",
    grapes: [
      {
        name: "value",
        label: "X, Y, Z",
        kind: "property",
        direction: "out",
        dataType: "vec3",
        value: { x: 0, y: 0, z: 1 },
        properties: { exposed: true, description: "3D vector (X, Y, Z)" },
      },
    ],
  },

  // Variables
  {
    type: "var.get",
    title: "Read Variable",
    category: "Variables",
    description: "Gets the current value of a saved variable (like score or health).",
    grapes: [
      {
        name: "varName",
        label: "Variable",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "score",
        properties: { description: "Name of the variable to read" },
      },
      {
        name: "value",
        label: "Value",
        kind: "data",
        direction: "out",
        dataType: "any",
        properties: { description: "Current stored value" },
      },
    ],
  },
  {
    type: "var.set",
    title: "Set Variable",
    category: "Variables",
    description: "Saves a new value into a variable (like score = 100).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "varName",
        label: "Variable",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "score",
        properties: { description: "Name of the variable to update" },
      },
      {
        name: "value",
        label: "New Value",
        kind: "data",
        direction: "in",
        dataType: "any",
        value: 0,
        properties: { description: "Value to store" },
      },
    ],
  },
  {
    type: "var.change",
    title: "Change Variable By",
    category: "Variables",
    description: "Adds (or subtracts) an amount from a number variable—great for scores!",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "varName",
        label: "Variable",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "score",
        properties: { description: "Variable to add to" },
      },
      {
        name: "amount",
        label: "Add Amount",
        kind: "property",
        direction: "in",
        dataType: "float",
        value: 1,
        properties: { exposed: true, step: 1, description: "Amount to add (use negative to subtract)" },
      },
    ],
  },

  // Control
  {
    type: "control.branch",
    title: "If / Else",
    category: "Control",
    description: "Checks a True/False condition and takes one of two paths.",
    grapes: [
      { name: "in", label: "Check", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      {
        name: "condition",
        label: "Condition",
        kind: "data",
        direction: "in",
        dataType: "bool",
        value: true,
        properties: { description: "Wire a Compare or True/False grape here" },
      },
      { name: "then", label: "If True", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#89d185" } },
      { name: "else", label: "If False", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#f14c4c" } },
    ],
  },
  {
    type: "control.loop",
    title: "Repeat (Loop)",
    category: "Control",
    description: "Repeats an action from Start up to End (counting by Step).",
    grapes: [
      { name: "in", label: "Start Loop", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "start", label: "From", kind: "property", direction: "in", dataType: "int", value: 1, properties: { exposed: true } },
      { name: "end", label: "To (before)", kind: "property", direction: "in", dataType: "int", value: 5, properties: { exposed: true } },
      { name: "step", label: "Count By", kind: "property", direction: "in", dataType: "int", value: 1, properties: { exposed: true } },
      { name: "body", label: "Each Time", kind: "flow", direction: "out", dataType: "flow", properties: { color: "#cca700" } },
      { name: "index", label: "Count #", kind: "data", direction: "out", dataType: "int", properties: { description: "Current loop number" } },
      { name: "completed", label: "When Done", kind: "flow", direction: "out", dataType: "flow", properties: {} },
    ],
  },
  {
    type: "control.sequence",
    title: "Do In Order",
    category: "Control",
    description: "Runs Step 1 first, then runs Step 2 right after.",
    grapes: [
      { name: "in", label: "Start", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "then_1", label: "Step 1", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "then_2", label: "Step 2", kind: "flow", direction: "out", dataType: "flow", properties: {} },
    ],
  },
  {
    type: "control.wait",
    title: "Wait (Delay)",
    category: "Control",
    description: "Pauses for a number of seconds before continuing.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      {
        name: "seconds",
        label: "Seconds",
        kind: "property",
        direction: "in",
        dataType: "float",
        value: 1,
        properties: { exposed: true, min: 0, step: 0.1, unit: "s", description: "How long to wait" },
      },
      { name: "out", label: "After Wait", kind: "flow", direction: "out", dataType: "flow", properties: {} },
    ],
  },
  {
    type: "control.every",
    title: "Every X Seconds",
    category: "Control",
    description: "Repeats an action on a timer (great for spawning enemies or clocks).",
    grapes: [
      {
        name: "interval",
        label: "Every (sec)",
        kind: "property",
        direction: "local",
        dataType: "float",
        value: 2,
        properties: { min: 0.1, step: 0.5, unit: "s", description: "Seconds between repeats" },
      },
      { name: "next", label: "Each Time", kind: "flow", direction: "out", dataType: "flow", properties: {} },
    ],
  },

  // Math
  {
    type: "math.binary",
    title: "Calculate (+ - × ÷)",
    category: "Math",
    description: "Does basic math on two numbers.",
    grapes: [
      {
        name: "op",
        label: "Operation",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "+",
        properties: { enum: ["+", "-", "*", "/", "%", "^"], description: "Math operation" },
      },
      { name: "a", label: "First", kind: "data", direction: "in", dataType: "float", value: 0, properties: {} },
      { name: "b", label: "Second", kind: "data", direction: "in", dataType: "float", value: 1, properties: {} },
      { name: "result", label: "Answer", kind: "data", direction: "out", dataType: "float", properties: {} },
    ],
  },
  {
    type: "math.random",
    title: "Random Number",
    category: "Math",
    description: "Picks a random number between Min and Max (great for dice, loot, spawns).",
    grapes: [
      { name: "min", label: "Min", kind: "property", direction: "in", dataType: "float", value: 1, properties: { exposed: true } },
      { name: "max", label: "Max", kind: "property", direction: "in", dataType: "float", value: 10, properties: { exposed: true } },
      { name: "whole", label: "Whole # Only", kind: "property", direction: "local", dataType: "bool", value: true, properties: { description: "Round to whole integers" } },
      { name: "result", label: "Random #", kind: "data", direction: "out", dataType: "float", properties: {} },
    ],
  },
  {
    type: "math.clamp",
    title: "Keep In Range",
    category: "Math",
    description: "Keeps a number from going below Min or above Max (e.g. health 0..100).",
    grapes: [
      { name: "value", label: "Number", kind: "data", direction: "in", dataType: "float", value: 0, properties: {} },
      { name: "min", label: "Lowest", kind: "property", direction: "in", dataType: "float", value: 0, properties: { exposed: true } },
      { name: "max", label: "Highest", kind: "property", direction: "in", dataType: "float", value: 100, properties: { exposed: true } },
      { name: "result", label: "Result", kind: "data", direction: "out", dataType: "float", properties: {} },
    ],
  },
  {
    type: "math.round",
    title: "Round Number",
    category: "Math",
    description: "Rounds a decimal number to the nearest whole number.",
    grapes: [
      { name: "value", label: "Number", kind: "data", direction: "in", dataType: "float", value: 0, properties: {} },
      { name: "result", label: "Whole #", kind: "data", direction: "out", dataType: "int", properties: {} },
    ],
  },
  {
    type: "math.lerp",
    title: "Smooth Blend (Lerp)",
    category: "Math",
    description: "Smoothly blends between A and B using a 0..1 slider.",
    grapes: [
      { name: "a", label: "From A", kind: "data", direction: "in", dataType: "float", value: 0, properties: {} },
      { name: "b", label: "To B", kind: "data", direction: "in", dataType: "float", value: 10, properties: {} },
      {
        name: "t",
        label: "Blend (0-1)",
        kind: "property",
        direction: "in",
        dataType: "float",
        value: 0.5,
        properties: { exposed: true, min: 0, max: 1, step: 0.05 },
      },
      { name: "result", label: "Blended", kind: "data", direction: "out", dataType: "float", properties: {} },
    ],
  },

  // Logic
  {
    type: "logic.compare",
    title: "Compare Two Values",
    category: "Logic",
    description: "Checks if A equals, is bigger than, or is smaller than B.",
    grapes: [
      {
        name: "op",
        label: "Check",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: ">=",
        properties: { enum: ["==", "!=", "<", "<=", ">", ">="], description: "Comparison" },
      },
      { name: "a", label: "First", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
      { name: "b", label: "Second", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
      { name: "result", label: "Is True?", kind: "data", direction: "out", dataType: "bool", properties: {} },
    ],
  },
  {
    type: "logic.gate",
    title: "Both / Either / Not",
    category: "Logic",
    description: "Combines two True/False checks (AND, OR, or flips with NOT).",
    grapes: [
      {
        name: "op",
        label: "Rule",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "AND",
        properties: { enum: ["AND", "OR", "NOT"], description: "Logical rule" },
      },
      { name: "a", label: "First", kind: "data", direction: "in", dataType: "bool", value: false, properties: {} },
      { name: "b", label: "Second", kind: "data", direction: "in", dataType: "bool", value: false, properties: {} },
      { name: "result", label: "Is True?", kind: "data", direction: "out", dataType: "bool", properties: {} },
    ],
  },

  // Text
  {
    type: "string.concat",
    title: "Join Text",
    category: "Text",
    description: "Sticks two pieces of text (or numbers) together.",
    grapes: [
      { name: "a", label: "First", kind: "data", direction: "in", dataType: "string", value: "Hello ", properties: {} },
      { name: "b", label: "Second", kind: "data", direction: "in", dataType: "string", value: "World", properties: {} },
      { name: "separator", label: "Between", kind: "property", direction: "local", dataType: "string", value: "", properties: {} },
      { name: "result", label: "Joined", kind: "data", direction: "out", dataType: "string", properties: {} },
    ],
  },
  {
    type: "string.format",
    title: "Build Message",
    category: "Text",
    description: "Puts {a} and {b} values inside a sentence template.",
    grapes: [
      {
        name: "template",
        label: "Sentence",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "Score: {a}",
        properties: { description: "Use {a} and {b} where values should go" },
      },
      { name: "a", label: "Value {a}", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
      { name: "b", label: "Value {b}", kind: "data", direction: "in", dataType: "any", value: "", properties: {} },
      { name: "result", label: "Message", kind: "data", direction: "out", dataType: "string", properties: {} },
    ],
  },

  // Game / Engine
  {
    type: "unity.transform_move",
    title: "Move Object",
    category: "Game / Engine",
    description: "Moves the character or object along a direction at a set speed.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "direction",
        label: "Direction",
        kind: "data",
        direction: "in",
        dataType: "vec3",
        value: { x: 0, y: 0, z: 1 },
        properties: { description: "Which way to move (X, Y, Z)" },
      },
      {
        name: "speed",
        label: "Speed",
        kind: "property",
        direction: "in",
        dataType: "float",
        value: 5,
        properties: { exposed: true, min: 0, max: 50, step: 0.5, unit: "m/s", description: "Movement speed" },
      },
      {
        name: "delta",
        label: "Frame Time",
        kind: "data",
        direction: "in",
        dataType: "float",
        value: 0.016,
        properties: { unit: "s", description: "Connect Frame Time from Every Frame" },
      },
    ],
  },
  {
    type: "unity.transform_rotate",
    title: "Spin / Rotate",
    category: "Game / Engine",
    description: "Rotates the character or object smoothly.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "axis",
        label: "Spin Speed",
        kind: "property",
        direction: "in",
        dataType: "vec3",
        value: { x: 0, y: 90, z: 0 },
        properties: { exposed: true, unit: "deg/s", description: "Degrees per second around X, Y, Z" },
      },
      {
        name: "delta",
        label: "Frame Time",
        kind: "data",
        direction: "in",
        dataType: "float",
        value: 0.016,
        properties: { unit: "s" },
      },
    ],
  },
  {
    type: "unity.set_position",
    title: "Teleport / Set Position",
    category: "Game / Engine",
    description: "Moves an object directly to an (X, Y, Z) position.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "position",
        label: "Position",
        kind: "property",
        direction: "in",
        dataType: "vec3",
        value: { x: 0, y: 1, z: 0 },
        properties: { exposed: true, description: "Target X, Y, Z coordinates" },
      },
    ],
  },
  {
    type: "game.on_touch",
    title: "When Touching Object",
    category: "Game / Engine",
    description: "Runs when your player touches another object (like a Coin or Wall).",
    grapes: [
      { name: "tag", label: "Object Tag", kind: "property", direction: "local", dataType: "string", value: "Coin", properties: { description: "Tag/name of object to detect" } },
      { name: "next", label: "When touched", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "otherName", label: "Touched Name", kind: "data", direction: "out", dataType: "string", value: "Coin", properties: {} },
    ],
  },
  {
    type: "game.damage",
    title: "Take Damage",
    category: "Game / Engine",
    description: "Subtracts damage from a health variable (won't go below 0).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "varName", label: "Health Var", kind: "property", direction: "local", dataType: "string", value: "health", properties: {} },
      { name: "amount", label: "Damage", kind: "property", direction: "in", dataType: "float", value: 10, properties: { exposed: true, min: 0 } },
    ],
  },
  {
    type: "game.heal",
    title: "Heal",
    category: "Game / Engine",
    description: "Adds health back up to a Max Health limit.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "varName", label: "Health Var", kind: "property", direction: "local", dataType: "string", value: "health", properties: {} },
      { name: "amount", label: "Heal Amount", kind: "property", direction: "in", dataType: "float", value: 20, properties: { exposed: true, min: 0 } },
      { name: "maxHealth", label: "Max Health", kind: "property", direction: "local", dataType: "float", value: 100, properties: { min: 1 } },
    ],
  },
  {
    type: "game.play_sound",
    title: "Play Sound",
    category: "Game / Engine",
    description: "Plays a sound effect (jump, coin, explosion).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "soundName", label: "Sound", kind: "property", direction: "local", dataType: "string", value: "coin_pickup", properties: {} },
      { name: "volume", label: "Volume", kind: "property", direction: "local", dataType: "float", value: 1.0, properties: { min: 0, max: 1, step: 0.1 } },
    ],
  },
  {
    type: "game.spawn_fx",
    title: "Show Effect (Particles)",
    category: "Game / Engine",
    description: "Spawns a visual effect like sparkles or smoke at a position.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "effectName", label: "Effect", kind: "property", direction: "local", dataType: "string", value: "Sparkles", properties: {} },
      { name: "position", label: "Where", kind: "property", direction: "in", dataType: "vec3", value: { x: 0, y: 0, z: 0 }, properties: { exposed: true } },
    ],
  },

  // Inventory
  {
    type: "list.add",
    title: "Add to Inventory",
    category: "Inventory",
    description: "Puts an item (like 'Sword' or 'Key') into a list or backpack.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "listName", label: "Backpack", kind: "property", direction: "local", dataType: "string", value: "inventory", properties: {} },
      { name: "item", label: "Item Name", kind: "data", direction: "in", dataType: "string", value: "Gold Key", properties: {} },
    ],
  },
  {
    type: "list.has",
    title: "Has Item?",
    category: "Inventory",
    description: "Checks if an item is inside your inventory/list (True or False).",
    grapes: [
      { name: "listName", label: "Backpack", kind: "property", direction: "local", dataType: "string", value: "inventory", properties: {} },
      { name: "item", label: "Item Name", kind: "data", direction: "in", dataType: "string", value: "Gold Key", properties: {} },
      { name: "result", label: "Has It?", kind: "data", direction: "out", dataType: "bool", properties: {} },
    ],
  },
  {
    type: "list.remove",
    title: "Remove Item",
    category: "Inventory",
    description: "Removes an item from your inventory/list.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "listName", label: "Backpack", kind: "property", direction: "local", dataType: "string", value: "inventory", properties: {} },
      { name: "item", label: "Item Name", kind: "data", direction: "in", dataType: "string", value: "Gold Key", properties: {} },
    ],
  },

  // App / UI
  {
    type: "ui.on_click",
    title: "When Button Clicked",
    category: "App / UI",
    description: "Runs when the user clicks a UI button.",
    grapes: [
      { name: "buttonId", label: "Button Name", kind: "property", direction: "local", dataType: "string", value: "PlayButton", properties: {} },
      { name: "next", label: "When clicked", kind: "flow", direction: "out", dataType: "flow", properties: {} },
    ],
  },
  {
    type: "ui.set_text",
    title: "Change Label Text",
    category: "App / UI",
    description: "Updates text on screen (like a score display or title).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "labelId", label: "Label Name", kind: "property", direction: "local", dataType: "string", value: "ScoreLabel", properties: {} },
      { name: "text", label: "New Text", kind: "data", direction: "in", dataType: "any", value: "Score: 100", properties: {} },
    ],
  },
  {
    type: "ui.popup",
    title: "Show Popup",
    category: "App / UI",
    description: "Shows a popup alert or message dialog to the user.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "title", label: "Title", kind: "property", direction: "local", dataType: "string", value: "Notice", properties: {} },
      { name: "message", label: "Message", kind: "data", direction: "in", dataType: "any", value: "Level Complete!", properties: {} },
    ],
  },

  // Data & Web
  {
    type: "data.save",
    title: "Save Data",
    category: "Data & Web",
    description: "Saves a value (like highScore) so it's remembered later.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "key", label: "Save Key", kind: "property", direction: "local", dataType: "string", value: "highScore", properties: {} },
      { name: "value", label: "Value", kind: "data", direction: "in", dataType: "any", value: 0, properties: {} },
    ],
  },
  {
    type: "data.load",
    title: "Load Data",
    category: "Data & Web",
    description: "Loads a previously saved value (or uses Fallback if not saved yet).",
    grapes: [
      { name: "key", label: "Save Key", kind: "property", direction: "local", dataType: "string", value: "highScore", properties: {} },
      { name: "fallback", label: "If Empty", kind: "property", direction: "in", dataType: "any", value: 0, properties: {} },
      { name: "value", label: "Loaded Value", kind: "data", direction: "out", dataType: "any", properties: {} },
    ],
  },
  {
    type: "net.fetch",
    title: "Get Data from Website",
    category: "Data & Web",
    description: "Fetches text/JSON from a web URL (great for weather, quotes, APIs).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "When Done", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "url", label: "Website URL", kind: "property", direction: "local", dataType: "string", value: "https://api.example.com/data", properties: {} },
      { name: "response", label: "Result Text", kind: "data", direction: "out", dataType: "string", value: "", properties: {} },
    ],
  },

  // Output
  {
    type: "io.log",
    title: "Print Message",
    category: "Output",
    description: "Shows a message in the Console (great for testing & debugging).",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      { name: "message", label: "Message", kind: "data", direction: "in", dataType: "any", value: "Hello!", properties: {} },
      {
        name: "level",
        label: "Type",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "info",
        properties: { enum: ["info", "warn", "error"] },
      },
    ],
  },

  // Custom
  {
    type: "custom.bunch",
    title: "Custom Bunch",
    category: "Custom",
    description: "A blank bunch — add your own grapes and properties in the Inspector.",
    grapes: [
      { name: "in", label: "Do", kind: "flow", direction: "in", dataType: "flow", properties: {} },
      { name: "out", label: "Next", kind: "flow", direction: "out", dataType: "flow", properties: {} },
      {
        name: "label",
        label: "Note",
        kind: "property",
        direction: "local",
        dataType: "string",
        value: "MyStep",
        properties: { exposed: false, description: "Custom label" },
      },
    ],
  },
];

const customTemplates = [];

export function getAllTemplates() {
  return [...BUILTIN_TEMPLATES, ...customTemplates];
}

export function findTemplate(type) {
  return getAllTemplates().find((t) => t.type === type) || null;
}

export function registerNodePack(pack) {
  if (!pack || !Array.isArray(pack.nodes)) {
    throw new Error("Invalid node pack: expected an object with a `nodes` array.");
  }
  let added = 0;
  for (const tpl of pack.nodes) {
    if (!tpl.type || !tpl.title || !Array.isArray(tpl.grapes)) continue;
    const idx = customTemplates.findIndex((t) => t.type === tpl.type);
    const normalized = {
      type: tpl.type,
      title: tpl.title,
      category: tpl.category || "Custom",
      description: tpl.description || "",
      accent: tpl.accent,
      grapes: tpl.grapes.map((g) => ({
        name: g.name || "grape",
        label: g.label,
        kind: g.kind || "data",
        direction: g.direction || "in",
        dataType: g.dataType || "any",
        value: g.value !== undefined ? g.value : defaultValueForType(g.dataType || "any"),
        properties: { ...(g.properties || {}) },
      })),
    };
    if (idx >= 0) customTemplates[idx] = normalized;
    else customTemplates.push(normalized);
    added++;
  }
  return added;
}

export function instantiateBunch(templateOrType, position = { x: 180, y: 140 }) {
  const tpl =
    typeof templateOrType === "string"
      ? findTemplate(templateOrType) || findTemplate("custom.bunch")
      : templateOrType;
  return {
    id: uid("bunch"),
    type: tpl.type,
    title: tpl.title,
    category: tpl.category || "Custom",
    position: { x: Math.round(position.x), y: Math.round(position.y) },
    grapes: tpl.grapes.map((g) => ({
      id: uid("g"),
      name: g.name,
      ...(g.label ? { label: g.label } : {}),
      kind: g.kind,
      direction: g.direction,
      dataType: g.dataType,
      value:
        g.value !== undefined
          ? JSON.parse(JSON.stringify(g.value))
          : defaultValueForType(g.dataType),
      properties: JSON.parse(JSON.stringify(g.properties || {})),
    })),
    metadata: {},
  };
}
