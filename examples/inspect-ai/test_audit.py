import unittest
from types import SimpleNamespace as Record

from audit import compare, summarize


def sample(receipt="a", *, prompt="123", model="test", tokens=12, cost=0.001):
    call = Record(
        request={"messages": [prompt], "model": model, "max_tokens": tokens,
                 "extra_headers": {"x-irid": receipt}},
        response={"id": receipt, "provider": "mock",
                  "usage": {"cost": cost, "cost_details": {"baseline_cost": 0.002}}},
    )
    event = Record(event="model", model="openai-api/jarbird/" + model, call=call,
                   cache=None, error=None, retries=None)
    return Record(id=1, target="ok", error=None, events=[event], scores=None)


class AuditTests(unittest.TestCase):
    def test_reordering_and_different_correlation_ids(self):
        a = summarize([sample(), sample("b", prompt="x")])
        b = summarize([sample("c", prompt="x"), sample("d", cost=0)])
        self.assertEqual(compare(a, b)["change_usd"], "-0.001")

    def test_change_requires_matching_request_set(self):
        for kwargs in [{"prompt": "x"}, {"tokens": 11}, {"model": "other"}]:
            with self.subTest(kwargs), self.assertRaises(ValueError):
                compare(summarize([sample()]), summarize([sample("b", **kwargs)]))

    def test_no_double_counting(self):
        with self.assertRaises(ValueError):
            summarize([sample(), sample()])
        with self.assertRaises(ValueError):
            compare(summarize([sample()]), summarize([sample()]))

    def test_missing_cost_is_not_free(self):
        for value in [None, False, float("nan"), -1, "0"]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                summarize([sample(cost=value)])

    def test_missing_receipts_and_retries(self):
        for key, value in [("call", None), ("retries", 1), ("error", "timeout")]:
            item = sample()
            setattr(item.events[0], key, value)
            with self.subTest(key=key), self.assertRaises(ValueError):
                summarize([item])
        for key in ["provider", "usage", "id"]:
            item = sample()
            item.events[0].call.response.pop(key)
            with self.subTest(key=key), self.assertRaises(ValueError):
                summarize([item])

    def test_cache_reads_and_other_models(self):
        cached, other = sample("b"), sample("c")
        cached.events[0].cache = "read"
        other.events[0].model = "openrouter/test"
        audit = summarize([sample(), cached, other])
        self.assertEqual(audit[0]["receipts"], 1)
        self.assertEqual(audit[0]["skipped"], {"inspect_cache_reads": 1, "other_model_events": 1})
        with self.assertRaises(ValueError):
            compare(audit, summarize([sample("d")]))
        with self.assertRaises(ValueError):
            summarize([cached, other])
