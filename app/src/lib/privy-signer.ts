import { Buffer } from "buffer";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import type { AnchorProvider } from "@coral-xyz/anchor";

type SignAndSend = (transaction: Uint8Array) => Promise<Uint8Array>;

export type AnchorWallet = AnchorProvider["wallet"] & {
  signAndSend?: SignAndSend;
};

export function createPrivySigner(
  address: string,
  sign: (bytes: Uint8Array) => Promise<Uint8Array>,
  signAndSend?: SignAndSend,
): AnchorWallet {
  const publicKey = new PublicKey(address);
  async function signTransaction<T extends Transaction | VersionedTransaction>(
    transaction: T,
  ): Promise<T> {
    const bytes =
      transaction instanceof Transaction
        ? transaction.serialize({
            requireAllSignatures: false,
            verifySignatures: false,
          })
        : transaction.serialize();
    const original = VersionedTransaction.deserialize(bytes);
    const signed = VersionedTransaction.deserialize(await sign(bytes));
    if (
      !Buffer.from(original.message.serialize()).equals(
        Buffer.from(signed.message.serialize()),
      )
    ) {
      throw new Error("The wallet returned a different transaction.");
    }
    const index = signed.message.staticAccountKeys.findIndex((key) =>
      key.equals(publicKey),
    );
    const signature = signed.signatures[index];
    if (!signature?.some((byte) => byte !== 0)) {
      throw new Error("The wallet did not sign the transaction.");
    }
    transaction.addSignature(publicKey, Buffer.from(signature));
    return transaction;
  }
  return {
    publicKey,
    signAndSend,
    signTransaction,
    async signAllTransactions(transactions) {
      for (const transaction of transactions)
        await signTransaction(transaction);
      return transactions;
    },
  };
}
