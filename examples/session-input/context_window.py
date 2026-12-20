# /// script
# requires-python = ">=3.10"
# dependencies = ["marimo"]
# ///

import marimo

__generated_with = "0.26.1"
app = marimo.App(width="medium")


@app.cell
def _():
    import marimo as mo

    return (mo,)


@app.cell(hide_code=True)
def _(mo):
    mo.md("""
    # Will the next call fit?

    Each of four synthetic calls adds a **1,000-token input block**. A block
    can include tool results or a prior reply. Each call can also carry
    earlier blocks. Reserve **1,000 tokens for output** on every call.

    Test the limit on each call separately. Try keeping one earlier block,
    then raise the context limit.
    """)


@app.cell(hide_code=True)
def _(mo):
    window = mo.ui.slider(
        2000, 6000, step=500, value=4000, show_value=True, full_width=True,
        label="Context limit in tokens",
    )
    keep = mo.ui.slider(
        0, 3, step=1, value=1, show_value=True, full_width=True,
        label="Earlier blocks to keep",
    )
    mo.vstack([window, keep])
    return keep, window


@app.function
def plan(limit, retained):
    """Each scenario is a capacity test, even after a request would fail."""
    budget = limit - 1000
    rows = []
    for call in range(1, 5):
        full = 1000 * call
        capped = 1000 * (1 + min(retained, call - 1))
        rows.append((full, capped))
    totals = tuple(sum(series) for series in zip(*rows))
    first_over = tuple(
        next((i for i, size in enumerate(series, 1) if size > budget), None)
        for series in zip(*rows)
    )
    return budget, rows, totals, first_over


@app.cell(hide_code=True)
def _(keep, mo, window):
    _budget, _rows, _totals, _over = plan(window.value, keep.value)
    _scale = max(_budget, 4000)

    def _bar(name, size, color):
        _delta = _budget - size
        _status = "exact fit" if not _delta else (
            f"{_delta:,} spare" if _delta > 0 else f"{-_delta:,} over"
        )
        return f"""
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0 .6em">
          <span>{name}</span><strong>{size:,} · {_status}</strong>
        </div>
        <div aria-hidden="true" style="height:10px;position:relative;
          margin:4px 1px 8px;background:#90909026">
          <div style="height:100%;width:{100*size/_scale}%;background:{color}"></div>
          <div style="position:absolute;top:-2px;bottom:-2px;left:{100*_budget/_scale}%;
            border-left:2px solid currentColor"></div>
        </div>"""

    _cards = "".join(
        f"""<section style="padding:12px;border:1px solid #8886;border-radius:8px">
          <strong>Call {_i}</strong>
          {_bar('Full history', _full, '#4385ce')}
          {_bar('Limited history', _capped, '#0a9987')}
        </section>"""
        for _i, (_full, _capped) in enumerate(_rows, 1)
    )

    def _outcome(call):
        return "all fit" if call is None else f"first over on call {call}"

    mo.vstack([
        mo.md(f"""
        **{_budget:,} tokens available for input.** The vertical mark shows
        this limit on every bar. A cache read still takes up context space.
        """),
        mo.Html(f"""<div style="display:grid;gap:10px;font-size:.9rem;
            grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))">
            {_cards}</div>"""),
        mo.md(f"""
        Full history totals **{_totals[0]:,}** input tokens ({_outcome(_over[0])}).
        Limited history totals **{_totals[1]:,}** ({_outcome(_over[1])}).

        These totals include all four planned calls, even those over the limit.
        Removing history can change the answer.
        """),
    ])


@app.cell(hide_code=True)
def _(mo):
    third = mo.ui.radio(
        ["Missing", "Zero", "2,000 reads"], value="Missing", inline=True,
        label="Cache counter on call 3",
    )
    mo.vstack([
        mo.md("""
        ## What does a missing cache counter change?

        Use the **full-history** example independently of the capacity test.
        The four calls report 0, 1,000, an unknown count and 2,500 cached
        input tokens. Change only the third counter. A shorter history would
        require its own measurements.
        """),
        third,
    ])
    return (third,)


@app.function
def coverage(counter):
    """Bound the token-weighted share using only the available counts."""
    third = {"Missing": None, "Zero": 0, "2,000 reads": 2000}[counter]
    pairs = [(1000, 0), (2000, 1000), (3000, third), (4000, 2500)]
    total = sum(size for size, _ in pairs)
    known = sum(size for size, count in pairs if count is not None)
    reads = sum(count for _, count in pairs if count is not None)
    low = 100 * reads / total
    high = 100 * (reads + total - known) / total
    return reads, known, 100 * reads / known, low, high


@app.cell(hide_code=True)
def _(mo, third):
    _reads, _known, _pct, _low, _high = coverage(third.value)
    _session = (
        f"**Unknown.** The loose bounds are **{_low:g}% to {_high:g}%** "
        "if call 3 read anywhere from 0 to 3,000 tokens from cache."
        if _low != _high else
        f"**{_low:g}%.** All four calls now report a count."
    )
    mo.md(f"""
    **Reported share** · {_reads:,} reads ÷ {_known:,} input tokens with
    counters = **{_pct:g}%**.

    **Whole session** · {_session}

    The denominator includes every input token with a reported counter, even
    when that counter is zero. These counts cannot establish a bill.
    """)


if __name__ == "__main__":
    app.run()
