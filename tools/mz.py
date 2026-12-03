#!/usr/bin/env python3
"""Zero-dependency Marionette client for driving Zen's *chrome* context.

Zen (Gecko) must be launched with `--marionette` (port from `marionette.port`,
default 2828). Everything runs in the **chrome** sandbox, so `gBrowser`,
`gZenFolders`, `gZenWorkspaces`, `document`, `window` (the browser window),
`Services`, and `UC_API` are all in scope — this is what content-only MCP
servers (gecko-mcp, firefox-mcp-marionette) cannot reach.

Commands:
    python3 mz.py eval 'return !!window.gZenFolders'
    python3 mz.py eval -f snippet.js
    echo 'return gBrowser.tabs.length' | python3 mz.py eval -
    python3 mz.py shot /tmp/sidebar.png      # screenshot the chrome window
    python3 mz.py restart                     # UC_API.Runtime.restart(true) (reload mod)
    python3 mz.py probe                        # window.zentree.probe()

Script bodies are W3C ExecuteScript function *bodies* — use `return <expr>`.
Env: MZ_PORT (default 2828), MZ_HOST (default 127.0.0.1).
"""
import base64
import json
import os
import socket
import sys

HOST = os.environ.get("MZ_HOST", "127.0.0.1")
PORT = int(os.environ.get("MZ_PORT", "2828"))


class Marionette:
    def __init__(self, host=HOST, port=PORT, timeout=60):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        self.buf = b""
        self._id = 0
        self._recv()  # server handshake frame

    def _recv(self):
        while b":" not in self.buf:
            self.buf += self._chunk()
        length, _, rest = self.buf.partition(b":")
        length = int(length)
        self.buf = rest
        while len(self.buf) < length:
            self.buf += self._chunk()
        data, self.buf = self.buf[:length], self.buf[length:]
        return json.loads(data.decode("utf-8"))

    def _chunk(self):
        c = self.sock.recv(65536)
        if not c:
            raise ConnectionError("Marionette connection closed")
        return c

    def send(self, command, params=None):
        self._id += 1
        msg = json.dumps([0, self._id, command, params or {}]).encode("utf-8")
        self.sock.sendall(b"%d:%s" % (len(msg), msg))
        resp = self._recv()
        if isinstance(resp, list) and len(resp) == 4:
            _, _, err, result = resp
            if err:
                raise RuntimeError(json.dumps(err))
            return result
        raise RuntimeError("Unexpected response: %r" % (resp,))

    def start(self):
        self.send("WebDriver:NewSession", {})
        self.send("Marionette:SetContext", {"value": "chrome"})
        return self

    def execute(self, script):
        return self.send(
            "WebDriver:ExecuteScript",
            {"script": script, "args": [], "newSandbox": False},
        )

    def screenshot(self):
        # In chrome context this captures the whole browser window (sidebar incl.)
        r = self.send("WebDriver:TakeScreenshot", {"full": True, "scroll": False})
        return r["value"] if isinstance(r, dict) and "value" in r else r


def read_script(args):
    if not args:
        return "return null"
    if args[0] == "-":
        return sys.stdin.read()
    if args[0] == "-f":
        with open(args[1]) as fh:
            return fh.read()
    return args[0]


def main(argv):
    cmd = argv[1] if len(argv) > 1 else "eval"
    rest = argv[2:]

    m = Marionette().start()

    if cmd == "eval":
        print(json.dumps(m.execute(read_script(rest)), indent=2, ensure_ascii=False))
    elif cmd == "probe":
        print(json.dumps(m.execute("return window.zentree ? window.zentree.probe() : 'zentree not loaded'"),
                         indent=2, ensure_ascii=False))
    elif cmd == "restart":
        try:
            m.execute("UC_API.Runtime.restart(true); return 'restarting';")
        except Exception:  # noqa: BLE001
            m.execute("Services.startup.quit(Ci.nsIAppStartup.eRestart | Ci.nsIAppStartup.eForceQuit); return 'restarting';")
        print("restart requested")
    elif cmd == "shot":
        out = rest[0] if rest else "/tmp/zen-chrome.png"
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(m.screenshot()))
        print(out)
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Exception as exc:  # noqa: BLE001
        print("ERROR: %s" % exc, file=sys.stderr)
        sys.exit(1)
