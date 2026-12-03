import type { Metadata } from "next";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import "./workspace.css";
import { ExchangeHeader } from "@/components/exchange-header";
import { MarketDataProvider } from "@/components/market-data";
import { WalletProviders } from "@/components/wallet-providers";

export const metadata: Metadata = {
  title: "Brute | Perpetuals Exchange",
  description:
    "Trade crypto, metals, forex and equity perpetuals on Solana devnet.",
  icons: { icon: "/icons/brute.svg" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <WalletProviders>
          <MarketDataProvider>
            <ExchangeHeader />
            {children}
            <footer className="exchange-footer">
              <span>Brute Exchange</span>
              <span>Solana devnet · Pyth oracles</span>
            </footer>
          </MarketDataProvider>
        </WalletProviders>
      </body>
    </html>
  );
}
