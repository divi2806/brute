import type { MarketConfig } from "./feeds";

export function marketPath(market: MarketConfig) {
  return "/trade/" + market.symbol.toLowerCase().replace("/", "-");
}
