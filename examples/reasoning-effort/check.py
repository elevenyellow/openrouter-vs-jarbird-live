"""Exercise OpenAI Python serialization with a local transport, synthetic data and no API key."""
import json
import unittest

import httpx
from openai import OpenAI


MODEL = "anthropic/claude-sonnet-5.5"


def serialized_options(**options):
    seen = []

    def local_response(request):
        if request.url != httpx.URL("https://example.invalid/api/v1/chat/completions"):
            raise AssertionError("unexpected request path")
        payload = json.loads(request.content)
        if payload.get("model") != MODEL:
            raise AssertionError("unexpected model")
        seen.append({k: payload[k] for k in ("reasoning", "reasoning_effort") if k in payload})
        return httpx.Response(200, json={
            "id": "synthetic", "model": MODEL, "object": "chat.completion", "created": 1,
            "choices": [{"index": 0, "message": {"role": "assistant", "content": "4"},
                         "finish_reason": "stop"}],
        })

    with httpx.Client(transport=httpx.MockTransport(local_response), trust_env=False) as transport:
        with OpenAI(api_key="synthetic", base_url="https://example.invalid/api/v1",
                    max_retries=0, http_client=transport) as client:
            client.chat.completions.create(
                model=MODEL, max_tokens=256,
                messages=[{"role": "user", "content": "What is 2 + 2?"}], **options,
            )
    if len(seen) != 1:
        raise AssertionError("unexpected request count")
    return seen[0]


class RequestShape(unittest.TestCase):
    def test_one_native_field(self):
        self.assertEqual(serialized_options(reasoning_effort="high"), {"reasoning_effort": "high"})

    def test_one_nested_object(self):
        nested = {"reasoning": {"effort": "high"}}
        self.assertEqual(serialized_options(extra_body=nested), nested)

    def test_extra_body_can_create_a_conflict(self):
        # An integration can append the second field after the caller supplies the first.
        both = serialized_options(reasoning_effort="high", extra_body={"reasoning": {"effort": "high"}})
        self.assertEqual(both, {"reasoning_effort": "high", "reasoning": {"effort": "high"}})


if __name__ == "__main__":
    unittest.main(verbosity=2)
