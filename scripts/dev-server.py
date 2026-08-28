#!/usr/bin/env python3
"""dev-server.py — a static server that can actually seek video.

`python3 -m http.server` is HTTP/1.0 and ignores the `Range` header entirely:
it answers every request with `200` and the whole file. That is fine for HTML
and CSS and completely wrong for this site, because both scrubbed films are
driven by assigning `video.currentTime`. A browser that cannot ask for a byte
range cannot seek — it can only buffer forward from wherever it already is — so
the reel and the entrance freeze on a frame and stay there until the whole file
has arrived. That is a *local* failure and it does not happen on any real host,
which is exactly what makes it expensive: the bug is in the harness, not the
page, and it costs an afternoon before anyone thinks to check the server.

So the dev server speaks the part of HTTP the media element depends on:

  - HTTP/1.1, so the connection is not torn down per request
  - `Accept-Ranges: bytes` on every response, so the browser knows it may seek
  - single-range `Range:` requests answered with `206` and a `Content-Range`
  - `416` with a `Content-Range: bytes *—/len` for a range past end of file
  - threaded, because one stalled media socket must not block the page load

Multi-range requests (`Range: bytes=0-9,20-29`) are not implemented; no browser
issues them for media playback. They fall back to a normal `200`.

Usage:  python3 scripts/dev-server.py [port] [--dir DIR]
"""

import argparse
import os
import re
import socketserver
import sys
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

# "bytes=START-END", either end optional. A suffix range ("bytes=-500") means
# the LAST 500 bytes, which is not the same thing as "from 500", so the two
# forms are separated rather than defaulted into each other.
RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")


class RangeRequestHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def end_headers(self):
        # Announced on everything, not just media: it is the header the browser
        # reads to decide whether seeking is possible at all.
        self.send_header("Accept-Ranges", "bytes")
        # A stale CSS file during a redesign costs more than a re-read, so
        # nothing is cached in dev.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_head(self):
        """Serve a GET/HEAD, honouring a single `Range` header."""
        range_header = self.headers.get("Range")
        if range_header is None:
            return super().send_head()

        match = RANGE_RE.match(range_header.strip())
        if match is None:
            # Multi-range or malformed. Answering 200 with the whole body is a
            # legal response to any Range request and is what every browser
            # falls back to handling.
            return super().send_head()

        path = self.translate_path(self.path)
        if os.path.isdir(path):
            return super().send_head()

        try:
            f = open(path, "rb")
        except OSError:
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return None

        try:
            size = os.fstat(f.fileno()).st_size
            start_raw, end_raw = match.group(1), match.group(2)

            if start_raw == "":
                # Suffix range: the last N bytes.
                if end_raw == "":
                    return self._bad_range(f, size)
                length = int(end_raw)
                if length == 0:
                    return self._bad_range(f, size)
                start = max(0, size - length)
                end = size - 1
            else:
                start = int(start_raw)
                end = int(end_raw) if end_raw != "" else size - 1
                end = min(end, size - 1)

            if start >= size or start > end:
                return self._bad_range(f, size)

            f.seek(start)
            length = end - start + 1

            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.send_header("Content-Length", str(length))
            self.send_header("Last-Modified", self.date_time_string(os.fstat(f.fileno()).st_mtime))
            self.end_headers()
            return _Slice(f, length)
        except Exception:
            f.close()
            raise

    def _bad_range(self, f, size):
        f.close()
        self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
        self.send_header("Content-Range", f"bytes */{size}")
        self.send_header("Content-Length", "0")
        self.end_headers()
        return None

    def log_message(self, fmt, *args):
        # The default logs every asset on every scrub frame, which buries
        # anything worth reading. Errors only.
        status = args[1] if len(args) > 1 else ""
        if str(status).startswith(("4", "5")):
            super().log_message(fmt, *args)


class _Slice:
    """A file wrapper that yields at most `remaining` bytes.

    `copyfile()` streams whatever it is handed to the end of the file, so a
    206 needs its body bounded or the response runs past `Content-Length` and
    the browser drops the connection mid-seek.
    """

    def __init__(self, f, remaining):
        self._f = f
        self._remaining = remaining

    def read(self, amount=-1):
        if self._remaining <= 0:
            return b""
        if amount is None or amount < 0 or amount > self._remaining:
            amount = self._remaining
        chunk = self._f.read(amount)
        self._remaining -= len(chunk)
        return chunk

    def close(self):
        self._f.close()


def main():
    parser = argparse.ArgumentParser(description="Static dev server with Range support.")
    parser.add_argument("port", nargs="?", type=int, default=4321)
    parser.add_argument("--dir", default=os.getcwd())
    args = parser.parse_args()

    handler = lambda *a, **kw: RangeRequestHandler(*a, directory=args.dir, **kw)
    socketserver.TCPServer.allow_reuse_address = True

    with ThreadingHTTPServer(("", args.port), handler) as httpd:
        print(f"serving {args.dir} at http://localhost:{args.port} (Range: bytes)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
