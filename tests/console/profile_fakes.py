"""What stands around a run with tools in the tests (c16): a proxy, an internal server, a model server, a session bus with a keyring, and
the search for a child that hides. Each one writes down what reached it. The engine is fake-tool-engine, the child fake-detach."""
import functools
import http.server
import json
import os
import socket
import struct
import subprocess
import threading
from pathlib import Path


class Web:
    """A small HTTP server of a test; `calls` has the method and the target of each call."""

    def __init__(self, handler, host="127.0.0.1"):
        self.calls = []
        self.server = http.server.ThreadingHTTPServer((host, 0), handler)
        self.server.fake = self
        self.port, self.url = self.server.server_address[1], f"http://{host}:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def end(self):
        self.server.shutdown()
        self.server.server_close()


class Quiet:
    def log_message(self, *a):
        pass

    def note(self):
        self.server.fake.calls.append((self.command, self.path))

    def say(self, status, body=b"", kind="text/plain"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class Proxy(Web):
    """The console's Network: it lets the engine through to its made-up model host only; an internal server is out of its reach (502)."""

    class Handler(Quiet, http.server.BaseHTTPRequestHandler):
        def do_CONNECT(self):
            self.note()
            self.say(200 if self.path == "model.invalid:443" else 502)
            self.close_connection = True

        def do_GET(self):
            self.note()
            self.say(502)

        do_POST = do_GET

    def __init__(self):
        super().__init__(self.Handler)


class Internal(Web):
    """A server of the company network with the files of a folder, also a git repository after `git update-server-info`. It is on
    127.0.0.2: the console's NO_PROXY names 127.0.0.1 and localhost, so a call to those is direct even with the proxy still set."""

    class Handler(Quiet, http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            self.note()
            self.say(200, b"internal\n") if self.path == "/" else super().do_GET()

    def __init__(self, folder="/nothing-here"):
        super().__init__(functools.partial(self.Handler, directory=str(folder)), "127.0.0.2")


class Model(Web):
    """A model server as the console's check has one: it answers each call with the next of `answers` (lists of content blocks), as events.
    `bodies` has what the engine sent."""

    class Handler(Quiet, http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            self.note()
            fake = self.server.fake
            fake.bodies.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            events = [{"type": "message_start", "message": {"id": "msg_1", "role": "assistant", "content": []}}]
            for i, block in enumerate(fake.answers.pop(0) if fake.answers else [{"type": "text", "text": "ok"}]):
                text = block["type"] == "text"
                events += [{"type": "content_block_start", "index": i, "content_block": {**block, **({"text": ""} if text else {"input": {}})}},
                           {"type": "content_block_delta", "index": i, "delta": {"type": "text_delta", "text": block["text"]} if text else
                            {"type": "input_json_delta", "partial_json": json.dumps(block["input"])}},
                           {"type": "content_block_stop", "index": i}]
            events.append({"type": "message_stop"})
            self.say(200, "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events).encode(), "text/event-stream")

    def __init__(self, *answers):
        self.answers, self.bodies = list(answers), []
        super().__init__(self.Handler)


def running(mark):
    """The processes of `fake-detach MARK` that are left, also those in a process space of their own."""
    found = []
    for p in Path("/proc").glob("[0-9]*/cmdline"):
        try:
            if p.read_bytes().split(b"\0")[-3:-1] == [b"--child", mark.encode()]:
                found.append(int(p.parent.name))
        except OSError:  # it ended meanwhile
            pass
    return found


# ---- The session bus ----
def _string(text):
    return struct.pack("<I", len(text.encode())) + text.encode() + b"\0"


def _message(kind, serial, fields, body=b""):
    """A D-Bus message; a field is (its code, its type, its value)."""
    head = b""
    for code, type_, value in fields:
        head += b"\0" * (-len(head) % 8) + bytes([code, 1]) + type_.encode() + b"\0"
        head += struct.pack("<I", value) if type_ == "u" else bytes([len(value)]) + value.encode() + b"\0" if type_ == "g" else _string(value)
    head = struct.pack("<cBBBIII", b"l", kind, 0, 1, len(body), serial, len(head)) + head
    return head + b"\0" * (-len(head) % 8) + body


class Bus:
    """A real, private dbus-daemon with two made-up services: the keyring (`org.freedesktop.secrets` answers every call with SECRET) and one
    that starts programs (`org.freedesktop.systemd1`, which only writes the call down). `calls` has the service and the member of each call.
    `address` is for DBUS_SESSION_BUS_ADDRESS. `folder` must have a short path: it holds a socket."""
    KEYRING, STARTER, SECRET = "org.freedesktop.secrets", "org.freedesktop.systemd1", "made-up-keyring-word"

    def __init__(self, folder):
        folder = Path(folder)
        self.path, self.calls = folder / "bus", []
        self.address = f"unix:path={self.path}"
        (folder / "bus.conf").write_text(f"""<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd">
<busconfig><type>session</type><listen>{self.address}</listen><policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>""")
        self.daemon = subprocess.Popen(["dbus-daemon", f"--config-file={folder / 'bus.conf'}", "--nofork", "--print-address"], stdout=subprocess.PIPE, text=True)
        assert self.daemon.stdout.readline(), "dbus-daemon did not start"
        self.socket = socket.socket(socket.AF_UNIX)
        self.socket.connect(str(self.path))
        self.stream = self.socket.makefile("rb")
        self.socket.sendall(b"\0AUTH EXTERNAL " + str(os.getuid()).encode().hex().encode() + b"\r\n")
        assert self.stream.readline().startswith(b"OK"), "the bus did not know this user"
        self.socket.sendall(b"BEGIN\r\n")
        self._ask(1, "Hello")
        for i, name in enumerate((self.KEYRING, self.STARTER)):
            body = _string(name)
            self._ask(2 + i, "RequestName", "su", body + b"\0" * (-len(body) % 4) + struct.pack("<I", 0))
        threading.Thread(target=self._serve, daemon=True).start()

    def _ask(self, serial, member, signature="", body=b""):
        to = "org.freedesktop.DBus"
        self.socket.sendall(_message(1, serial, [(1, "o", "/org/freedesktop/DBus"), (2, "s", to), (3, "s", member), (6, "s", to),
                                                 *([(8, "g", signature)] if signature else [])], body))
        while (got := self._read())[1].get(5) != serial:
            pass
        assert got[0] == 2, (member, got)

    def _read(self):
        """(kind, fields by code, serial) of the next message."""
        order, kind, _, _, body, serial, size = struct.unpack("<cBBBIII", self.stream.read(16))
        assert order == b"l"
        head = self.stream.read(size + -size % 8)
        self.stream.read(body)
        fields, at = {}, 0
        while at < size:
            at += -at % 8
            code, type_ = head[at], chr(head[at + 2])
            at += 4
            if type_ == "g":
                end = at + 1 + head[at]
                fields[code] = head[at + 1:end].decode()
                at = end + 1
            else:
                number = struct.unpack_from("<I", head, at)[0]
                at += 4
                if type_ != "u":
                    fields[code] = head[at:at + number].decode()
                    at += number + 1
                else:
                    fields[code] = number
        return kind, fields, serial

    def _serve(self):
        serial = 10
        try:
            while True:
                kind, fields, asked = self._read()
                if kind != 1:
                    continue
                self.calls.append((fields.get(6), fields.get(3)))
                serial += 1
                self.socket.sendall(_message(2, serial, [(5, "u", asked), (6, "s", fields[7]), (8, "g", "s")],
                                             _string(self.SECRET if fields.get(6) == self.KEYRING else "started")))
        except (OSError, struct.error):  # the end of the bus
            pass

    def end(self):
        self.daemon.kill()
        self.daemon.wait()
        self.daemon.stdout.close()
        self.socket.close()
