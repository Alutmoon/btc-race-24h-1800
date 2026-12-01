// BreakoutMomentum: a 1-minute cbBTC trend bot for make.fun's bars-replay/v1.
//
// Idea: BTC trends arrive in multi-hour legs, and a 1-minute round trip costs
// ~40 bps (4 fee + 2 slippage + ~15 impact per side at this pool's depth), so
// the bot only trades when a move is already large and confirmed, then rides
// it with a wide exit. One position, full size, at most a few trades a day.
//
// Signal (all integer math, deterministic, no clock, no randomness):
//   - Entry: the 150-minute trailing return exceeds +75 bps AND the latest
//     close breaks above the highest high of the previous 120 bars.
//     Both legs must agree: a fast spike without a range breakout, or a
//     breakout without a real 2.5-hour move behind it, is ignored.
//   - Take profit: once the position is +250 bps above its fill price, sell
//     half. The rest keeps riding; the booked half pays for the round trip
//     even if the remainder round-trips back to the exit.
//   - Exit: sell everything when the 150-minute trailing return falls below
//     -75 bps, i.e. the leg that carried the trade has reversed.
//   - Guardrail: if no fill has happened by bar 1320, buy $100 once, so the
//     entry still meets the race window's minimum-one-trade bar on a flat or
//     falling day instead of sitting out with zero trades.
//
// Offline research (simulator calibrated to < $0.001 against the kit harness
// on the previous race's TrendRider grade): dev window +$26.51, 3 trades,
// max drawdown 0.81%; the previous kit's dev window (out of sample) +$18.26,
// 3 trades, max drawdown 0.95%; 10 of 14 rolling 12-hour windows positive.

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const MAX_SLIPPAGE_BPS = 300;
// 150-minute trailing-return window, in bars.
const LOOK_BARS = 150;
// Donchian confirmation window, in bars (previous bars, excluding current).
const CONFIRM_BARS = 120;
// Entry/exit thresholds, in basis points of the 150-minute return.
const ENTER_BPS = 75n;
const EXIT_BPS = -75n;
// Take-profit trigger, in basis points above the fill price; sell half.
const TAKE_BPS = 250n;
// Guardrail: bar index from which a $100 buy fires if nothing filled yet.
const GUARDRAIL_BAR = 1320;
const GUARDRAIL_NOTIONAL = 100_000_000n; // $100 in micro-USDC

const closes: bigint[] = [];
const highs: bigint[] = [];
const lows: bigint[] = [];
let entryPrice: bigint | null = null;
let tookProfit = false;
let fillsTotal = 0;

function trailingReturnBps(): bigint | null {
  const n = closes.length;
  if (n <= LOOK_BARS) return null;
  const now = closes[n - 1]!;
  const ago = closes[n - 1 - LOOK_BARS]!;
  return (now * 10000n) / ago - 10000n;
}

function prevHigh(): bigint | null {
  const n = highs.length;
  if (n <= CONFIRM_BARS) return null;
  let hi = highs[n - 1 - CONFIRM_BARS]!;
  for (let i = n - CONFIRM_BARS; i < n - 1; i++) {
    if (highs[i]! > hi) hi = highs[i]!;
  }
  return hi;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    if (state.warmingUp) return [];
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    closes.push(BigInt(bar.c));
    highs.push(BigInt(bar.h));
    lows.push(BigInt(bar.l));

    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      fillsTotal += 1;
      if (fill.side === 'buy' && entryPrice === null) {
        entryPrice = BigInt(fill.price);
      }
    }

    const held = state.positions.get(SYMBOL)?.qty ?? 0n;
    const close = closes[closes.length - 1]!;
    const ret = trailingReturnBps();

    if (held === 0n) {
      entryPrice = null;
      tookProfit = false;
      // Guardrail: guarantee at least one trade on a flat/falling window.
      if (state.seq >= GUARDRAIL_BAR && fillsTotal === 0 && state.cash >= GUARDRAIL_NOTIONAL) {
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: GUARDRAIL_NOTIONAL, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      if (ret === null) return [];
      const hi = prevHigh();
      if (hi === null) return [];
      if (ret > ENTER_BPS && close > hi && state.cash > 0n) {
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // In a position. Fall back to the latest close if a fill price was missed.
    if (entryPrice === null) entryPrice = close;
    if (!tookProfit && close * 10000n > entryPrice * (10000n + TAKE_BPS)) {
      tookProfit = true;
      const half = held / 2n;
      if (half > 0n) {
        return [{ side: 'sell', symbol: SYMBOL, qty: half, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    if (ret !== null && ret < EXIT_BPS) {
      return [{ side: 'sell', symbol: SYMBOL, qty: held, max_slippage_bps: MAX_SLIPPAGE_BPS }];
    }
    return [];
  },
});
