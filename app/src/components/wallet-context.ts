"use client";

import { createContext, useContext } from "react";
import { Connection, clusterApiUrl } from "@solana/web3.js";
import type { AnchorWallet } from "@/lib/privy-signer";

export const endpoint =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL || clusterApiUrl("devnet");
export const connection = new Connection(endpoint, "confirmed");

type WalletSession = {
  ready: boolean;
  authenticated: boolean;
  wallet?: AnchorWallet;
  login?: () => void;
  logout?: () => Promise<void>;
  signMessage?: (message: Uint8Array) => Promise<Uint8Array>;
};

export const WalletContext = createContext<WalletSession>({
  ready: false,
  authenticated: false,
});
export const useBruteWallet = () => useContext(WalletContext);
