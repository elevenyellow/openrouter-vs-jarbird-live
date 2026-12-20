"""Embed the same ESM bytes in the single-file demo so it runs from disk."""
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "site/stream-receipt.html"
BEGIN = b"// Begin npm/index.mjs (refresh with python3 bench/sync_stream_demo.py)\n"
END = b"// End npm/index.mjs\n"


def synced() -> bytes:
    source = (ROOT / "npm/index.mjs").read_bytes()
    if b"</script" in source.lower():
        raise ValueError("The module is no longer safe to embed as inline JavaScript")
    page = PAGE.read_bytes()
    if page.count(BEGIN) != 1 or page.count(END) != 1 or page.index(BEGIN) >= page.index(END):
        raise ValueError("Check the stream demo module markers")
    page = page.partition(BEGIN)[0] + BEGIN + source + END + page.partition(END)[2]
    for tag, start in ((b"script", b'<script type="module">'), (b"style", b"<style>")):
        body = page.split(start, 1)[1].split(b"</" + tag + b">", 1)[0]
        digest = b64encode(sha256(body).digest())
        pattern = tag + rb"-src 'sha256-[^']+'"
        page, count = re.subn(pattern, tag + b"-src 'sha256-" + digest + b"'", page)
        if count != 1:
            raise ValueError("Check the stream demo CSP hashes")
    return page


if __name__ == "__main__":
    PAGE.write_bytes(synced())
