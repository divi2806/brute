import * as anchor from "@coral-xyz/anchor";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { Buffer } from "node:buffer";
import { FEEDS, MARKETS, symbolBytes, type FeedKey } from "../app/src/lib/feeds";

const MICRO = 1_000_000;
const PYTH_PUSH_ORACLE_PROGRAM_ID = new PublicKey(
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT",
);

function getPythPriceFeedAccount(feedKey: FeedKey) {
  const shard = Buffer.alloc(2);
  shard.writeUint16LE(0, 0);
  return PublicKey.findProgramAddressSync(
    [shard, Buffer.from(FEEDS[feedKey].replace("0x", ""), "hex")],
    PYTH_PUSH_ORACLE_PROGRAM_ID,
  )[0];
}

function userPda(owner: PublicKey, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("user"), owner.toBuffer()],
    programId,
  )[0];
}

function marketPda(marketKey: string, programId: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("market"), Buffer.from(symbolBytes(marketKey))],
    programId,
  )[0];
}

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.BrutePerps;
  const keeper = provider.wallet.publicKey;
  const protocol = PublicKey.findProgramAddressSync(
    [Buffer.from("protocol")],
    program.programId,
  )[0];
  const keeperUser = userPda(keeper, program.programId);

  if (!(await provider.connection.getAccountInfo(keeperUser))) {
    await program.methods
      .createUserAccount()
      .accounts({
        user: keeper,
        userAccount: keeperUser,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("Created keeper user account", keeperUser.toBase58());
  }

  const positions = await program.account.position.all();
  let liquidated = 0;

  for (const row of positions) {
    const position: any = row.account;
    const market = MARKETS.find(
      (item) => marketPda(item.key, program.programId).toBase58() === position.market.toBase58(),
    );
    if (!market) continue;

    try {
      const signature = await program.methods
        .liquidate()
        .accounts({
          keeper,
          protocol,
          market: position.market,
          position: row.publicKey,
          liquidatedUserAccount: userPda(position.owner, program.programId),
          keeperUser,
          priceUpdate: getPythPriceFeedAccount(market.feedKey),
        })
        .rpc();
      liquidated += 1;
      console.log(
        `Liquidated ${position.owner.toBase58()} ${market.symbol} size ${
          Number(position.sizeUsd) / MICRO
        } tx ${signature}`,
      );
    } catch (error: any) {
      const message = String(error?.message ?? error);
      if (!message.includes("Position is healthy")) {
        console.warn(`Skipped ${row.publicKey.toBase58()}: ${message}`);
      }
    }
  }

  console.log(`Keeper run complete. Liquidated ${liquidated} position(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
