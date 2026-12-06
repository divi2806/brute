import { AccountPortfolio } from "@/components/account-portfolio";

export const metadata = { title: "Portfolio | Brute" };

export default function PortfolioPage() {
  return (
    <main className="exchange-main">
      <div className="page-heading">
        <span className="eyebrow">Account</span>
        <h1>Portfolio</h1>
      </div>
      <AccountPortfolio />
    </main>
  );
}
