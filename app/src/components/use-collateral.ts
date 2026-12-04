"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { fetchBruteAccount } from "@/lib/brute-client";
import { MICRO } from "@/lib/utils";

export function useCollateral() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const owner = wallet?.publicKey.toBase58();
  const [account, setAccount] = useState<{
    owner: string;
    balance: number;
  } | null>(null);
  const generation = useRef(0);
  const refreshAccount = useCallback(async () => {
    const request = ++generation.current;
    if (!wallet || !owner) return;
    try {
      const data = await fetchBruteAccount(connection, wallet);
      if (request === generation.current)
        setAccount({
          owner,
          balance: data ? Number(data.collateral) / MICRO : 0,
        });
    } catch {
      if (request === generation.current) setAccount(null);
    }
  }, [connection, owner, wallet]);

  useEffect(() => {
    refreshAccount();
    const timer = window.setInterval(refreshAccount, 20000);
    return () => {
      generation.current++;
      clearInterval(timer);
    };
  }, [refreshAccount]);
  const balanceReady = !!account && account.owner === owner;
  return {
    connection,
    wallet,
    internalCollateral: balanceReady ? account.balance : 0,
    balanceReady,
    refreshAccount,
  };
}
