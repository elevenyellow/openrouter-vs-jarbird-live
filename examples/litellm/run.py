"""One fixed LiteLLM arithmetic check. Network use requires --billable."""
from decimal import Decimal
import json
import os
import re
import sys

BASE = "https://jarbird.com/api/v1"
MODEL = "anthropic/claude-sonnet-5.5"
QUESTION = "What is 17 times 3? Reply with the number only."


def receipt(raw, reply):
    """Read JarBird's receipt from the HTTP response before SDK normalization."""
    data = json.loads(raw, parse_float=Decimal)
    choice, = data["choices"]
    message = choice["message"]
    if (data.get("error") is not None or data.get("model") != MODEL or choice["finish_reason"] != "stop"
            or choice.get("error") is not None or message.get("refusal") or message["role"] != "assistant"
            or not isinstance(reply, str) or not reply.strip() or reply != message["content"]):
        raise ValueError("Incomplete or inconsistent reply")
    provider = data["provider"]
    if not isinstance(provider, str) or not re.fullmatch("[a-z][a-z0-9_-]{0,31}", provider):
        raise ValueError("Invalid provider")
    usage = data["usage"]
    cost, baseline = usage["cost"], usage["cost_details"]["baseline_cost"]
    for value in (cost, baseline):
        if type(value) not in (int, Decimal) or not Decimal(value).is_finite() or value < 0:
            raise ValueError("Invalid receipt amount")
    if cost > baseline or baseline == 0:
        raise ValueError("Invalid price comparison")
    return {
        "requestedModel": MODEL,
        "provider": provider,
        "correct": reply.strip() == "51",
        "billedUsd": str(cost),
        "openRouterListUsd": str(baseline),
        "atListPrice": cost == baseline,
    }


class ClientEnvironmentError(ValueError):
    """Client defaults might forward extra headers to another service."""


def ask(base, key):
    if not key or not key.strip():
        raise ValueError("Missing JarBird key")
    # These SDK defaults can add credentials or organization metadata even with an explicit key.
    if any(os.environ.get(name) for name in (
        "OPENAI_CUSTOM_HEADERS", "OPENAI_ORG_ID", "OPENAI_PROJECT_ID", "OPENAI_ADMIN_KEY",
    )):
        raise ClientEnvironmentError("Use a clean client environment")
    os.environ["LITELLM_LOCAL_MODEL_COST_MAP"] = "True"
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    os.environ["LITELLM_LOG"] = "ERROR"
    import httpx
    import litellm
    from openai import OpenAI

    litellm.suppress_debug_info = True
    sent = False
    bodies = []

    def check_request(request):
        nonlocal sent
        if sent or request.method != "POST" or str(request.url) != base + "/chat/completions":
            raise ValueError("Unexpected request")
        if request.headers.get("Authorization") != "Bearer " + key:
            raise ValueError("Unexpected credential")
        payload = json.loads(request.content)
        if payload != {
            "model": MODEL, "max_tokens": 128, "reasoning_effort": "low",
            "messages": [{"role": "user", "content": QUESTION}],
        }:
            raise ValueError("Unexpected request options")
        sent = True

    def read_response(response):
        if response.status_code == 200:
            bodies.append(response.read())

    hooks = {"request": [check_request], "response": [read_response]}
    with httpx.Client(event_hooks=hooks, trust_env=False, follow_redirects=False) as transport:
        client = OpenAI(api_key=key, base_url=base, http_client=transport, max_retries=0, timeout=60)
        result = litellm.completion(
            model="openai/" + MODEL, api_base=base, api_key=key, client=client,
            messages=[{"role": "user", "content": QUESTION}],
            reasoning_effort="low", max_tokens=128, timeout=60,
            num_retries=0, max_retries=0,
        )
    raw, = bodies
    return receipt(raw, result.choices[0].message.content)


def main(args):
    if args != ["--billable"]:
        print("No request sent. Run python check.py for synthetic tests.")
        return 0 if not args else 2
    key = os.environ.get("JARBIRD_API_KEY", "").strip()
    if not key:
        print("Set JARBIRD_API_KEY first. No request sent.", file=sys.stderr)
        return 2
    try:
        report = ask(BASE, key)
    except ClientEnvironmentError:
        print("Remove OpenAI custom headers, organization, project and admin settings. No request sent.", file=sys.stderr)
        return 2
    except Exception:
        print("Reply or charge unconfirmed. Check dashboard Requests before trying again.", file=sys.stderr)
        return 1
    print(json.dumps(report, indent=2))
    return 0 if report["correct"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
