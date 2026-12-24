"""Automated verification for GrapeVine IR, interpreter, and all 6 transpilers."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from engine import SUPPORTED_TARGETS, export_project_files, load_graph, run_graph, transpile_graph, validate_graph

EXAMPLES_DIR = ROOT / "examples"


class GrapeVineTests(unittest.TestCase):
    def test_all_examples_valid(self) -> None:
        files = sorted(EXAMPLES_DIR.glob("*.gv"))
        self.assertGreaterEqual(len(files), 4)
        for path in files:
            graph = load_graph(path)
            errs = validate_graph(graph)
            self.assertEqual(errs, [], f"Validation failed for {path.name}: {errs}")

    def test_hello_world_execution(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "hello_world.gv")
        res = run_graph(graph, ticks=0)
        self.assertEqual(res["errors"], [])
        self.assertEqual(len(res["logs"]), 1)
        self.assertEqual(res["logs"][0]["message"], "Hello from GrapeVine!")

    def test_score_branch_execution(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "score_branch.gv")
        res = run_graph(graph, ticks=0)
        self.assertEqual(res["errors"], [])
        self.assertEqual(res["variables"]["score"], 105.0)
        self.assertEqual(res["logs"][0]["message"], "New high score!")

    def test_countdown_loop_execution(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "countdown_loop.gv")
        res = run_graph(graph, ticks=0)
        self.assertEqual(res["errors"], [])
        messages = [l["message"] for l in res["logs"]]
        self.assertEqual(
            messages,
            [
                "Harvested bunch #1",
                "Harvested bunch #2",
                "Harvested bunch #3",
                "Harvested bunch #4",
                "Harvest complete!",
            ],
        )

    def test_unity_player_move_execution(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "unity_player_move.gv")
        res = run_graph(graph, ticks=3, delta=0.016)
        self.assertEqual(res["errors"], [])
        self.assertEqual(res["logs"][0]["message"], "Ready, Vintner!")
        # 3 update ticks should emit 3 Transform move logs
        transform_logs = [l for l in res["logs"] if "[Transform]" in l["message"]]
        self.assertEqual(len(transform_logs), 3)

    def test_transpile_all_targets_all_examples(self) -> None:
        for path in sorted(EXAMPLES_DIR.glob("*.gv")):
            graph = load_graph(path)
            for target in SUPPORTED_TARGETS:
                code = transpile_graph(graph, target)
                self.assertTrue(len(code) > 40, f"{path.name} -> {target} produced empty code")

    def test_generated_csharp_unity_attributes(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "unity_player_move.gv")
        cs = transpile_graph(graph, "csharp")
        self.assertIn("using UnityEngine;", cs)
        self.assertIn("public class PlayerMover : MonoBehaviour", cs)
        self.assertIn("[Range(0.0f, 20.0f)]", cs)
        self.assertIn("[SerializeField] private float speed_", cs)
        self.assertIn("transform.Translate(", cs)
        self.assertIn("Time.deltaTime", cs)
        self.assertIn("Debug.Log(", cs)

    def test_generated_python_executes(self) -> None:
        for name, expected in [
            ("hello_world.gv", "Hello from GrapeVine!"),
            ("unity_player_move.gv", "Ready, Vintner!"),
            ("score_branch.gv", "New high score!"),
            ("countdown_loop.gv", "Harvest complete!"),
        ]:
            graph = load_graph(EXAMPLES_DIR / name)
            py_code = transpile_graph(graph, "python")
            with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False) as tf:
                tf.write(py_code)
                tf_path = Path(tf.name)
            try:
                proc = subprocess.run(
                    [sys.executable, str(tf_path)],
                    capture_output=True,
                    text=True,
                    check=True,
                )
                self.assertIn(expected, proc.stdout, f"Python output mismatch for {name}")
            finally:
                tf_path.unlink(missing_ok=True)

    def test_generated_c_compiles_and_runs(self) -> None:
        for name in ["hello_world.gv", "unity_player_move.gv", "score_branch.gv", "countdown_loop.gv"]:
            graph = load_graph(EXAMPLES_DIR / name)
            c_code = transpile_graph(graph, "c")
            with tempfile.TemporaryDirectory() as tmp:
                c_file = Path(tmp) / "prog.c"
                bin_file = Path(tmp) / "prog"
                c_file.write_text(c_code, encoding="utf-8")
                subprocess.run(
                    ["gcc", "-std=c99", "-Wall", str(c_file), "-lm", "-o", str(bin_file)],
                    check=True,
                    capture_output=True,
                    text=True,
                )
                proc = subprocess.run([str(bin_file)], check=True, capture_output=True, text=True)
                self.assertTrue(len(proc.stdout.strip()) > 0, f"No stdout for compiled {name}")

    def test_generated_unreal_vscode_roblox_love_gdscript(self) -> None:
        move_g = load_graph(EXAMPLES_DIR / "unity_player_move.gv")
        coin_g = load_graph(EXAMPLES_DIR / "coin_collector.gv")

        ue = transpile_graph(move_g, "unreal_cpp")
        self.assertIn("UCLASS(ClassGroup=(GrapeVine)", ue)
        self.assertIn("AddActorLocalOffset(", ue)
        self.assertIn("UE_LOG(LogTemp", ue)

        vsc = transpile_graph(coin_g, "vscode_ext")
        self.assertIn('import * as vscode from "vscode";', vsc)
        self.assertIn("vscode.commands.registerCommand(", vsc)
        self.assertIn("vscode.window.showInformationMessage(", vsc)

        rbx = transpile_graph(coin_g, "roblox_luau")
        self.assertIn('game:GetService("UserInputService")', rbx)
        self.assertIn("Enum.KeyCode.Space", rbx)

        love = transpile_graph(coin_g, "love2d")
        self.assertIn("function love.keypressed(key)", love)
        self.assertIn('if key == "space" then', love)

        gd = transpile_graph(coin_g, "gdscript")
        self.assertIn('Input.is_action_just_pressed("Space")', gd)

    def test_coin_collector_execution(self) -> None:
        graph = load_graph(EXAMPLES_DIR / "coin_collector.gv")
        res = run_graph(graph, ticks=0)
        self.assertEqual(res["errors"], [])
        self.assertEqual(res["variables"]["score"], 30.0)
        self.assertEqual(res["logs"][0]["message"], "You Win! Enough coins collected!")
        self.assertEqual(res["vineValues"].get("cv3"), "30.0")

    def test_game_inventory_and_project_export(self) -> None:
        graph = {
            "format": "grapevine/1.0",
            "name": "RPG Starter",
            "variables": [{"id": "vh", "name": "health", "dataType": "int", "defaultValue": 100}],
            "nodes": [
                {"id": "n1", "type": "event.start", "title": "Start", "grapes": [
                    {"id": "g1", "name": "next", "kind": "flow", "direction": "out", "dataType": "flow"}
                ]},
                {"id": "n2", "type": "game.damage", "title": "Damage", "grapes": [
                    {"id": "g2i", "name": "in", "kind": "flow", "direction": "in", "dataType": "flow"},
                    {"id": "g2o", "name": "out", "kind": "flow", "direction": "out", "dataType": "flow"},
                    {"id": "g2v", "name": "varName", "kind": "property", "direction": "local", "dataType": "string", "value": "health"},
                    {"id": "g2a", "name": "amount", "kind": "property", "direction": "in", "dataType": "float", "value": 25},
                ]},
                {"id": "n3", "type": "list.add", "title": "Add Item", "grapes": [
                    {"id": "g3i", "name": "in", "kind": "flow", "direction": "in", "dataType": "flow"},
                    {"id": "g3o", "name": "out", "kind": "flow", "direction": "out", "dataType": "flow"},
                    {"id": "g3l", "name": "listName", "kind": "property", "direction": "local", "dataType": "string", "value": "inventory"},
                    {"id": "g3it", "name": "item", "kind": "data", "direction": "in", "dataType": "string", "value": "Potion"},
                ]},
            ],
            "vines": [
                {"id": "v1", "from": {"nodeId": "n1", "grapeId": "g1"}, "to": {"nodeId": "n2", "grapeId": "g2i"}, "kind": "flow"},
                {"id": "v2", "from": {"nodeId": "n2", "grapeId": "g2o"}, "to": {"nodeId": "n3", "grapeId": "g3i"}, "kind": "flow"},
            ],
        }
        res = run_graph(graph, ticks=0)
        self.assertEqual(res["errors"], [])
        self.assertEqual(res["variables"]["health"], 75.0)
        self.assertIn("[Inventory] inventory: [Potion]", res["logs"][0]["message"])

        vsc_files = export_project_files(graph, "vscode_ext")
        self.assertIn("package.json", vsc_files)
        self.assertIn("tsconfig.json", vsc_files)
        self.assertIn("src/extension.ts", vsc_files)

        love_files = export_project_files(graph, "love2d")
        self.assertIn("conf.lua", love_files)
        self.assertIn("main.lua", love_files)

        gd_files = export_project_files(graph, "gdscript")
        self.assertIn("project.godot", gd_files)
        self.assertIn("main.gd", gd_files)

    def test_invalid_vine_rejected(self) -> None:
        bad = {
            "format": "grapevine/1.0",
            "name": "Bad",
            "nodes": [
                {
                    "id": "a",
                    "type": "event.start",
                    "title": "A",
                    "grapes": [{"id": "g1", "name": "next", "kind": "flow", "direction": "out", "dataType": "flow"}],
                },
                {
                    "id": "b",
                    "type": "io.log",
                    "title": "B",
                    "grapes": [{"id": "g2", "name": "msg", "kind": "data", "direction": "in", "dataType": "string"}],
                },
            ],
            "vines": [
                {"id": "v1", "from": {"nodeId": "a", "grapeId": "g1"}, "to": {"nodeId": "b", "grapeId": "g2"}, "kind": "flow"}
            ],
        }
        errs = validate_graph(bad)
        self.assertTrue(any("flow" in e.lower() for e in errs))


if __name__ == "__main__":
    unittest.main()
