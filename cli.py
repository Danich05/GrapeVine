#!/usr/bin/env python3
"""
GrapeVine CLI — Validate, run, transpile, or serve GrapeVine (.gv) graphs.

Usage:
  python3 cli.py validate examples/unity_player_move.gv
  python3 cli.py run examples/score_branch.gv --ticks 3
  python3 cli.py transpile examples/unity_player_move.gv --target csharp -o PlayerMover.cs
  python3 cli.py list-targets
  python3 cli.py serve --port 8420
"""

from __future__ import annotations

import argparse
import sys
import threading
import webbrowser
from pathlib import Path

from engine import (
    SUPPORTED_TARGETS,
    export_project_files,
    load_graph,
    run_graph,
    transpile_graph,
    validate_graph,
)


def cmd_validate(args: argparse.Namespace) -> int:
    graph = load_graph(args.file)
    errors = validate_graph(graph)
    if errors:
        print(f"INVALID ({len(errors)} error(s)):")
        for err in errors:
            print(f"  - {err}")
        return 1
    print(
        f"OK: {graph.get('name', args.file)} "
        f"({len(graph.get('nodes', []))} bunches, {len(graph.get('vines', []))} vines)"
    )
    return 0


def cmd_run(args: argparse.Namespace) -> int:
    graph = load_graph(args.file)
    errors = validate_graph(graph)
    if errors:
        print("Validation errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    res = run_graph(graph, ticks=args.ticks, delta=args.delta)
    for err in res["errors"]:
        print(f"[error] {err}", file=sys.stderr)
    for entry in res["logs"]:
        prefix = f"[tick {entry['tick']}]" if entry.get("tick") else "[start]"
        lvl = entry["level"].upper()
        print(f"{prefix} {lvl}: {entry['message']}")
    if args.trace:
        print("\n--- Execution Trace ---")
        for step in res["trace"]:
            print(f"#{step['step']:02d} {step['nodeTitle']} — {step.get('detail', '')}")
    return 1 if res["errors"] else 0


def cmd_transpile(args: argparse.Namespace) -> int:
    graph = load_graph(args.file)
    errors = validate_graph(graph)
    if errors:
        print("Validation errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    code = transpile_graph(graph, args.target)
    if args.output:
        out_path = Path(args.output)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(code + "\n", encoding="utf-8")
        print(f"Wrote {args.target} output to {out_path}")
    else:
        print(code)
    return 0


def cmd_export_project(args: argparse.Namespace) -> int:
    graph = load_graph(args.file)
    errors = validate_graph(graph)
    if errors:
        print("Validation errors:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    files = export_project_files(graph, args.target)
    out_dir = Path(args.output)
    for rel, content in files.items():
        dest = out_dir / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content + ("\n" if not content.endswith("\n") else ""), encoding="utf-8")
    print(f"Exported {len(files)} file(s) for {args.target} to {out_dir}")
    return 0


def cmd_list_targets(_args: argparse.Namespace) -> int:
    for tid, (ext, _) in SUPPORTED_TARGETS.items():
        print(f"{tid:<12} {ext}")
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    import functools
    from http.server import ThreadingHTTPServer
    from grapevine import GrapeVineHandler, WEB_DIR

    handler = functools.partial(GrapeVineHandler, directory=str(WEB_DIR))
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    print(f"GrapeVine Studio web server running at {url}")
    if not args.no_open:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="grapevine", description="GrapeVine CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_val = sub.add_parser("validate", help="Validate a .gv graph file")
    p_val.add_argument("file")
    p_val.set_defaults(func=cmd_validate)

    p_run = sub.add_parser("run", help="Simulate/execute a .gv graph file")
    p_run.add_argument("file")
    p_run.add_argument("--ticks", type=int, default=3)
    p_run.add_argument("--delta", type=float, default=0.016)
    p_run.add_argument("--trace", action="store_true")
    p_run.set_defaults(func=cmd_run)

    p_tr = sub.add_parser("transpile", help="Convert a .gv graph to another language")
    p_tr.add_argument("file")
    p_tr.add_argument("--target", "-t", choices=list(SUPPORTED_TARGETS.keys()), default="csharp")
    p_tr.add_argument("--output", "-o")
    p_tr.set_defaults(func=cmd_transpile)

    p_ep = sub.add_parser("export-project", help="Export a ready-to-open project folder for an engine")
    p_ep.add_argument("file")
    p_ep.add_argument("--target", "-t", choices=list(SUPPORTED_TARGETS.keys()), default="csharp")
    p_ep.add_argument("--output", "-o", required=True)
    p_ep.set_defaults(func=cmd_export_project)

    p_ls = sub.add_parser("list-targets", help="List available transpiler targets")
    p_ls.set_defaults(func=cmd_list_targets)

    p_srv = sub.add_parser("serve", help="Serve the GrapeVine Studio web UI in a browser")
    p_srv.add_argument("--port", type=int, default=8420)
    p_srv.add_argument("--no-open", action="store_true")
    p_srv.set_defaults(func=cmd_serve)

    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
