"""小jio 新年粒子动画的本地启动器。"""

from __future__ import annotations

import argparse
import contextlib
import socket
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent


class AppHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, format_string: str, *args: object) -> None:
        print("[网页] " + format_string % args)


def port_is_available(host: str, port: int) -> bool:
    with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_STREAM)) as sock:
        return sock.connect_ex((host, port)) != 0


def find_port(host: str, preferred: int) -> int:
    if port_is_available(host, preferred):
        return preferred
    with contextlib.closing(socket.socket(socket.AF_INET, socket.SOCK_STREAM)) as sock:
        sock.bind((host, 0))
        return int(sock.getsockname()[1])


def main() -> None:
    parser = argparse.ArgumentParser(description="启动小jio新年粒子动画")
    parser.add_argument("--port", type=int, default=8000, help="本地端口，默认 8000")
    parser.add_argument("--no-browser", action="store_true", help="启动后不自动打开浏览器")
    args = parser.parse_args()

    host = "127.0.0.1"
    port = find_port(host, args.port)
    url = f"http://{host}:{port}/"
    server = ThreadingHTTPServer((host, port), AppHandler)

    print("小jio 的粒子动画已启动：")
    print(url)
    print("按 Ctrl+C 可以关闭。")

    if not args.no_browser:
        threading.Timer(0.7, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n动画服务已关闭。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
