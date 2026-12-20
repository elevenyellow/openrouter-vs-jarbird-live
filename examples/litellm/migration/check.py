"""Compare two LiteLLM request bodies in memory. Standalone CLI only."""
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
from importlib.metadata import version
from io import StringIO
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch


CATALOG = Path(__file__).resolve().parents[3] / "data" / "latest-sightings.json"
CAPS = {"max_tokens", "max_completion_tokens"}
FIELDS = CAPS | {"model", "reasoning_effort", "extra_body", "temperature", "stream"}
MESSAGES = [{"role": "user", "content": "Reply with OK."}]
NETWORK_ATTEMPTS = []
PINS = {"litellm": "1.114.2", "openai": "3.74.1", "httpx": "0.29.0"}


class Stop(Exception):
    """A fixed diagnostic, never user input or SDK error text."""


def require(ok, message):
    if not ok:
        raise Stop(message)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate JSON field. Specify each setting once.")
    return obj


def parse(raw):
    require(len(raw) <= 4096, "Use a redacted settings object under 4 KiB.")
    try:
        obj = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    except (ValueError, RecursionError):
        raise Stop("Expected a UTF-8 JSON object on stdin.") from None
    require(isinstance(obj, dict) and obj.keys() <= FIELDS,
            "Unsupported fields. Never supply prompts, keys, headers or a full config. See README.")
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    models = {"openrouter/" + m["id"] for m in catalog["models"]
              if m["id"].startswith(("anthropic/", "openai/")) and ":" not in m["id"]}
    name = obj.get("model")
    require(isinstance(name, str) and name in models,
            "Use openrouter/vendor/model from the saved standard catalog. Batch models are excluded.")
    fields = obj.keys() & CAPS
    require(len(fields) == 1, "Supply one output cap: max_tokens or max_completion_tokens.")
    cap = obj[next(iter(fields))]
    require(type(cap) is int and cap > 0, "Use a positive integer token cap.")
    require(obj.get("stream", False) is False, "Only non-streaming calls are checked.")
    temperature = obj.get("temperature", 1)
    require(type(temperature) in (int, float) and 0 <= temperature <= 2, "Temperature must be in [0, 2].")
    extra = obj.get("extra_body", {})
    require(isinstance(extra, dict) and extra.keys() <= {"reasoning", "provider"},
            "Unsupported extra_body. Review its settings separately before migrating.")
    if "provider" in extra:
        policy = extra["provider"]
        require(isinstance(policy, dict) and policy and policy.keys() <= {"zdr", "data_collection"}
                and policy.get("zdr", True) is True and policy.get("data_collection", "deny") == "deny",
                "Unsupported provider policy. Keep your requirements and review them manually.")
    if "reasoning" in extra:
        require("reasoning_effort" not in obj,
                "Two reasoning settings can rule out a relay. Resolve the conflict in your client first.")
        reasoning = extra["reasoning"]
        require(isinstance(reasoning, dict) and reasoning.keys() == {"effort"},
                "Only extra_body.reasoning.effort is covered. Review other reasoning settings separately.")
    effort = obj.get("reasoning_effort", extra.get("reasoning", {}).get("effort", "low"))
    require(effort in ("low", "medium", "high"), "This check covers low, medium and high effort.")
    return obj, catalog["prices_as_of"]


def capture(adapter, model, options):
    import httpx
    import litellm

    base = "https://" + adapter + ".invalid/api/v1"
    key = "synthetic-" + adapter
    sent = []

    def reply(_transport, request):
        sent.append(request)
        return httpx.Response(200, json={
            "id": "fixture", "object": "chat.completion", "created": 1, "model": model,
            "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "OK"}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 1, "total_tokens": 11},
        })

    with patch.object(httpx.HTTPTransport, "handle_request", reply):
        try:
            litellm.completion(
                model=adapter + "/" + model, api_base=base, api_key=key,
                messages=deepcopy(MESSAGES), max_retries=0, num_retries=0, timeout=5,
                **deepcopy(options),
            )
        except litellm.UnsupportedParamsError as exc:
            if "temperature" in options and "temperature" in str(exc):
                raise Stop(f"{adapter} rejected temperature. Review sampling and reasoning together. "
                           "Do not silently drop the setting.") from None
            raise Stop(f"{adapter} rejected a parameter. Review the model’s supported options.") from None
    require(len(sent) == 1, f"{adapter} must make exactly one synthetic request.")
    request = sent[0]
    require(request.method == "POST" and str(request.url) == base + "/chat/completions"
            and request.headers.get("authorization") == "Bearer " + key,
            f"{adapter} changed the expected endpoint or dummy authorization.")
    return json.loads(request.content, object_pairs_hook=unique)


def check_body(adapter, body, expected):
    wire = deepcopy(body)
    fields = wire.keys() & CAPS
    require(len(fields) == 1, f"{adapter} lost or duplicated the output cap.")
    cap = next(iter(fields))
    wire["max_tokens"] = wire.pop(cap)
    usage = wire.pop("usage", None)
    require(usage is None or usage == {"include": True}, f"{adapter} changed usage settings.")
    require(wire.pop("stream", False) is False, f"{adapter} changed the streaming setting.")
    # Compare both adapters to the input, so even a shared omission fails.
    for field in ("model", "provider", "reasoning", "reasoning_effort", "max_tokens", "temperature"):
        require(json.dumps(wire.get(field), sort_keys=True) == json.dumps(expected.get(field), sort_keys=True),
                f"{adapter} changed {field}. Check the serialized request before migrating.")
    require(wire == expected, f"{adapter} changed the synthetic prompt or added unexpected fields.")
    return {"capField": cap, "usageInclude": usage is not None}


def compare(obj, stamp):
    options = dict(obj)
    model = options.pop("model").removeprefix("openrouter/")
    expected = {"model": model, "messages": MESSAGES, **options}
    expected.update(expected.pop("extra_body", {}))
    expected.pop("stream", None)
    if "max_completion_tokens" in expected:
        expected["max_tokens"] = expected.pop("max_completion_tokens")
    checks = {a: check_body(a, capture(a, model, options), expected) for a in ("openrouter", "openai")}
    return {
        "check": "local serialization only", "catalogAsOf": stamp,
        "wireModel": model, "wireSettings": checks,
        "jarbirdArguments": {"model": "openai/" + model, "api_base": "https://jarbird.com/api/v1",
                             **options, "num_retries": 0, "max_retries": 0},
        "next": "Review these options. Supply a separate Jarbird key explicitly only for an intended paid call.",
    }


def offline(event, _args):
    if event in ("socket.connect", "socket.getaddrinfo", "socket.sendto", "socket.sendmsg"):
        NETWORK_ATTEMPTS.append(event)
        raise PermissionError("Local serialization only")
    if event in ("subprocess.Popen", "os.system"):
        raise PermissionError("No child processes")


def main():
    try:
        require(len(sys.argv) == 1 and not sys.stdin.isatty(), "Usage: python check.py < sonnet.json")
        obj, stamp = parse(sys.stdin.buffer.read(4097))
        require(all(version(k) == v for k, v in PINS.items()), "Install the pinned versions in the README.")
        env = {"LITELLM_LOCAL_MODEL_COST_MAP": "True", "LITELLM_LOG": "ERROR",
               "LITELLM_TELEMETRY": "False", "DO_NOT_TRACK": "1", "PYTHON_DOTENV_DISABLED": "1"}
        with TemporaryDirectory() as home, patch.dict(os.environ, dict(env, HOME=home), clear=True), \
                redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            import litellm
            litellm.suppress_debug_info = True
            litellm.telemetry = False
            result = compare(obj, stamp)
            require(not NETWORK_ATTEMPTS, "An unexpected network attempt was blocked.")
    except Stop as issue:
        print(str(issue), file=sys.stderr)
        return 1
    except Exception:
        print("Check failed. Verify the catalog and pinned packages in a clean environment.", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.addaudithook(offline)
    sys.exit(main())
