# Brute

Brute is a perpetuals exchange on Solana devnet. One wallet and one balance of test BRUTE let you trade SOL, BTC, ETH, gold, silver, EUR/USD, Apple and Tesla. A trader can go long or short without holding the underlying asset. The Solana program holds collateral, records the entry price and settles the difference when the position closes.

**Live on devnet** · [https://brute.up.railway.app](https://brute.up.railway.app)

| Deployment | Details |
| --- | --- |
| Program ID | [`DS5WZYJHzes3oa19eX6hiZU15d782AhZKRVkuUkXfu3Y`](https://explorer.solana.com/address/DS5WZYJHzes3oa19eX6hiZU15d782AhZKRVkuUkXfu3Y?cluster=devnet) |
| Protocol account | [`64bNDZsp173DD5MpXtg7CSJK1fekZyF4EfTdPPEWCC8R`](https://explorer.solana.com/address/64bNDZsp173DD5MpXtg7CSJK1fekZyF4EfTdPPEWCC8R?cluster=devnet) |
| BRUTE collateral mint | [`CSQrXHzLnVQMhrskW21Qepsz7jdxTkoo4qDkm2qNgHpc`](https://explorer.solana.com/address/CSQrXHzLnVQMhrskW21Qepsz7jdxTkoo4qDkm2qNgHpc?cluster=devnet) |
| API readiness | [https://brute.up.railway.app/api/ready](https://brute.up.railway.app/api/ready) |
| Network | Solana devnet |

[Open the terminal](https://brute.up.railway.app/trade/sol-usd) · [Get test BRUTE](https://brute.up.railway.app/settings#faucet)

![Brute’s SOL/USD terminal with the reference chart, order book and devnet order ticket](docs/images/trading-terminal.webp)

## How a trade works

1. **Fund the wallet.** Connect a Solana wallet through Privy, or sign in with email to create an embedded wallet. The hosted faucet mints 10,000 test BRUTE to the wallet. Keep some devnet SOL in the same wallet for transaction fees and account rent.
2. **Deposit collateral.** A signed deposit transfers BRUTE into the protocol vault. The program credits the trader’s on-chain account. The portfolio distinguishes the wallet balance from collateral available to trade.
3. **Open a position.** Pick a market, a direction and a size. The program checks available collateral, leverage, open interest and skew. It records the verified Pyth entry price, deducts the opening fee from the committed margin and stores one position per wallet and market.
4. **Close and withdraw.** A manual close uses a fresh Pyth price to settle margin, profit or loss, and accrued funding. Settlement credits the trader’s protocol account. A separate withdrawal moves available BRUTE back to the wallet.

For example, a SOL long with 100 BRUTE of margin at 2× has $200 of exposure. At the configured 0.10% opening fee, the position starts with 99.80 BRUTE. A 2% price rise adds 4 BRUTE. With zero accrued funding, closing returns **103.80 BRUTE** to available collateral. The protocol reserve covers the gain. The same price move costs a short 4 BRUTE.

Funding depends on the balance of long and short exposure in that Brute market. When longs outweigh shorts, longs pay funding and shorts accrue it. A position becomes eligible for liquidation when its margin plus unrealized profit or loss, less funding owed, falls below the market’s maintenance requirement.

You can follow an actual devnet short from opening to withdrawal and compare the signatures with the events returned by the API. [Open transaction](https://explorer.solana.com/tx/bjT3E93FPPJDgq1N7L1AkX56EXYE88J2wJrNKkscwnxm7BQEKamxEQcMheRzpVesWuecrLkJfDXV1XhqNgaJuBU?cluster=devnet) · [Close transaction](https://explorer.solana.com/tx/5f3tXvQuVSfiBSuCdbrjD3CGcYjc2XPAU9vdpBms5koe146AdL4Xa8ENxoUWUm9nz2KvC1cBBVt1ejTTU1NZbhGS?cluster=devnet) · [Indexed wallet history](https://brute.up.railway.app/api/trades?address=DRi6Y9VScnSfkkG9t38T3ZvnrkbYDxEbrd2eZmrAHsJ1)

## Architecture

The terminal has two paths into the system. The wallet sends signed trades to Solana. The web API serves charts and history, mints test collateral through the faucet and accepts signed trigger orders. Closing a browser tab leaves an open position on-chain and a pending trigger in Postgres.

```mermaid
flowchart TB
    UI["Browser · Next.js terminal + Privy"]
    REF["Hyperliquid reference feeds"] -->|"depth, trades, market stats"| UI
    UI -->|"wallet-signed deposits, trades, withdrawals"| PERPS
    UI -->|"history, candles, faucet, triggers"| API

    subgraph railway["Railway"]
        API["Next.js API"] <-->|"history and signed orders"| DB[("Postgres")]
        DB -->|"pending triggers"| K["Trigger keeper"]
        I["Event indexer"] -->|"decoded events and checkpoint"| DB
        L["Liquidation worker"]
    end

    subgraph devnet["Solana devnet"]
        PERPS["Brute perpetuals program"] -->|"moves collateral"| VAULT["SPL token vault"]
        MINT["BRUTE mint"]
        PYTH["Pyth price accounts"] -->|"verified settlement price"| PERPS
    end

    API -->|"faucet mints test BRUTE"| MINT
    PERPS -->|"finalized transaction logs"| I
    K -->|"execute eligible trigger"| PERPS
    L -->|"liquidate eligible position"| PERPS
```

| Component | What it owns |
| --- | --- |
| Terminal and market data | Hyperliquid supplies reference depth, trades and venue statistics. The candle API tries Pyth Benchmarks, then Hyperliquid. The chart labels its source. Brute executes at the verified on-chain Pyth price. |
| Solana program | Owns protocol and market state, trader balances, positions, fees and reserve accounting. Price-sensitive instructions check the oracle owner, feed ID, verification level, freshness and confidence. A price older than 60 seconds blocks execution. |
| Trigger keeper | Reads signed take-profit and stop-loss requests from Postgres. The registered keeper submits a close, and the program checks the position and trigger threshold again. With a Hermes credential and devnet SOL, the keeper can also relay fresh signed Pyth updates. |
| Liquidation worker | Scans positions and submits candidates. The program recalculates equity and maintenance margin before accepting a liquidation. |
| Event indexer | Reads finalized program transactions and writes decoded events and a checkpoint to Postgres. A confirmed wallet balance can update before its trade appears in history. |

Choose **Signal → Analyze** in the terminal to request an analysis of recent five-minute candles and the oracle price. The signal API supports Claude and OpenCode, falls back to momentum rules, and returns **WAIT** when the data is insufficient. Every position still requires a wallet signature.

## Run locally

This setup runs the web app, API and database on your machine against the **existing Solana devnet program**. It needs Node.js 24, npm, and PostgreSQL. The example below starts PostgreSQL 18 with Docker. Rust and Anchor are only needed for program development.

### 1. Install the app

```bash
git clone https://github.com/divi2806/brute.git
cd brute/app
cp .env.example .env
npm ci
```

The example environment contains the public devnet RPC, program ID and BRUTE mint. You can browse markets with those defaults. For wallet login, set `NEXT_PUBLIC_PRIVY_APP_ID` in `app/.env` to your development Privy app ID, enable Solana wallet and email login in Privy, and allow `http://localhost:3000`. The browser integration uses the public ID only. Restart Next.js after editing the file.

### 2. Start Postgres and apply the schema

These commands use the same database name, user and password as `app/.env.example`. The database port binds to the loopback interface. If you already run Postgres, create an empty database, set `DATABASE_URL` to its connection string and skip the Docker commands.

```bash
docker run -d --name brute-postgres \
  -p 127.0.0.1:5432:5432 \
  -e POSTGRES_DB=brute \
  -e POSTGRES_USER=user \
  -e POSTGRES_PASSWORD=password \
  -v brute-pgdata:/var/lib/postgresql \
  postgres:18
until docker exec brute-postgres pg_isready -h 127.0.0.1 -U user -d brute; do sleep 1; done

npm run db:generate
npm run db:deploy
```

On subsequent runs, use `docker start brute-postgres` to reuse the database.

### 3. Start the terminal and indexer

Start the web server from `brute/app`.

```bash
npm run dev
```

Open [the local SOL terminal](http://localhost:3000/trade/sol-usd). To populate your local trade history, start the read-only indexer in a second terminal from `brute/app`.

```bash
WORKER_ROLE=indexer node --env-file=.env --import tsx scripts/railway-worker.ts
```

The first pass reads up to 100 finalized program transactions. Later passes resume from the saved checkpoint. If the public RPC rate-limits transaction history, point `SOLANA_RPC_URL` at a devnet RPC with transaction history. `NEXT_PUBLIC_SOLANA_RPC_URL` controls the browser connection separately.

For a first local trade, connect the same external wallet on localhost and at the **hosted faucet**, then claim test BRUTE. The program and mint are shared with the public deployment, so the tokens are available to deposit from localhost. Your local database holds its own history and orders.

### Operator services

The local terminal can deposit, open, close and withdraw with a funded wallet. Running your own faucet or automated closes requires additional server-side configuration.

| Service | Configuration |
| --- | --- |
| Faucet | `BRUTE_FAUCET_AUTHORITY` is the mint authority’s secret key in JSON byte-array format. Use the hosted faucet for the public mint. |
| Trigger keeper | Set `BRUTE_TRIGGER_ORDERS_ENABLED=true` on the API and keeper. Give the worker its registered signer via `KEEPER_KEYPAIR_PATH` or `KEEPER_PRIVATE_KEY`. It needs devnet SOL. `PYTH_API_KEY` enables the optional Hermes relay. |
| Liquidator | Give this worker a separate funded devnet signer. It uses the same signer variable names in its own environment. |
| Signal provider | Set `ANTHROPIC_API_KEY` for Claude and optionally `ANTHROPIC_MODEL`. For OpenCode, set `OPENCODE_API_KEY`. `LLM_BASE_URL` and `LLM_MODEL` select a compatible endpoint and model. |

Start each configured worker from `brute/app` in its own process, using the indexer command above with `WORKER_ROLE=keeper` or `WORKER_ROLE=liquidator`. For a deployment with your own mint and authorities, follow the [devnet release runbook](docs/devnet-release.md).

## Verify the setup

Run the app checks from `brute/app`.

```bash
npm test
npm run typecheck
npm run build
```

The app tests cover trigger signatures, wallet signing, signed oracle updates and the signal fallback. From the **repository root**, run the Rust tests for margin, funding, oracle validation and reserve settlement.

```bash
cargo test --locked -p brute-perps --lib
```

`GET /api/health` checks the web process. `GET /api/ready` also checks the deployed protocol, mint, database, indexer progress and worker heartbeats. A local setup with only the web app and indexer will report incomplete readiness because the liquidator has no heartbeat.

For a fully configured deployment, run the read-only smoke check from the repository root.

```bash
node app/scripts/smoke-devnet.mjs https://brute.up.railway.app
```

It checks the terminal, readiness, candles, indexed trades and orders. The [release ledger](docs/devnet-release.md#release-ledger) records the separate wallet-signed acceptance tests.

## Where to read the code

| Path | Start here for |
| --- | --- |
| [programs/brute-perps/src](programs/brute-perps/src) | Anchor instructions, account layouts, oracle validation and settlement math |
| [app/src/components/trading-terminal.tsx](app/src/components/trading-terminal.tsx) | The order ticket, position controls, trigger orders and signal panel |
| [app/src/lib/brute-client.ts](app/src/lib/brute-client.ts) | Building the wallet-signed transactions that call the program |
| [app/src/app/api](app/src/app/api) | Candles, history, faucet, signals, trigger orders and health checks |
| [app/scripts](app/scripts) and [app/prisma](app/prisma) | Indexer, keeper, liquidator, database schema and migrations |

The public deployment uses test collateral. The program has not undergone a mainnet security audit. [Technical overview](docs/TECHNICAL_OVERVIEW.md)
