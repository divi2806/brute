import assert from "node:assert/strict";
import test from "node:test";
import {
  Connection,
  Keypair,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { sendBruteTransaction } from "./brute-client";
import { createPrivySigner } from "./privy-signer";

const owner = Keypair.generate();
const payer = Keypair.generate();
const message = new TransactionMessage({
  payerKey: payer.publicKey,
  recentBlockhash: Keypair.generate().publicKey.toBase58(),
  instructions: [
    SystemProgram.transfer({
      fromPubkey: owner.publicKey,
      toPubkey: payer.publicKey,
      lamports: 1,
    }),
  ],
});

test("Privy signs Anchor transactions and preserves existing signatures", async () => {
  const legacy = new Transaction({
    feePayer: message.payerKey,
    recentBlockhash: message.recentBlockhash,
  }).add(...message.instructions);
  legacy.partialSign(payer);
  const versioned = new VersionedTransaction(message.compileToV0Message());
  versioned.sign([payer]);
  const originalSignature = versioned.signatures[0].slice();
  const wallet = createPrivySigner(
    owner.publicKey.toBase58(),
    async (bytes) => {
      const decoded = VersionedTransaction.deserialize(bytes);
      decoded.signatures[0].fill(0);
      decoded.sign([owner]);
      return decoded.serialize();
    },
  );
  await wallet.signAllTransactions([legacy, versioned]);
  assert.equal(legacy.verifySignatures(), true);
  assert.deepEqual(versioned.signatures[0], originalSignature);
  assert.ok(versioned.signatures[1].some(Boolean));
});

test("Privy must sign the exact transaction for the selected wallet", async () => {
  const transaction = new VersionedTransaction(message.compileToV0Message());
  const missing = createPrivySigner(
    owner.publicKey.toBase58(),
    async (bytes) => bytes,
  );
  await assert.rejects(missing.signTransaction(transaction), /did not sign/);
  const changed = createPrivySigner(
    owner.publicKey.toBase58(),
    async (bytes) => {
      const other = VersionedTransaction.deserialize(bytes);
      other.message.recentBlockhash = Keypair.generate().publicKey.toBase58();
      other.sign([owner]);
      return other.serialize();
    },
  );
  await assert.rejects(
    changed.signTransaction(transaction),
    /different transaction/,
  );
});

test("Wallet-native sends confirm the receipt without signing or broadcasting twice", async t => {
  const connection = new Connection("https://api.devnet.solana.com");
  t.mock.method(connection, "getLatestBlockhash", async () => ({
    blockhash: message.recentBlockhash,
    lastValidBlockHeight: 123,
  }));
  const confirmed = t.mock.method(connection, "confirmTransaction", async () => ({ context: { slot: 1 }, value: { err: null } }));
  const send = t.mock.fn(async (bytes: Uint8Array) => {
    const prepared = Transaction.from(bytes);
    assert.ok(prepared.feePayer?.equals(owner.publicKey));
    assert.equal(prepared.recentBlockhash, message.recentBlockhash);
    prepared.partialSign(owner);
    return prepared.signature!;
  });
  const wallet = createPrivySigner(owner.publicKey.toBase58(), async () => assert.fail("Unexpected sign-only request"), send);
  const tx = new Transaction().add(...message.instructions);
  const signature = await sendBruteTransaction(connection, wallet, tx);
  assert.deepEqual(confirmed.mock.calls[0].arguments, [signature, "confirmed"]);
  assert.equal(send.mock.callCount(), 1);
  confirmed.mock.mockImplementation(async () => ({ context: { slot: 1 }, value: { err: "AccountNotFound" } }));
  await assert.rejects(sendBruteTransaction(connection, wallet, tx), /failed on devnet/);
  assert.equal(send.mock.callCount(), 2);
});
