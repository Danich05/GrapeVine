#!/usr/bin/env python3
"""
GrapeVine Studio — Native Desktop Application (GTK3 + WebKit2 4.1)

Launches an embedded local server for the GrapeVine Studio web UI and displays
it inside a native desktop window with native Open/Save/Export file dialogs.
"""

from __future__ import annotations

import functools
import json
import mimetypes
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class GrapeVineHandler(SimpleHTTPRequestHandler):
    native_dialog_fn = None

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return

    def _send_json(self, payload: dict[str, Any], status: int = 200) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/api/ping":
            self._send_json({
                "ok": True,
                "nativeDialogs": self.native_dialog_fn is not None,
            })
            return
        super().do_GET()

    def do_POST(self) -> None:  # noqa: N802
        if not self.native_dialog_fn:
            self._send_json({"ok": False, "error": "Native dialogs unavailable"}, status=501)
            return
        if self.path == "/api/open":
            result = self.native_dialog_fn("open", {})
            self._send_json(result)
            return
        if self.path in {"/api/save", "/api/export", "/api/export-project"}:
            data = self._read_json()
            action = (
                "save"
                if self.path == "/api/save"
                else "export-project"
                if self.path == "/api/export-project"
                else "export"
            )
            result = self.native_dialog_fn(action, data)
            self._send_json(result)
            return
        self._send_json({"ok": False, "error": "Unknown endpoint"}, status=404)


def start_server(native_dialog_fn=None) -> tuple[ThreadingHTTPServer, int]:
    handler_cls = type(
        "BoundGrapeVineHandler",
        (GrapeVineHandler,),
        {"native_dialog_fn": staticmethod(native_dialog_fn) if native_dialog_fn else None},
    )
    handler = functools.partial(handler_cls, directory=str(WEB_DIR))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def run_desktop_app() -> int:
    try:
        import gi

        gi.require_version("Gtk", "3.0")
        gi.require_version("WebKit2", "4.1")
        from gi.repository import GLib, Gtk, WebKit2
    except Exception as exc:
        print(f"GTK3/WebKit2 not available ({exc}). Falling back to browser mode.")
        server, port = start_server(None)
        url = f"http://127.0.0.1:{port}/"
        print(f"GrapeVine Studio running at {url} — press Ctrl+C to stop.")
        webbrowser.open(url)
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            server.shutdown()
        return 0

    window_ref: dict[str, Any] = {"win": None}

    def run_native_dialog(action: str, data: dict[str, Any]) -> dict[str, Any]:
        done = threading.Event()
        outcome: dict[str, Any] = {"saved": False}

        def _show() -> bool:
            parent = window_ref["win"]
            if action == "open":
                dlg = Gtk.FileChooserDialog(
                    title="Open GrapeVine Vineyard",
                    parent=parent,
                    action=Gtk.FileChooserAction.OPEN,
                )
                dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OPEN, Gtk.ResponseType.OK)
                flt = Gtk.FileFilter()
                flt.set_name("GrapeVine files (*.gv, *.json)")
                flt.add_pattern("*.gv")
                flt.add_pattern("*.json")
                dlg.add_filter(flt)
                if dlg.run() == Gtk.ResponseType.OK:
                    path = dlg.get_filename()
                    try:
                        outcome["path"] = path
                        outcome["content"] = Path(path).read_text(encoding="utf-8")
                    except OSError as err:
                        outcome["error"] = str(err)
                dlg.destroy()
            elif action == "export-project":
                dlg = Gtk.FileChooserDialog(
                    title="Choose Folder for Exported Project",
                    parent=parent,
                    action=Gtk.FileChooserAction.SELECT_FOLDER,
                )
                dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OPEN, Gtk.ResponseType.OK)
                if dlg.run() == Gtk.ResponseType.OK:
                    folder = Path(dlg.get_filename())
                    try:
                        files = data.get("files", {})
                        for rel, content in files.items():
                            dest = folder / rel
                            dest.parent.mkdir(parents=True, exist_ok=True)
                            dest.write_text(str(content), encoding="utf-8")
                        outcome["saved"] = True
                        outcome["path"] = str(folder)
                    except OSError as err:
                        outcome["error"] = str(err)
                dlg.destroy()
            else:
                title = "Save GrapeVine Vineyard" if action == "save" else "Export Transpiled Code"
                dlg = Gtk.FileChooserDialog(
                    title=title,
                    parent=parent,
                    action=Gtk.FileChooserAction.SAVE,
                )
                dlg.set_do_overwrite_confirmation(True)
                dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_SAVE, Gtk.ResponseType.OK)
                if data.get("filename"):
                    dlg.set_current_name(str(data["filename"]))
                if dlg.run() == Gtk.ResponseType.OK:
                    path = dlg.get_filename()
                    try:
                        Path(path).write_text(str(data.get("content", "")), encoding="utf-8")
                        outcome["saved"] = True
                        outcome["path"] = path
                    except OSError as err:
                        outcome["error"] = str(err)
                dlg.destroy()
            done.set()
            return False

        GLib.idle_add(_show)
        done.wait()
        return outcome

    server, port = start_server(run_native_dialog)
    url = f"http://127.0.0.1:{port}/"

    win = Gtk.Window(title="GrapeVine Studio")
    win.set_default_size(1440, 880)
    win.set_position(Gtk.WindowPosition.CENTER)
    window_ref["win"] = win

    webview = WebKit2.WebView()
    settings = webview.get_settings()
    settings.set_enable_javascript(True)
    settings.set_enable_developer_extras(True)
    settings.set_enable_clipboard_access(True) if hasattr(settings, "set_enable_clipboard_access") else None
    webview.load_uri(url)

    win.add(webview)
    win.connect("destroy", Gtk.main_quit)
    win.show_all()

    try:
        Gtk.main()
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(run_desktop_app())
