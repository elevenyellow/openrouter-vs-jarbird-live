"""Run the real Inspect CLI against a loopback server with made-up prices."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from audit import audit, compare

MODEL = "anthropic/claude-sonnet-5.5"
DUMMY = "example-only"
HERE = Path(__file__).resolve().parent


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if (self.path != "/api/v1/chat/completions"
                or self.headers.get("Authorization") != f"Bearer {DUMMY}"
                or body["model"] != MODEL or body.get("stream")
                or body.get("max_completion_tokens", body.get("max_tokens")) != 64):
            self.send_error(400, "Unexpected request")
            return
        self.server.calls += 1
        number = self.server.calls
        answer = "42" if "17 + 25" in str(body["messages"]) else "117"
        route = "mock-a" if number <= 3 else "mock-b"
        cost = 0.001 if number <= 2 else 0.0012
        payload = {
            "id": f"chatcmpl-test-{number}", "object": "chat.completion",
            "model": MODEL, "created": 1797724800, "provider": route,
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": answer}}],
            "usage": {"cost": cost, "cost_details": {"baseline_cost": 0.0015},
                      "prompt_tokens": 20, "completion_tokens": 2, "total_tokens": 22},
        }
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())


def main():
    with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        server.calls = 0
        threading.Thread(target=server.serve_forever, daemon=True).start()
        env = {
            "PATH": os.environ["PATH"], "HOME": tmp, "JARBIRD_API_KEY": DUMMY,
            "JARBIRD_BASE_URL": f"http://127.0.0.1:{server.server_port}/api/v1",
        }
        (Path(tmp) / "public_task.py").write_bytes((HERE / "public_task.py").read_bytes())
        runs = []
        try:
            for folder in ["first", "second"]:
                subprocess.run(
                    ["inspect", "eval", "public_task.py", "--model", f"openai-api/jarbird/{MODEL}",
                     "-M", "stream=false", "-M", "max_retries=0", "--max-retries", "0",
                     "--max-tokens", "64", "--max-connections", "1", "--limit", "2",
                     "--log-dir", folder, "--display", "none"],
                    cwd=tmp, env=env, timeout=90, check=True,
                )
                [path] = (Path(tmp) / folder).glob("*.eval")
                runs.append(audit(path))
        finally:
            server.shutdown()
        summary = compare(*runs)
        if (server.calls != 4 or summary["change_usd"] != "0.0004"
                or not summary["provider_counts_changed"]
                or summary["first"]["providers"] != {"mock-a": 2}
                or summary["second"]["providers"] != {"mock-a": 1, "mock-b": 1}):
            raise ValueError("Unexpected audit result")
        for run in ["first", "second"]:
            if (summary[run]["sample_matches"] != {"correct": 2, "scored": 2}
                    or summary[run]["baseline_usd"] != "0.0030"):
                raise ValueError("Unexpected scores or baseline")
        print("PASS: four loopback calls. All amounts are synthetic.")
        print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
