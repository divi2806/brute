import * as anchor from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { createMint, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { readFileSync } from "node:fs";
import { Buffer } from "node:buffer";
import { MARKETS, feedBytes, symbolBytes } from "../app/src/lib/feeds";

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.BrutePerps;
  const authority = provider.wallet.publicKey;

  const mint = process.env.BRUTE_MINT
    ? new PublicKey(process.env.BRUTE_MINT)
    : await createMint(provider.connection, (provider.wallet as any).payer, authority, null, 6);

  const protocol = PublicKey.findProgramAddressSync(
    [Buffer.from("protocol")],
    program.programId,
  )[0];
  const vaultAuthority = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_authority")],
    program.programId,
  )[0];
  const vault = Keypair.generate();
  const feeVault = Keypair.generate();

  const protocolInfo = await provider.connection.getAccountInfo(protocol);
  if (!protocolInfo) {
    const upgradeSigner = process.env.BRUTE_UPGRADE_AUTHORITY_KEYPAIR
      ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.BRUTE_UPGRADE_AUTHORITY_KEYPAIR, "utf8"))))
      : (provider.wallet as anchor.Wallet).payer;
    const programData = PublicKey.findProgramAddressSync([program.programId.toBuffer()], new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"))[0];
    await program.methods
      .initialize(process.env.BRUTE_TRIGGER_KEEPER ? new PublicKey(process.env.BRUTE_TRIGGER_KEEPER) : authority)
      .accounts({
        authority,
        protocol,
        upgradeAuthority: upgradeSigner.publicKey,
        programData,
        collateralMint: mint,
        vault: vault.publicKey,
        feeVault: feeVault.publicKey,
        vaultAuthority,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        rent: anchor.web3.SYSVAR_RENT_PUBKEY,
      })
      .signers([vault, feeVault, upgradeSigner])
      .rpc();
    console.log("Initialized protocol", protocol.toBase58());
  }

  for (const market of MARKETS) {
    const symbol = symbolBytes(market.key);
    const marketPda = PublicKey.findProgramAddressSync(
      [Buffer.from("market"), Buffer.from(symbol)],
      program.programId,
    )[0];
    if (await provider.connection.getAccountInfo(marketPda)) continue;
    await program.methods
      .createMarket(
        symbol,
        feedBytes(market.feedKey),
        market.maxLeverage,
        market.maintMarginBps,
        market.takerFeeBps,
      )
      .accounts({
        protocol,
        authority,
        market: marketPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log("Created market", market.symbol, marketPda.toBase58());
  }

  console.log("BRUTE_MINT", mint.toBase58());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
