"use client";

import { useBruteWallet } from "./wallet-context";
import { SkeletonRows } from "./skeleton";
import { Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { CustomWalletConnect } from "./custom-wallet";
import { useCollateral } from "./use-collateral";
import { useMarketData } from "./market-data";
import { PortfolioPage } from "./portfolio";

export function AccountPortfolio() {
  const { wallet, connection, internalCollateral, balanceReady, balanceLoading, refreshAccount } =
    useCollateral();
  const { interest } = useMarketData();
  const router = useRouter();
  const { ready, login } = useBruteWallet();
  if (!ready && login) return <SkeletonRows label="Loading portfolio" columns={4} />;
  if (wallet)
    return (
      <PortfolioPage
        key={wallet.publicKey.toBase58()}
        {...{ wallet, connection, internalCollateral, balanceReady, balanceLoading, interest }}
        onNavigate={(tab) => router.push("/" + tab)}
        onRefresh={refreshAccount}
      />
    );
  return (
    <section className="portfolio-locked">
      <div className="portfolio-welcome">
        <Wallet size={26} />
        <h2>Connect your portfolio</h2>
        <p>
          Connect a Solana wallet to see your collateral, open positions and
          trading history.
        </p>
        <CustomWalletConnect />
      </div>
      <dl className="locked-ledger">
        {[
          "Account value",
          "Free collateral",
          "Position margin",
          "Unrealized P&L",
        ].map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd aria-label="Wallet disconnected">—</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
