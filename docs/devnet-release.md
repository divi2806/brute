# Public devnet release

The Brute Railway project hosts the Next.js terminal and API, Postgres, a finalized event indexer, a trigger keeper, and a liquidation worker. Wallets sign transactions on Solana devnet. Postgres stores indexed history and signed trigger requests. The Solana program owns balances, positions, limits, and settlement.

[Terminal](https://brute-public-devnet.up.railway.app/trade/sol-usd) · [Live readiness](https://brute-public-devnet.up.railway.app/api/ready) · [Railway project](https://railway.com/project/7eb94f26-8610-4245-bfd5-b68f4c6216cd)
## Release ledger

| Component | Evidence and acceptance |
| --- | --- |
| Web/API | The Railway domain served the landing page and SOL terminal at 1512 px and 390 px. Health, candle history, orders and indexed trades passed the public HTTP checks. Readiness returned 503 while the program was absent and the indexer had no finalized transaction to checkpoint. |
| Database | New Postgres volume and four Prisma migrations applied. Each hosted service has its own database login with table-specific grants. The Railway web service uses private networking, TLS and a three-connection pool per replica. |
| Collateral | The six-decimal devnet BRUTE mint is `CSQrXHzLnVQMhrskW21Qepsz7jdxTkoo4qDkm2qNgHpc`. A hosted faucet claim finalized. A repeated claim returned HTTP 429. [Confirmed devnet transaction](https://explorer.solana.com/tx/58BMbD2Ya4YyssKcxfsb2k3GJnRe7v8ZJixBb5yBmzckEgke9F3i3Rb8eSdrNsbSW6vBN7qXwiisJDaiuQcCgMbN?cluster=devnet) |
| Program | Target `DS5WZYJHzes3oa19eX6hiZU15d782AhZKRVkuUkXfu3Y`. Deployment requires additional devnet SOL in fee payer `9qD4gVeQuFT7oBXWvGJ5Kj7y8yGFowAaou7GoPtNCTU8`. Check the executable and program-data account before treating the address as live. |
| Workers | All three worker services deployed. An operating process can still have a failed work cycle. Check the heartbeat and the logs. The keeper needs the initialized protocol and its registered signing key. |
| Markets | Bootstrap creates eight market PDAs, checks the configured mint and authority, and seeds 100,000 test BRUTE into the settlement reserve before creating the first market. |
| Verification | A local validator exercised initialization, reserve funding, deposit, long, short, normal close, authorized trigger close, rejected trigger, and withdrawal. The hosted acceptance flow below remains the public-trading release gate. |

The previous deployment at brute-tan.vercel.app used a different program, mint and database. Users with balances or positions there need that deployment to manage them.

## Finish the on-chain release

1. **Fund and verify.** Transfer devnet SOL to the fee payer above. The public RPC no longer serves airdrops. Use the [official devnet faucet](https://faucet.solana.com/). The target binary was 524,320 bytes during verification. Query current rent and allow for the upload buffer, execution fees, and account creation. This deployment uses devnet test SOL throughout.
2. **Deploy the binary.** On the release machine, use the Agave toolchain that provides cargo-build-sbf 4.x with platform-tools v1.57. The key directory holds the program identity, bootstrap, keeper and faucet signers. The wallet selected below is the upgrade authority. Store encrypted backups under the operator's control.
3. **Initialize.** Run the bootstrap script with the same program ID and keys. The first initialization requires the upgrade authority's signature. The bootstrap verifies the mint, fills the operational fee wallets to their target balances and creates missing markets. Reuse the same key directory on retries.
4. **Check operation.** Allow two worker cycles. Require HTTP 200 from readiness and a successful signed round trip before announcing that trading is open.

From the repository root on the release machine:

```sh
export PATH="$HOME/.local/share/solana/install/releases/stable-e4e3aa496c639c96c542cf69fb4cb11afdc9862a/solana-release/bin:$PATH"
export BRUTE_DEVNET_KEY_DIR="$HOME/.config/brute/public-devnet"
export BRUTE_UPGRADE_AUTHORITY_KEYPAIR="$HOME/.config/solana/id.json"
export SOLANA_RPC_URL=https://api.devnet.solana.com
solana address --keypair "$BRUTE_UPGRADE_AUTHORITY_KEYPAIR"
solana balance --keypair "$BRUTE_UPGRADE_AUTHORITY_KEYPAIR" --url "$SOLANA_RPC_URL"
bash scripts/deploy.sh --initial
(cd app && npx --no-install tsx scripts/bootstrap-devnet.ts)
bash scripts/deploy.sh --check
node app/scripts/smoke-devnet.mjs https://brute-public-devnet.up.railway.app
```

For later upgrades, preserve the existing program ID and account layouts. Build and test the exact revision, archive the previous binary and IDL, then use `bash scripts/deploy.sh --upgrade`. Reuse the deployment buffer for an interrupted upload. Check the program deploy slot after confirmation.

## Service configuration

| Service | Settings |
| --- | --- |
| Railway web/API | Upload `app` as the build root. Set `RAILWAY_DOCKERFILE_PATH=Dockerfile.web` and `PORT=3000`. Route the public domain to port 3000 and set the deployment healthcheck to `/api/health`. Set `NEXT_PUBLIC_BRUTE_PROGRAM_ID`, `NEXT_PUBLIC_BRUTE_MINT`, public browser HTTP/WS-capable `NEXT_PUBLIC_SOLANA_RPC_URL`, private `SOLANA_RPC_URL`, and web-role `DATABASE_URL`. Set the dedicated devnet mint signer in the web service’s runtime variable `BRUTE_FAUCET_AUTHORITY`. |
| Indexer | Worker image built from `app/Dockerfile`, `WORKER_ROLE=indexer`, private Railway database URL, same program and RPC. The default cycle is 120 seconds. Use an archival endpoint when recovering old signatures. |
| Trigger keeper | Same image with `WORKER_ROLE=keeper`. Set `KEEPER_PRIVATE_KEY` to the registered trigger signer. Enable `BRUTE_TRIGGER_ORDERS_ENABLED=true` on both keeper and web after verification. The API also checks the keeper heartbeat before accepting a new order. |
| Liquidator | Same image with `WORKER_ROLE=liquidator`. Use a separate funded devnet signer and the liquidator database login. The program checks eligibility for each liquidation. |
| Market data | Pyth on-chain accounts supply settlement prices. The ticket checks the oracle's age and confidence. External depth and market trades are venue reference data. Optional `PYTH_API_KEY` is server-only. A browser-accessible Hermes stream can be configured with `NEXT_PUBLIC_PYTH_HERMES_URL`. |
| AI | Optional `OPENCODE_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` enable market commentary. An unavailable provider or stale input produces an unavailable response. |

The current default RPC is shared. Provision a dedicated devnet endpoint with transaction history and WebSockets before opening to sustained traffic. In one devnet sample, SOL was 17 seconds old and several other markets exceeded the contract’s 60-second settlement limit. Arrange regular Pyth updates for markets advertised as continuously tradable. Restrict the browser credential by origin and quota. Scope the server credential separately and load-test reads, subscriptions, history and confirmations from the hosting regions. [Solana cluster and public RPC guidance](https://solana.com/docs/references/clusters)

## Database and worker releases

For an empty database run `npm ci` and `npm run db:deploy` from `app` with a migration-owner URL. Keep the owner password out of web and worker environments. To adopt a preexisting database, restore a backup into an isolated instance, compare the current schema with the baseline SQL, and resolve the baseline as already applied only when it matches. Then apply subsequent migrations. [Prisma baselining](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining)

The first indexer pass starts with the newest 100 finalized program transactions. Later passes paginate back to the last stored signature. Replaying a transaction repairs decoded fields and preserves existing event IDs. A manual older page uses `INDEX_BEFORE=<oldest-signature> npm run indexer:backfill`. Continue with the oldest signature printed by each run until a page is empty. Each release database belongs to one program and cluster.

For each worker, deploy the same app directory with `railway up app --path-as-root --service <role> --detach` from the repository root. Check `railway logs --service <role> --lines 30` for completed cycles. Deploy the matching web revision from the repository root with `railway up app --path-as-root --service web --environment production --detach`. The web image embeds the public variables during the build. Rebuild when they change. Verify `/api/health` for HTTP availability and `/api/ready` for trading readiness.

## Public acceptance and operations

- Open the public terminal on desktop and a narrow mobile viewport. Check that SOL candles, depth, recent reference trades, and stale-feed states render. An empty Brute trade history is valid for a new deployment.
- With a disposable devnet wallet, claim BRUTE, deposit, open a small SOL position, close it, withdraw, and compare the finalized signatures and amounts with portfolio history after the next indexer cycle.
- Place and cancel a signed trigger. Execute a separate eligible trigger on devnet and reconcile the close with its indexed signature. The keeper is trusted to validate the off-chain wallet intent. The program checks signer, position identity, size, direction, threshold and oracle.
- Monitor `/api/ready`, worker failure logs, fee-payer balances, Pyth publish ages, database capacity, reserve balance and RPC rate limits. Readiness returns 503 on dependency or heartbeat failure. A healthy indexer must continue checking even during quiet markets.
- Railway rejected the requested daily backup schedule because managed backups require its Pro plan. Enable them under an approved plan or schedule encrypted `pg_dump` exports to operator-owned storage. Validate a database restore in a separate database. Update the operator's alert destination and test an alert by stopping a worker in staging. Keep a record of the deployment tree, binary hash, program slot, database migration status and wallet test signatures.
- If new orders fail, disable trigger creation at the web and review pending orders with the keeper operator. Pause markets through the protocol authority when needed. Preserve the order database and finalized signatures during recovery. Roll back the web and worker releases together to a revision compatible with the live program and schema. A web rollback alone cannot revert an on-chain program. [Railway deployments](https://docs.railway.com/deployments)
- Before a real-funds release, separately review the protocol and its economic model, audit the signer and oracle trust assumptions, establish reserve sizing and custody, and resolve or assess production dependency advisories. Public devnet uses test collateral.

## Remaining work in order

| Priority | Owner | Done when |
| --- | --- | --- |
| 1. Devnet funding and initialization | Release operator | The fee payer is funded, the executable is deployed, the reserve and eight market accounts exist, and every enabled worker reports a successful cycle. |
| 2. Public trading acceptance | Release operator | A disposable wallet completes a signed deposit, open, close and withdrawal through the public terminal. Its activity matches the finalized chain and indexed history. |
| 3. Availability | Infrastructure owner | A dedicated RPC meets the expected request load, active markets have fresh settlement feeds, a missed worker heartbeat pages an operator, and a restored backup can serve the API. |
| 4. Release reproducibility | Repository owner | The reviewed source is in version control and the hosting projects deploy a tested revision with a recorded binary hash. The initial deployments were direct CLI uploads. |
| 5. Dependency review | Maintainer | Review or replace the remaining advisories in the runtime dependency tree. The release audit reported zero critical, ten high and seventeen moderate findings after compatible upgrades. Re-run the audit for each release. |
