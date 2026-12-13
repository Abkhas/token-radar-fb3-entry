# The board

The board is the ranked list of pre-token protocols: every watchlist slug, plus the early ones
under the $50M floor, 200 rows, ranks 1..200, each with one implied value.

## The board's rules

1. **The watchlist is the floor, never the ceiling.** Every one of the snapshot's 40 watchlist
   slugs is on the board.
2. **The early radar.** Pre-token protocols under the floor join it, the 160 with the most TVL.
3. **Pre-token means no token on record:** no market cap, no gecko id, no symbol.
4. **Live tokens are set aside.** A protocol whose token trades is shown in the Live token view
   with the market's own market cap. It is never ranked as if its token did not exist.
5. **One value, ranks 1..N, values never rising.** A tie is nudged by one dollar, so the order is
   never ambiguous.
6. **Every row farms:** 3 to 12 concrete steps, each with its cost and its time.

## The ledger

The Ledger tab (and `DATA.ledger` in `data.js`) accounts for every protocol in the snapshot,
exactly once, so nothing is silently dropped. Each protocol gets one disposition, checked in
this order:

| Order | Disposition | Rule |
| --- | --- | --- |
| 1 | on the board | Its slug is ranked (the watchlist first, then the early radar) |
| 2 | exchange | A CEX entry: not a protocol to farm |
| 3 | versioned pool | A release or pool of another protocol (`V2`, `LST`, ...): ranked through its parent, never twice |
| 4 | live token | Its token already trades: its value is the market cap, not the model |
| 5 | above the floor | Pre-token, at or above the $50M floor, off the watchlist |
| 6 | past the early cap | Pre-token and under the floor, but past the 160 the early radar carries |

On this snapshot (2026-11-14): 200 + 335 + 26 + 63 + 56 + 78 = 758. The counts are computed from
the rows on every run, never written down as constants, and the page shows the sum against the
snapshot's own length.
