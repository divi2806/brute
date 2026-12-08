"use client";

import { useMemo, type ReactNode } from "react";
import {
  PrivyProvider,
  usePrivy,
  type PrivyClientConfig,
} from "@privy-io/react-auth";
import {
  toSolanaWalletConnectors,
  useSignAndSendTransaction,
  useSignMessage,
  useSignTransaction,
  useWallets,
} from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { createPrivySigner } from "@/lib/privy-signer";
import { WalletContext, endpoint } from "./wallet-context";

const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;
const config: PrivyClientConfig = {
  appearance: {
    theme: "dark",
    accentColor: "#d4d4d4",
    logo: "/icons/brute.svg",
    landingHeader: "Connect to Brute",
    walletChainType: "solana-only",
    walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack"],
    showWalletLoginFirst: true,
  },
  loginMethods: ["wallet", "email"],
  embeddedWallets: {
    showWalletUIs: true,
    solana: { createOnLogin: "users-without-wallets" },
  },
  externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
  solana: {
    rpcs: {
      "solana:devnet": {
        rpc: createSolanaRpc(endpoint),
        rpcSubscriptions: createSolanaRpcSubscriptions(
          endpoint.replace(/^http/, "ws"),
        ),
      },
    },
  },
};

function WalletSession({ children }: { children: ReactNode }) {
  const { ready, authenticated, user, login, logout, linkWallet } = usePrivy();
  const { ready: walletsReady, wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const { signTransaction } = useSignTransaction();
  const { signMessage } = useSignMessage();
  const linked = wallets.filter((wallet) =>
    user?.linkedAccounts.some(
      (account) =>
        account.type === "wallet" &&
        account.chainType === "solana" &&
        account.address === wallet.address,
    ),
  );
  const active = authenticated
    ? (linked.find((wallet) => wallet.address === user?.wallet?.address) ??
      linked[0])
    : undefined;
  const signer = useMemo(
    () =>
      active &&
      createPrivySigner(
        active.address,
        async (transaction) => {
          const result = await signTransaction({ wallet: active, transaction, chain: "solana:devnet" });
          return result.signedTransaction;
        },
        active.standardWallet.features["solana:signAndSendTransaction"]
          ? async (transaction) => {
              const result = await signAndSendTransaction({
                wallet: active,
                transaction,
                chain: "solana:devnet",
                options: { preflightCommitment: "confirmed" },
              });
              return result.signature;
            }
          : undefined,
      ),
    [active, signAndSendTransaction, signTransaction],
  );

  return (
    <WalletContext.Provider
      value={{
        ready: ready && (!authenticated || walletsReady),
        authenticated,
        wallet: signer,
        login: authenticated
          ? () => linkWallet({ walletChainType: "solana-only" })
          : () => login(),
        logout,
        signMessage:
          active &&
          (async (message) =>
            (await signMessage({ wallet: active, message })).signature),
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function WalletProviders({ children }: { children: ReactNode }) {
  if (!appId) return children;
  return (
    <PrivyProvider
      appId={appId}
      clientId={process.env.NEXT_PUBLIC_PRIVY_CLIENT_ID || undefined}
      config={config}
    >
      <WalletSession>{children}</WalletSession>
    </PrivyProvider>
  );
}
