# BreakoutMomentum — BTC trading bot for make.fun

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Alutmoon/btc-race-24h-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Alutmoon/btc-race-24h-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

Entry for [Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261201-1800) ($100, entries close Wed Dec 2 2026 18:00 UTC).

Trades Coinbase Wrapped BTC (cbBTC) on 1-minute Orca Whirlpool bars with $1,000 paper. `main.ts` (Node 22, standard library + the kit's `vendor/makefun-bars.ts` shim only).

## Strategy

BTC trends arrive in multi-hour legs, and a 1-minute round trip costs ~40 bps (4 fee + 2 slippage + ~15 impact per side at this pool's depth). So the bot only trades when a move is already large and confirmed, then rides it with a wide exit. One position, full size, a few trades a day.

- **Entry:** 150-minute trailing return above +75 bps **and** latest close above the highest high of the previous 120 bars. Both legs must agree.
- **Take profit:** at +250 bps above the fill price, sell half. The booked half pays for the round trip even if the remainder exits at breakeven.
- **Exit:** sell everything when the 150-minute trailing return falls below −75 bps.
- **Guardrail:** if no fill has happened by bar 1320, buy $100 once, so the entry still meets the race window's minimum-one-trade bar on a flat or falling day.

## Results (kit `grade-local`, exact harness)

Dev window (2026-11-30 18:00 → 2026-12-01 18:00 UTC, 1440 bars):

| Metric | Value |
| --- | --- |
| Net PnL | +$28.02 |
| Trades | 3 |
| Max drawdown | 0.81% |
| Fees | $0.81 |
| Determinism | L1 regrade reproduced byte for byte |

Out-of-sample check on the previous race kit's dev window (2026-11-28 → 2026-11-29 UTC), same exact harness: +$20.45, 3 trades, max drawdown 0.95%. 10 of 14 rolling 12-hour windows positive (min −$6.67, mean +$6.40).

## Run it

```sh
# from the unpacked kit for this bounty
node cli/makefun.mjs grade-local --kit . --bot /path/to/this/repo --driver process
```

Deterministic: integer math only, no clock, no randomness, no network, no files outside the repo. Two runs on the same data produce identical orders.
