#!/usr/bin/env python3
"""Serve the repo so /mockups/shop-redesign.html renders with its real fonts and
UI icon strip. `/` shows the mockup instead of the game shell.

    python3 mockups/serve.py [port]     # default 3018
"""
import http.server
import os
import socketserver
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MOCKUP = "/mockups/shop-redesign.html"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            self.path = MOCKUP
        return super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 3018
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("0.0.0.0", port), Handler) as httpd:
        print(f"mockup on http://0.0.0.0:{port}{MOCKUP}", flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
