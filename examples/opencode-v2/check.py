"""Exercise the CLI against a local synthetic server. Requires OpenCode v2 on PATH."""

import json
import os
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ALIAS = "jarbird/sonnet"
MODEL = "anthropic/claude-sonnet-5.5"
DUMMY = "example-only"


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.requests.append((
            self.path, self.headers.get("Authorization"), body.get("model"),
            body.get("max_completion_tokens"), "max_tokens" in body, body.get("stream") is True,
        ))
        if body.get("stream") is not True:
            self.send_error(400, "Expected streaming")
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for delta, finish in [({"role": "assistant", "content": "JARBIRD_OK"}, None), ({}, "stop")]:
            chunk = {
                "id": "chatcmpl-fixture", "object": "chat.completion.chunk",
                "created": 1797724800, "model": MODEL,
                "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
            }
            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())
        self.wfile.write(b"data: [DONE]\n\n")


def main():
    config = json.loads(Path(__file__).with_name("opencode.example.json").read_text())
    provider = config["providers"]["jarbird"]
    if provider["settings"] != {"baseURL": "https://jarbird.com/api/v1"}:
        raise ValueError("Unexpected JarBird endpoint")
    with tempfile.TemporaryDirectory() as root, ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        project = Path(root) / "empty"
        project.mkdir()
        env = {"PATH": os.environ["PATH"], "HOME": root, "JARBIRD_API_KEY": DUMMY}
        server.requests = []
        provider["settings"]["baseURL"] = f"http://127.0.0.1:{server.server_port}/api/v1"
        (project / "opencode.json").write_text(json.dumps(config))
        threading.Thread(target=server.serve_forever, daemon=True).start()

        def run(*args):
            return subprocess.run(
                ["opencode", "--standalone", *args], cwd=project, env=env,
                check=True, stdout=subprocess.PIPE, text=True, timeout=60,
            ).stdout

        try:
            if ALIAS not in run("models").splitlines():
                raise ValueError("Alias missing")
            env["OPENCODE_CONFIG_CONTENT"] = (
                '{"providers":{"jarbird":{"models":{"sonnet":{"limit":{"output":2048}}}}}}'
            )
            answer = run(
                "run", "--title", "JarBird smoke test", "--model", ALIAS,
                "Reply only with JARBIRD_OK. Do not use tools.",
            )
        finally:
            server.shutdown()
        expected = ("/api/v1/chat/completions", f"Bearer {DUMMY}", MODEL, 2048, False, True)
        if server.requests != [expected] or "JARBIRD_OK" not in answer:
            raise ValueError("Expected one local request with the model, path, dummy auth, output limit and synthetic reply")
        print(f"PASS: {ALIAS}, 1 local request, max_completion_tokens=2048, JARBIRD_OK")


if __name__ == "__main__":
    main()
