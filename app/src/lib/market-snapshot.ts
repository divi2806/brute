import { BorshAccountsCoder, type Idl } from "@coral-xyz/anchor";
import type { AccountInfo, Connection, PublicKey } from "@solana/web3.js";
import { getPythPriceFeedAccount, pdas, PROGRAM_ID } from "./brute-client";
import { FEEDS, MARKETS, type MarketConfig } from "./feeds";
import idl from "./brute-idl.json";
import { MICRO } from "./utils";

const receiver = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ";
const accounts = new BorshAccountsCoder(idl as Idl);
const marketAddresses: PublicKey[] = MARKETS.flatMap((market) => [
  pdas.market(market),
  getPythPriceFeedAccount(market.feedKey),
]);
const addresses = [...marketAddresses, pdas.protocol()];
export type OracleQuote = {
  price: number;
  priceMicroUsd: number;
  publishTime: number;
  conf?: number;
};
export function usableSettlementQuote(
  quote: OracleQuote | null | undefined,
  now: number,
): quote is OracleQuote {
  return (
    !!quote &&
    now - quote.publishTime <= 60 &&
    now - quote.publishTime >= -2 &&
    Number.isFinite(quote.price) &&
    quote.price > 0 &&
    quote.conf !== undefined &&
    Number.isFinite(quote.conf) &&
    quote.conf >= 0 &&
    quote.conf <= quote.price * 0.005
  );
}

export type Interest = {
  long: number;
  short: number;
  maxLeverage: number;
  maintenanceBps: number;
  feeBps: number;
  active: boolean;
  paused: boolean;
  mint: string;
  oracle: OracleQuote | null;
  checkedAt: number;
};

export function openingStatus(market: Interest | undefined, now: number) {
  if (!market || now * 1000 - market.checkedAt >= 60000) return "Unavailable";
  if (!market.active || market.paused) return "Paused";
  return usableSettlementQuote(market.oracle, now) ? "Live" : "Awaiting oracle";
}

export function oracleQuote(
  account: AccountInfo<Buffer> | null,
  feed: string,
): OracleQuote | null {
  if (
    !account ||
    ![receiver, "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT"].includes(
      account.owner.toBase58(),
    )
  )
    return null;
  const data = account.data;
  if (
    data.length < 126 ||
    data.subarray(0, 8).toString("hex") !== "22f123639d7ef4cd" ||
    data[40] !== 1 ||
    data.subarray(41, 73).toString("hex") !== feed.slice(2)
  )
    return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const factor = 10 ** view.getInt32(89, true);
  const price = Number(view.getBigInt64(73, true)) * factor;
  const conf = Number(view.getBigUint64(81, true)) * factor;
  const publishTime = Number(view.getBigInt64(93, true));
  return Number.isFinite(price) && price > 0 && publishTime > 0
    ? { price, conf, publishTime, priceMicroUsd: Math.round(price * MICRO) }
    : null;
}

export async function fetchSettlementQuote(connection: Connection, market: MarketConfig) {
  const data = await connection.getAccountInfo(getPythPriceFeedAccount(market.feedKey), "confirmed");
  return oracleQuote(data, FEEDS[market.feedKey]);
}

export async function fetchMarketSnapshot(connection: Connection) {
  const data = await connection.getMultipleAccountsInfo(addresses, "confirmed");
  const prices: Record<string, OracleQuote> = {};
  const interest: Record<string, Interest> = {};
  const protocolInfo = data.at(-1);
  const protocol = protocolInfo?.owner.equals(PROGRAM_ID)
    ? accounts.decode("Protocol", protocolInfo.data)
    : null;
  MARKETS.forEach((market, index) => {
    const quote = oracleQuote(data[2 * index + 1], FEEDS[market.feedKey]);
    if (quote) prices[market.key] = quote;
    const account = data[2 * index];
    if (protocol && account?.owner.equals(PROGRAM_ID)) {
      const row = accounts.decode("Market", account.data);
      if (
        Buffer.from(row.feed_id_hex).toString() !==
        FEEDS[market.feedKey].slice(2)
      )
        return;
      interest[market.key] = {
        maxLeverage: row.max_leverage,
        maintenanceBps: row.maint_margin_bps,
        feeBps: row.taker_fee_bps,
        active: row.is_active,
        paused: protocol.paused,
        mint: protocol.collateral_mint.toBase58(),
        oracle: quote,
        checkedAt: Date.now(),

        long: Number(row.open_interest_long) / MICRO,
        short: Number(row.open_interest_short) / MICRO,
      };
    }
  });
  return { prices, interest };
}
