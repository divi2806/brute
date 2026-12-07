import { Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { BN, Wallet } from "@coral-xyz/anchor";
import { createMint, getMint, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { devnetConnection, deployedProgramId, requireDevnet } from "../src/lib/server-rpc";
import { getProgram, pdas } from "../src/lib/brute-client";
import { MARKETS, feedBytes, symbolBytes } from "../src/lib/feeds";

function signer(path: string) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
}

async function main() {
  const directory = process.env.BRUTE_DEVNET_KEY_DIR;
  const payerPath = process.env.BRUTE_UPGRADE_AUTHORITY_KEYPAIR;
  if (!directory || !payerPath) throw new Error("Set BRUTE_DEVNET_KEY_DIR and BRUTE_UPGRADE_AUTHORITY_KEYPAIR.");
  const rpc = devnetConnection();
  await requireDevnet(rpc);
  const payer = signer(payerPath);
  const balances = [
    ["mint-authority.json", 50_000_000],
    ["protocol-authority.json", 50_000_000],
    ["trigger-keeper.json", 20_000_000],
    ["liquidator.json", 20_000_000],
  ] as const;
  const funding = new Transaction();
  for (const [file, target] of balances) {
    const wallet = signer(join(directory, file)).publicKey;
    const balance = await rpc.getBalance(wallet);
    if (balance < target) funding.add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: wallet, lamports: target - balance }));
  }
  if (funding.instructions.length) await sendAndConfirmTransaction(rpc, funding, [payer], { commitment: "finalized" });
  const mint = signer(join(directory, "mint.json"));
  const faucet = signer(join(directory, "mint-authority.json"));
  const mintAuthority = faucet.publicKey;
  const triggerKeeper = signer(join(directory, "trigger-keeper.json")).publicKey;
  const authority = signer(join(directory, "protocol-authority.json"));
  const program = getProgram(rpc, new Wallet(authority));
  if (!program.programId.equals(deployedProgramId())) throw new Error("Wrong program configuration.");
  if (!await rpc.getAccountInfo(mint.publicKey)) {
    await createMint(rpc, payer, mintAuthority, null, 6, mint, { commitment: "finalized" });
  }
  const token = await getMint(rpc, mint.publicKey);
  if (!token.mintAuthority?.equals(mintAuthority) || token.decimals !== 6) throw new Error("Collateral mint mismatch.");
  console.log(`Verified collateral mint ${mint.publicKey.toBase58()}.`);
  if (!(await rpc.getAccountInfo(program.programId))?.executable) throw new Error("Deploy the program before initializing markets.");
  const protocol = pdas.protocol();
  if (!await rpc.getAccountInfo(protocol)) {
    const vault = Keypair.generate();
    const feeVault = Keypair.generate();
    const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
    const programData = PublicKey.findProgramAddressSync([program.programId.toBytes()], loader)[0];
    await program.methods.initialize(triggerKeeper).accounts({
      authority: authority.publicKey, upgradeAuthority: payer.publicKey, programData, protocol,
      collateralMint: mint.publicKey, vault: vault.publicKey, feeVault: feeVault.publicKey,
      vaultAuthority: pdas.vaultAuthority(), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    }).signers([vault, feeVault, payer]).rpc({commitment:"finalized"});
  }
  const config = await (program.account as any).protocol.fetch(protocol);
  if (!config.collateralMint.equals(mint.publicKey) || !config.authority.equals(authority.publicKey) || !config.triggerKeeper.equals(triggerKeeper)) throw new Error("Protocol configuration mismatch.");
  if (config.totalMarkets === 0 && config.insuranceFund.isZero()) {
    const initialReserve = 100_000_000_000n;
    const source = await getOrCreateAssociatedTokenAccount(rpc, payer, mint.publicKey, authority.publicKey, false, "finalized");
    if (source.amount < initialReserve) await mintTo(rpc, payer, mint.publicKey, source.address, faucet, initialReserve - source.amount, [], {commitment:"finalized"});
    const signature = await program.methods.fundReserve(new BN(initialReserve.toString())).accounts({
      depositor: authority.publicKey, source: source.address, protocol, vault: config.vault, tokenProgram: TOKEN_PROGRAM_ID,
    }).rpc({commitment:"finalized"});
    console.log(`Funded the devnet settlement reserve in ${signature}.`);
  }
  for (const market of MARKETS) {
    const address = pdas.market(market);
    if (await rpc.getAccountInfo(address)) continue;
    const signature = await program.methods.createMarket(symbolBytes(market.key), feedBytes(market.feedKey), market.maxLeverage, market.maintMarginBps, market.takerFeeBps)
      .accounts({protocol, authority: authority.publicKey, market: address, systemProgram: SystemProgram.programId}).rpc({commitment:"finalized"});
    console.log(`Initialized ${market.symbol} in ${signature}.`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
