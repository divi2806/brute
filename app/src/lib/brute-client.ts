import * as anchor from "@coral-xyz/anchor";
import { Program, type Idl } from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  Keypair,
} from "@solana/web3.js";
import type { AnchorWallet } from "@/lib/privy-signer";
import bruteIdl from "@/lib/brute-idl.json";
import { FEEDS, MARKETS, feedBytes, type FeedKey, type MarketConfig, symbolBytes } from "@/lib/feeds";
import { MICRO } from "@/lib/utils";

export const PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_BRUTE_PROGRAM_ID ??
    bruteIdl.address,
);

export const BRUTE_MINT = process.env.NEXT_PUBLIC_BRUTE_MINT
  ? new PublicKey(process.env.NEXT_PUBLIC_BRUTE_MINT)
  : null;

const PYTH_PUSH_ORACLE_PROGRAM_ID = new PublicKey(
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT",
);

const encoder = new TextEncoder();

function utf8Seed(value: string) {
  return encoder.encode(value);
}

function hexSeed(value: string) {
  const clean = value.replace("0x", "");
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

const idl = {
  ...bruteIdl,
  address: PROGRAM_ID.toBase58(),
} as unknown as Idl;

export function getProvider(connection: Connection, wallet: AnchorWallet) {
  return new anchor.AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
}

export function getProgram(connection: Connection, wallet: AnchorWallet) {
  return new Program(idl, getProvider(connection, wallet));
}

export async function sendBruteTransaction(connection: Connection, wallet: AnchorWallet, tx: Transaction) {
  if (!wallet.signAndSend) return getProvider(connection, wallet).sendAndConfirm(tx, []);

  tx.feePayer = wallet.publicKey;
  tx.recentBlockhash = (await connection.getLatestBlockhash("confirmed")).blockhash;
  const receipt = await wallet.signAndSend(tx.serialize({ requireAllSignatures: false }));
  const signature = anchor.utils.bytes.bs58.encode(receipt);
  let confirmation;
  try {
    confirmation = await connection.confirmTransaction(signature, "confirmed");
  } catch {
    throw new Error(`Confirmation pending for ${signature}. Check the receipt on Solana devnet before retrying.`);
  }
  if (confirmation.value.err) throw new Error(`Transaction failed on devnet: ${signature}`);
  return signature;
}

export function getPythPriceFeedAccount(feedKey: FeedKey) {
  const shard = new Uint8Array([0, 0]);
  return PublicKey.findProgramAddressSync(
    [shard, hexSeed(FEEDS[feedKey])],
    PYTH_PUSH_ORACLE_PROGRAM_ID,
  )[0];
}

export const pdas = {
  protocol() {
    return PublicKey.findProgramAddressSync([utf8Seed("protocol")], PROGRAM_ID)[0];
  },
  vaultAuthority() {
    return PublicKey.findProgramAddressSync(
      [utf8Seed("vault_authority")],
      PROGRAM_ID,
    )[0];
  },
  user(owner: PublicKey) {
    return PublicKey.findProgramAddressSync(
      [utf8Seed("user"), owner.toBytes()],
      PROGRAM_ID,
    )[0];
  },
  market(market: MarketConfig) {
    return PublicKey.findProgramAddressSync(
      [utf8Seed("market"), Uint8Array.from(symbolBytes(market.key))],
      PROGRAM_ID,
    )[0];
  },
  position(owner: PublicKey, market: PublicKey) {
    return PublicKey.findProgramAddressSync(
      [utf8Seed("position"), owner.toBytes(), market.toBytes()],
      PROGRAM_ID,
    )[0];
  },
};

export async function getOrCreateUserAccountIx(
  connection: Connection,
  program: Program,
  owner: PublicKey,
) {
  const userAccount = pdas.user(owner);
  const info = await connection.getAccountInfo(userAccount);
  if (info) return null;
  return program.methods
    .createUserAccount()
    .accounts({
      user: owner,
      userAccount,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function depositBrute({
  connection,
  wallet,
  amount,
}: {
  connection: Connection;
  wallet: AnchorWallet;
  amount: number;
}) {
  if (!Number.isSafeInteger(Math.round(amount * MICRO)) || Math.round(amount * MICRO) <= 0) throw new Error("Enter a valid collateral amount.");
  const program = getProgram(connection, wallet);
  const protocol = pdas.protocol();
  const protocolAccount = await (program.account as any).protocol.fetch(protocol);
  const mint: PublicKey = protocolAccount.collateralMint;
  if (BRUTE_MINT && !BRUTE_MINT.equals(mint)) throw new Error("Configured collateral mint differs from the protocol.");
  const userToken = getAssociatedTokenAddressSync(mint, wallet.publicKey);
  const userIx = await getOrCreateUserAccountIx(connection, program, wallet.publicKey);
  const ataIx = (await connection.getAccountInfo(userToken))
    ? null
    : createAssociatedTokenAccountInstruction(
        wallet.publicKey,
        userToken,
        wallet.publicKey,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      );
  const depositIx = await program.methods
    .depositCollateral(new anchor.BN(Math.round(amount * MICRO)))
    .accounts({
      user: wallet.publicKey,
      protocol,
      userAccount: pdas.user(wallet.publicKey),
      userTokenAccount: userToken,
      vault: protocolAccount.vault,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const tx = new Transaction();
  if (userIx) tx.add(userIx);
  if (ataIx) tx.add(ataIx);
  tx.add(depositIx);
  return sendBruteTransaction(connection, wallet, tx);
}

export async function openBrutePosition({
  connection,
  wallet,
  market,
  side,
  collateral,
  leverage,
}: {
  connection: Connection;
  wallet: AnchorWallet;
  market: MarketConfig;
  side: "long" | "short";
  collateral: number;
  leverage: number;
}) {
  const program = getProgram(connection, wallet);
  const marketPda = pdas.market(market);
  const userIx = await getOrCreateUserAccountIx(connection, program, wallet.publicKey);
  const tx = new Transaction();
  if (userIx) tx.add(userIx);
  tx.add(
    await program.methods
      .openPosition(
        new anchor.BN(Math.round(collateral * leverage * MICRO)),
        new anchor.BN(Math.round(collateral * MICRO)),
        side === "long" ? 0 : 1,
      )
      .accounts({
        user: wallet.publicKey,
        protocol: pdas.protocol(),
        market: marketPda,
        userAccount: pdas.user(wallet.publicKey),
        position: pdas.position(wallet.publicKey, marketPda),
        priceUpdate: getPythPriceFeedAccount(market.feedKey),
        systemProgram: SystemProgram.programId,
      })
      .instruction(),
  );
  return sendBruteTransaction(connection, wallet, tx);
}

export async function closeBrutePosition({
  connection,
  wallet,
  market,
}: {
  connection: Connection;
  wallet: AnchorWallet;
  market: MarketConfig;
}) {
  const program = getProgram(connection, wallet);
  const marketPda = pdas.market(market);
  const tx = await program.methods
    .closePosition()
    .accounts({
      user: wallet.publicKey,
      protocol: pdas.protocol(),
      market: marketPda,
      userAccount: pdas.user(wallet.publicKey),
      position: pdas.position(wallet.publicKey, marketPda),
      priceUpdate: getPythPriceFeedAccount(market.feedKey),
    })
    .transaction();
  return sendBruteTransaction(connection, wallet, tx);
}

export async function withdrawBrute({
  connection,
  wallet,
  amount,
}: {
  connection: Connection;
  wallet: AnchorWallet;
  amount: number;
}) {
  if (!Number.isSafeInteger(Math.round(amount * MICRO)) || Math.round(amount * MICRO) <= 0) throw new Error("Enter a valid collateral amount.");
  const program = getProgram(connection, wallet);
  const protocol = pdas.protocol();
  const protocolAccount = await (program.account as any).protocol.fetch(protocol);
  const mint: PublicKey = protocolAccount.collateralMint;
  if (BRUTE_MINT && !BRUTE_MINT.equals(mint)) throw new Error("Configured collateral mint differs from the protocol.");
  const userToken = getAssociatedTokenAddressSync(mint, wallet.publicKey);
  const ataIx = (await connection.getAccountInfo(userToken))
    ? null
    : createAssociatedTokenAccountInstruction(
        wallet.publicKey,
        userToken,
        wallet.publicKey,
        mint,
        TOKEN_PROGRAM_ID,
        ASSOCIATED_TOKEN_PROGRAM_ID,
      );
  const withdrawIx = await program.methods
    .withdrawCollateral(new anchor.BN(Math.round(amount * MICRO)))
    .accounts({
      user: wallet.publicKey,
      protocol,
      userAccount: pdas.user(wallet.publicKey),
      userTokenAccount: userToken,
      vault: protocolAccount.vault,
      vaultAuthority: pdas.vaultAuthority(),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const tx = new Transaction();
  if (ataIx) tx.add(ataIx);
  tx.add(withdrawIx);
  return sendBruteTransaction(connection, wallet, tx);
}

export async function fetchBruteAccount(connection: Connection, wallet: AnchorWallet) {
  const program = getProgram(connection, wallet);
  const userAccount = pdas.user(wallet.publicKey);
  return (program.account as any).userAccount.fetchNullable(userAccount);
}

export async function fetchProtocolDashboard(connection: Connection, wallet: AnchorWallet) {
  const program = getProgram(connection, wallet);
  const protocol = pdas.protocol();
  const protocolAccount = await (program.account as any).protocol.fetch(protocol);
  const [vaultBalance, feeVaultBalance, userAccounts, marketRows] = await Promise.all([
    connection.getTokenAccountBalance(protocolAccount.vault),
    connection.getTokenAccountBalance(protocolAccount.feeVault),
    (program.account as any).userAccount.all(),
    Promise.all(
      MARKETS.map(async (market) => {
        try {
          const account = await (program.account as any).market.fetch(pdas.market(market));
          return { market, account };
        } catch {
          return { market, account: null };
        }
      }),
    ),
  ]);

  const userCollateral = userAccounts.reduce(
    (sum: number, item: any) => sum + Number(item.account.collateral) / MICRO,
    0,
  );
  const openInterest = marketRows.reduce(
    (sum, row) =>
      sum +
      (row.account
        ? (Number(row.account.openInterestLong) + Number(row.account.openInterestShort)) / MICRO
        : 0),
    0,
  );

  return {
    protocol,
    vault: protocolAccount.vault as PublicKey,
    feeVault: protocolAccount.feeVault as PublicKey,
    paused: Boolean(protocolAccount.paused),
    reserve: Number(protocolAccount.insuranceFund) / MICRO,
    vaultBalance: Number(vaultBalance.value.amount) / MICRO,
    feeVaultBalance: Number(feeVaultBalance.value.amount) / MICRO,
    userCollateral,
    openInterest,
    markets: marketRows.map((row) => ({
      market: row.market,
      isActive: row.account ? Boolean(row.account.isActive) : false,
      openInterestLong: row.account ? Number(row.account.openInterestLong) / MICRO : 0,
      openInterestShort: row.account ? Number(row.account.openInterestShort) / MICRO : 0,
      maxPosition: 50_000,
      maxOpenInterest: 500_000,
      maxSkewBps: 7_000,
    })),
  };
}

export function makeKeypairFromEnv(value?: string) {
  if (!value) throw new Error("Missing keypair env var.");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(value)));
}
