# Brute Technical Walkthrough

This document explains the actual mechanics of Brute: accounts, instructions, price flow, contract math, indexer, keeper, and AI agent.

## High-Level System

Brute is a devnet perps exchange where `BRUTE` is the collateral token. Prices come from Pyth. The frontend displays streaming prices from Hermes, but the program settles trades only after verifying the on-chain Pyth price account.

Core parts:

- `programs/brute-perps`: Anchor program.
- `app/src/app`: Next.js app and API routes.
- `app/prisma/schema.prisma`: Postgres schema for indexed events and trigger orders.
- `app/scripts/index-program-events.ts`: backfills Anchor events from program logs.
- `app/scripts/keeper-trigger-orders.ts`: executes active TP/SL orders.
- `app/src/app/api/agent/signal/route.ts`: AI signal route.

## Program Accounts

| Account | PDA seeds | Purpose |
| --- | --- | --- |
| `Protocol` | `[b"protocol"]` | Global protocol config, authority, BRUTE mint, vault, pause flag, fee accounting, insurance fund. |
| `Vault authority` | `[b"vault_authority"]` | PDA signer that owns the BRUTE vault token account. |
| `Market` | `[b"market", symbol_bytes]` | One market config and state: feed ID, leverage, margin, fees, OI, funding. |
| `UserAccount` | `[b"user", owner]` | User collateral ledger: owner, deposited collateral, reserved collateral. |
| `Position` | `[b"position", owner, market]` | One open position for a user and market. |

## Instructions

### `initialize`

Creates the protocol state. It stores the protocol authority, BRUTE mint, vault token account, vault authority bump, pause flag, fee accounting, and insurance accounting.

### `set_paused`

Admin-only circuit breaker. When paused, trading-sensitive instructions reject new risk.

### `create_market`

Admin creates a market with:

- symbol and display metadata,
- Pyth feed ID,
- max leverage,
- taker fee basis points,
- maintenance margin basis points,
- active/inactive state,
- funding index state,
- long and short open interest counters.

### `set_market_active`

Admin toggles one market. This is useful for stale feeds, closed demos, or turning off a market without pausing the whole protocol.

### `create_user_account`

Creates the canonical user PDA at `[b"user", owner]`. This PDA matters because deposits, withdrawals, liquidation settlement, and close settlement must all resolve to the real user account, not an arbitrary account with matching data.

### `deposit_collateral`

Transfers BRUTE from the user's associated token account into the protocol vault, then increases `user.collateral_usd`.

In devnet, BRUTE is treated as a 1 USD-style collateral unit in protocol accounting.

### `withdraw_collateral`

Checks free collateral:

```text
free_collateral = collateral_usd - reserved_collateral_usd
```

If the requested amount is free, the vault authority PDA signs a token transfer from the vault to the user's token account.

### `open_position`

The program verifies:

- protocol is not paused,
- market is active,
- Pyth price account is valid for the market feed,
- price is fresh,
- confidence is inside allowed bounds,
- requested size is under protocol max position size,
- user collateral covers initial leverage,
- market open interest and skew limits remain valid after the trade.

Then it charges taker fee, reserves collateral, stores entry price and entry funding index, updates OI, and emits `PositionOpened`.

### `close_position`

The owner closes their position. The program verifies a fresh Pyth price, computes PnL and funding payment, releases reserved collateral, credits or debits the user's collateral ledger, updates market OI, and emits `PositionClosed`.

### `execute_trigger`

The API verifies the owner's signed price, direction and position details. The keeper verifies the stored intent and submits the close as protocol authority. The program checks the position's opening time, size, side and the verified Pyth price before settlement. This instruction requires a program upgrade from the earlier devnet helper.

### `liquidate`

Anyone can liquidate an unhealthy position. The program validates the canonical liquidated user PDA and keeper user PDA using seeds, verifies fresh oracle price, checks maintenance margin, closes the position, pays a liquidation bonus when possible, and records bad debt against insurance accounting when needed.

### `update_funding`

Updates the long and short funding indexes based on market skew. The side with heavier open interest pays the lighter side over time.

### `collect_fees`

Moves pending protocol fees into protocol fee accounting. This makes taker fees visible and withdrawable rather than silently sitting in the token vault.

### `withdraw_fees`

Admin withdrawal of collected fees from the vault to a fee receiver token account.

## Oracle Verification

The frontend uses Hermes SSE for display, but the Anchor program uses the provided on-chain Pyth price update/account for settlement.

The oracle code checks:

- account owner is the expected Pyth receiver/program owner,
- account discriminator/layout is correct,
- update is marked verified,
- feed ID matches the market's stored feed ID,
- publish time is fresh enough,
- confidence interval is acceptable,
- exponent and price are normalized to micro USD.

The result is a signed micro-USD price:

```text
price_micro_usd = normalized_price * 1_000_000
```

## Math Model

Brute uses integer math. USD values are represented in micro units.

```text
MICRO = 1_000_000
$1.00 = 1_000_000
$100.00 = 100_000_000
```

### Leverage

At open:

```text
collateral_usd * max_leverage >= size_usd
```

Example:

```text
collateral = $100
max_leverage = 10
max_position_size = $1,000
```

### Taker Fee

```text
taker_fee = size_usd * taker_fee_bps / 10_000
position_collateral = collateral_usd - taker_fee
```

If size is `$1,000` and fee is `10 bps`, the fee is `$1`.

### PnL

```text
price_delta = exit_price - entry_price
raw_pnl = price_delta * size_usd / entry_price
long_pnl = raw_pnl
short_pnl = -raw_pnl
```

Example long:

```text
entry = $100
exit = $110
size = $1,000
raw_pnl = ($10 * $1,000) / $100 = $100
```

Example short:

```text
entry = $100
exit = $110
size = $1,000
short_pnl = -$100
```

### Funding

Funding nudges crowded-side traders to pay the lighter side.

```text
total_oi = long_oi + short_oi
skew = long_oi - short_oi
skew_scaled = skew * FUNDING_SCALE / total_oi
funding_delta = skew_scaled * MAX_FUNDING_RATE_BPS / 10_000 * elapsed_seconds / 28_800
```

`28_800` seconds is 8 hours. The program accumulates funding indexes. A position stores the funding index when opened.

At close/liquidation:

```text
funding_payment = (current_index - entry_index) * size_usd / FUNDING_SCALE
```

Long positions pay positive long funding deltas. Shorts have the inverse exposure.

### Effective Collateral

```text
effective_collateral = position_collateral + pnl - funding_payment
```

If effective collateral is positive, the user can receive settlement credit. If it is negative, the loss is absorbed through reserved collateral and, if needed, insurance/bad-debt accounting.

### Liquidation

```text
maintenance_margin = size_usd * maintenance_margin_bps / 10_000
liquidatable = effective_collateral < maintenance_margin
liquidation_bonus = size_usd * 50 / 10_000
```

The liquidator receives a bonus when the position has enough remaining value. If not, the protocol records bad debt.

### Open Interest And Skew Controls

Risk checks include:

```text
max_position_size = $50,000
max_market_open_interest = $500,000
max_market_skew = 7,000 bps
```

The skew check prevents one side of a market from becoming too dominant relative to total open interest.

## Events And Indexer

The program emits Anchor events:

- `CollateralDeposited`
- `CollateralWithdrawn`
- `PositionOpened`
- `PositionClosed`
- `PositionLiquidated`

The indexer script reads recent program transactions, parses program logs, and stores structured rows in Postgres:

```bash
npm --prefix app run indexer:backfill
```

The frontend trade history API reads those rows:

```http
GET /api/trades
```

If the DB has no rows yet, the route can fall back to lightweight RPC signature data, but the structured path is the intended product path.

## TP/SL Orders

Trigger orders are off-chain in Postgres:

- `TAKE_PROFIT`
- `STOP_LOSS`

The UI creates orders through:

```http
POST /api/orders
```

The keeper checks active orders and executes eligible closes:

```bash
npm --prefix app run keeper:orders
```

This is enough for a devnet demo. For mainnet, trigger orders should be represented by signed user intent, on-chain order accounts, or another verifiable authorization model.

## AI Signal Agent

Endpoint:

```http
POST /api/agent/signal
```

Payload:

```json
{ "marketKey": "BTCUSD" }
```

The endpoint:

1. Fetches current Pyth price for the market.
2. Fetches recent candles from `/api/candles`.
3. Computes simple features such as recent average, prior average, range, and momentum bps.
4. Calls OpenCode-compatible chat completions with `LLM_BASE_URL`, `LLM_MODEL`, and `OPENCODE_API_KEY`.
5. Returns compact JSON with `LONG`, `SHORT`, or `WAIT`.

The terminal displays the result under **Signal**. When OpenCode is unavailable, the original momentum calculation uses the two closing-price averages. Stale or insufficient data returns WAIT with no proposed levels. Analysis never submits an order.

## Frontend Pages

| Area | Purpose |
| --- | --- |
| Home | Product overview and market discovery. |
| Trade | Main trading terminal, chart, trade ticket, AI signal, faucet/deposit/withdraw, positions. |
| Portfolio | User positions, balances, accounting, and history. |
| Settings | First-time user guide, faucet, devnet config, and operational status. |
| Architecture | Simplified system diagram and flow explanation. |
